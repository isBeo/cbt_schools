"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@/lib/generated/prisma/client"
import { revalidatePath } from "next/cache"

const route = "/dashboard/classes"

const allowedLevels = ["NURSERY", "PRIMARY", "SECONDARY"] as const

async function getSchoolAdmin() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return null
  }

  return { schoolId: session.user.schoolId }
}

export async function createClass(data: { name: string; level: string }) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return { success: false, message: "You are not authorised." }
  }

  const name = data.name.trim()
  const level = data.level.trim().toUpperCase()

  if (name.length < 2) {
    return {
      success: false,
      message: "Class name must contain at least 2 characters.",
    }
  }

  if (!allowedLevels.includes(level as (typeof allowedLevels)[number])) {
    return {
      success: false,
      message: "Select a valid school level.",
    }
  }

  try {
    await prisma.class.create({
      data: {
        name,
        level,
        schoolId: admin.schoolId,
      },
    })

    revalidatePath(route)

    return {
      success: true,
      message: "Class created successfully.",
    }
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return {
        success: false,
        message: "A class with this name already exists in your school.",
      }
    }

    console.error("Create class error:", error)

    return {
      success: false,
      message: "Unable to create class. Please try again.",
    }
  }
}

export async function deleteClass(id: number) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return { success: false, message: "You are not authorised." }
  }

  if (!Number.isInteger(id) || id < 1) {
    return { success: false, message: "Invalid class selected." }
  }

  try {
    const existingClass = await prisma.class.findFirst({
      where: {
        id,
        schoolId: admin.schoolId,
      },
    })

    if (!existingClass) {
      return { success: false, message: "Class not found." }
    }

    await prisma.class.delete({
      where: { id: existingClass.id },
    })

    revalidatePath(route)

    return {
      success: true,
      message: "Class deleted successfully.",
    }
  } catch (error) {
    console.error("Delete class error:", error)

    return {
      success: false,
      message:
        "Unable to delete this class. It may already have students or examinations attached to it.",
    }
  }
}

export async function assignSubjectToClass(classId: number, subjectId: number) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return { success: false, message: "You are not authorised." }
  }

  if (
    !Number.isInteger(classId) ||
    classId < 1 ||
    !Number.isInteger(subjectId) ||
    subjectId < 1
  ) {
    return { success: false, message: "Select a valid class and subject." }
  }

  try {
    const result = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const [schoolClass, subject, currentSession, currentTerm, template] =
          await Promise.all([
            tx.class.findFirst({
              where: { id: classId, schoolId: admin.schoolId },
              select: { id: true, name: true },
            }),
            tx.subject.findFirst({
              where: { id: subjectId, schoolId: admin.schoolId },
              select: { id: true, name: true },
            }),
            tx.academicSession.findFirst({
              where: { schoolId: admin.schoolId, isCurrent: true },
              select: { id: true, name: true },
            }),
            tx.academicTerm.findFirst({
              where: {
                schoolId: admin.schoolId,
                isCurrent: true,
                session: { isCurrent: true },
              },
              select: { id: true, name: true, sessionId: true },
            }),
            tx.assessmentTemplate.findFirst({
              where: { schoolId: admin.schoolId, isActive: true },
              include: {
                components: { orderBy: { sortOrder: "asc" } },
              },
              orderBy: { version: "desc" },
            }),
          ])

        if (!schoolClass || !subject) {
          throw new Error(
            "The selected class or subject does not belong to your school."
          )
        }

        if (!currentSession || !currentTerm) {
          throw new Error(
            "Set your school's current academic session and term before assigning subjects."
          )
        }

        if (currentTerm.sessionId !== currentSession.id) {
          throw new Error(
            "The current term does not belong to the current academic session."
          )
        }

        if (!template || template.components.length === 0) {
          throw new Error(
            "Create an active assessment template before assigning subjects. No class-subject assignment was made."
          )
        }

        const totalWeight = template.components.reduce(
          (total, component) => total + Number(component.weightPercentage),
          0
        )

        if (
          Math.abs(totalWeight - 100) > 0.001 ||
          template.components.some(
            (component) =>
              Number(component.maxScore) <= 0 ||
              Number(component.weightPercentage) <= 0
          )
        ) {
          throw new Error(
            "The active assessment template is invalid. Its active component weights must total 100%, and all components must have positive marks and weights."
          )
        }

        const classSubject = await tx.classSubject.upsert({
          where: {
            classId_subjectId: { classId, subjectId },
          },
          create: {
            schoolId: admin.schoolId,
            classId,
            subjectId,
          },
          update: {},
          select: { id: true },
        })

        const scope = {
          schoolId: admin.schoolId,
          classId,
          subjectId,
          sessionId: currentSession.id,
          termId: currentTerm.id,
        }

        const [existingComponents, existingConfiguration] =
          await Promise.all([
            tx.assessmentComponent.findMany({
              where: scope,
              select: { id: true },
            }),
            tx.subjectAssessmentConfiguration.findUnique({
              where: {
                schoolId_classId_subjectId_sessionId_termId: scope,
              },
              select: { id: true },
            }),
          ])

        // Never replace or partially rebuild an existing assessment structure.
        if (existingComponents.length > 0) {
          return {
            alreadyAssigned: true,
            provisioned: false,
            componentCount: existingComponents.length,
            configurationExists: Boolean(existingConfiguration),
            classSubjectId: classSubject.id,
            className: schoolClass.name,
            subjectName: subject.name,
          }
        }

        const templateCodes = new Set(
          template.components.map((component) => component.code)
        )

        const standardAllocations = [
          { code: "FIRST_TEST", maxScore: 10, weight: 10 },
          { code: "SECOND_TEST", maxScore: 15, weight: 15 },
          { code: "ASSIGNMENT", maxScore: 5, weight: 5 },
          { code: "CLASS_ACTIVITIES", maxScore: 10, weight: 10 },
          { code: "Obj", maxScore: 20, weight: 20 },
          { code: "Theory", maxScore: 40, weight: 40 },
        ]

        const isStandardTemplate =
          template.components.length === standardAllocations.length &&
          standardAllocations.every((expected) => {
            const actual = template.components.find(
              (component) => component.code === expected.code
            )

            return (
              actual &&
              Number(actual.maxScore) === expected.maxScore &&
              Number(actual.weightPercentage) === expected.weight
            )
          })

        const hasTheory = templateCodes.has("Theory")
        const objectiveExamMode = isStandardTemplate ? "MANUAL" : "CUSTOM"

        await tx.assessmentComponent.createMany({
          data: template.components.map((component) => ({
            name: component.name,
            maxScore: component.maxScore,
            weightPercentage: component.weightPercentage,
            sortOrder: component.sortOrder,
            isActive: true,
            schoolId: admin.schoolId,
            classId,
            subjectId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
            templateComponentId: component.id,
          })),
        })

        if (!existingConfiguration) {
          await tx.subjectAssessmentConfiguration.create({
            data: {
              ...scope,
              objectiveExamMode,
              usesCbtObjective: false,
              hasTheory,
            },
          })
        }

        await tx.auditLog.create({
          data: {
            schoolId: admin.schoolId,
            actorName: "School Administrator",
            actorRole: "SCHOOL_ADMIN",
            action: "CREATE",
            entity: "CLASS_SUBJECT_ASSESSMENT",
            entityId: `${classId}-${subjectId}-${currentSession.id}-${currentTerm.id}`,
            description:
              `Assigned ${subject.name} to ${schoolClass.name} and provisioned ${template.components.length} assessment components for ${currentSession.name}, ${currentTerm.name}.`,
            metadata: {
              classSubjectId: classSubject.id,
              classId,
              subjectId,
              sessionId: currentSession.id,
              termId: currentTerm.id,
              templateId: template.id,
              templateVersion: template.version,
              componentCount: template.components.length,
              objectiveExamMode,
              hasTheory,
            },
          },
        })

        return {
          alreadyAssigned: false,
          provisioned: true,
          componentCount: template.components.length,
          configurationExists: true,
          classSubjectId: classSubject.id,
          className: schoolClass.name,
          subjectName: subject.name,
        }
      },
      {
        maxWait: 15000,
        timeout: 30000,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    revalidatePath(route)
    revalidatePath("/dashboard/subjects")
    revalidatePath("/dashboard/results/score-entry")
    revalidatePath("/dashboard/assessment-components")
    revalidatePath("/dashboard/results")

    if (result.provisioned) {
      return {
        success: true,
        message:
          `${result.subjectName} was assigned to ${result.className}. ${result.componentCount} assessment components and the subject assessment configuration were created automatically for the current term. Objective defaults to manual entry; you can change it to CBT or No Objective in the assessment configuration.`,
      }
    }

    if (result.componentCount > 0) {
      return {
        success: true,
        message: result.configurationExists
          ? "This subject is already assigned and has an existing assessment structure. Nothing was changed."
          : "This subject is already assigned and has existing assessment components but no configuration record. Existing records were left untouched; review the assessment configuration before entering scores.",
      }
    }

    return {
      success: true,
      message: "This subject is already assigned to the selected class.",
    }
  } catch (error) {
    console.error("assignSubjectToClass:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to assign this subject. Please refresh and try again.",
    }
  }
}
