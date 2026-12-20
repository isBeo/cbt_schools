"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"

const route = "/dashboard/assessment-components"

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

const DEFAULT_COMPONENTS = [
  {
    code: "FIRST_TEST",
    name: "1st Test",
    maxScore: 10,
    weightPercentage: 10,
    sortOrder: 1,
  },
  {
    code: "SECOND_TEST",
    name: "2nd Test",
    maxScore: 15,
    weightPercentage: 15,
    sortOrder: 2,
  },
  {
    code: "ASSIGNMENT",
    name: "Assignment",
    maxScore: 5,
    weightPercentage: 5,
    sortOrder: 3,
  },
  {
    code: "CLASS_ACTIVITIES",
    name: "Class Activities",
    maxScore: 10,
    weightPercentage: 10,
    sortOrder: 4,
  },
  {
    code: "Obj",
    name: "Objective",
    maxScore: 20,
    weightPercentage: 20,
    sortOrder: 5,
  },
  {
    code: "Theory",
    name: "Theory",
    maxScore: 40,
    weightPercentage: 40,
    sortOrder: 6,
  },
]

export async function createAssessmentComponent(formData: FormData) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return { success: false, message: "You are not authorised." }
  }

  const name = String(formData.get("name") || "").trim()
  const classId = Number(formData.get("classId"))
  const subjectId = Number(formData.get("subjectId"))
  const maxScore = Number(formData.get("maxScore"))
  const weightPercentage = Number(formData.get("weightPercentage"))

  if (
    !name ||
    !Number.isInteger(classId) ||
    !Number.isInteger(subjectId) ||
    !Number.isFinite(maxScore) ||
    !Number.isFinite(weightPercentage) ||
    maxScore <= 0 ||
    weightPercentage <= 0 ||
    weightPercentage > 100
  ) {
    return { success: false, message: "Enter valid component details." }
  }

  try {
    const [currentSession, currentTerm, schoolClass, subject] =
      await Promise.all([
        prisma.academicSession.findFirst({
          where: { schoolId: admin.schoolId, isCurrent: true },
        }),
        prisma.academicTerm.findFirst({
          where: {
            schoolId: admin.schoolId,
            isCurrent: true,
            session: { isCurrent: true },
          },
        }),
        prisma.class.findFirst({
          where: { id: classId, schoolId: admin.schoolId },
        }),
        prisma.subject.findFirst({
          where: { id: subjectId, schoolId: admin.schoolId },
        }),
      ])

    if (!currentSession || !currentTerm) {
      return {
        success: false,
        message: "Set the current academic session and term first.",
      }
    }

    if (!schoolClass || !subject) {
      return {
        success: false,
        message: "Invalid class or subject selected.",
      }
    }

    if (currentTerm.sessionId !== currentSession.id) {
      return {
        success: false,
        message: "The current term does not belong to the current session.",
      }
    }

    const existing = await prisma.assessmentComponent.findMany({
      where: {
        schoolId: admin.schoolId,
        classId,
        subjectId,
        sessionId: currentSession.id,
        termId: currentTerm.id,
        isActive: true,
      },
    })

    const existingWeight = existing.reduce(
      (total, item) => total + Number(item.weightPercentage),
      0
    )

    if (existingWeight + weightPercentage > 100) {
      return {
        success: false,
        message: `The total weight cannot exceed 100%. Current total: ${existingWeight}%.`,
      }
    }

    const duplicate = existing.some(
      (item) => item.name.toLowerCase() === name.toLowerCase()
    )

    if (duplicate) {
      return {
        success: false,
        message: "This component already exists for this subject.",
      }
    }

    await prisma.assessmentComponent.create({
      data: {
        name,
        maxScore,
        weightPercentage,
        sortOrder: existing.length + 1,
        schoolId: admin.schoolId,
        classId,
        subjectId,
        sessionId: currentSession.id,
        termId: currentTerm.id,
      },
    })

    revalidatePath(route)

    return {
      success: true,
      message: "Assessment component created successfully.",
    }
  } catch (error) {
    console.error("createAssessmentComponent:", error)

    return {
      success: false,
      message: "Unable to create assessment component.",
    }
  }
}

/**
 * Creates the school's first active default assessment template.
 * Template creation is explicit and does not configure any class or subject.
 */
export async function createDefaultAssessmentTemplate() {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return { success: false, message: "You are not authorised." }
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const activeTemplate = await tx.assessmentTemplate.findFirst({
        where: { schoolId: admin.schoolId, isActive: true },
      })

      if (activeTemplate) {
        return {
          success: true,
          message: `An active assessment template already exists (Version ${activeTemplate.version}).`,
        }
      }

      const latest = await tx.assessmentTemplate.aggregate({
        where: { schoolId: admin.schoolId },
        _max: { version: true },
      })

      const template = await tx.assessmentTemplate.create({
        data: {
          name: "Default Assessment",
          version: (latest._max.version ?? 0) + 1,
          isActive: true,
          schoolId: admin.schoolId,
          components: {
            create: DEFAULT_COMPONENTS,
          },
        },
      })

      return {
        success: true,
        message: `Default assessment template Version ${template.version} created.`,
      }
    })

    revalidatePath(route)
    return result
  } catch (error) {
    console.error("createDefaultAssessmentTemplate:", error)

    return {
      success: false,
      message: "Unable to create the assessment template.",
    }
  }
}

/**
 * Applies the active template to distinct class-subject pairs found
 * in this school's teacher assignments.
 *
 * Any pair that already has assessment components is skipped.
 */
export async function applyAssessmentTemplate() {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return { success: false, message: "You are not authorised." }
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const [currentSession, currentTerm, template] = await Promise.all([
          tx.academicSession.findFirst({
            where: { schoolId: admin.schoolId, isCurrent: true },
          }),
          tx.academicTerm.findFirst({
            where: {
              schoolId: admin.schoolId,
              isCurrent: true,
              session: { isCurrent: true },
            },
          }),
          tx.assessmentTemplate.findFirst({
            where: { schoolId: admin.schoolId, isActive: true },
            include: {
              components: { orderBy: { sortOrder: "asc" } },
            },
            orderBy: { version: "desc" },
          }),
        ])

        if (!currentSession || !currentTerm) {
          return {
            success: false,
            message: "Set the current academic session and term first.",
          }
        }

        if (currentTerm.sessionId !== currentSession.id) {
          return {
            success: false,
            message: "The current term does not belong to the current session.",
          }
        }

        if (!template || template.components.length === 0) {
          return {
            success: false,
            message: "Create an assessment template before applying it.",
          }
        }

        const totalWeight = template.components.reduce(
          (total, component) => total + Number(component.weightPercentage),
          0
        )

        if (Math.abs(totalWeight - 100) > 0.001) {
          return {
            success: false,
            message: `The template weights must total 100%. Current total: ${totalWeight}%.`,
          }
        }

        if (
          template.components.some(
            (component) =>
              Number(component.maxScore) <= 0 ||
              Number(component.weightPercentage) <= 0
          )
        ) {
          return {
            success: false,
            message: "The template contains invalid component values.",
          }
        }

        // Only include assignments where both records belong to this school.
        const assignments = await tx.classSubject.findMany({
          where: {
            schoolId: admin.schoolId,
            class: { schoolId: admin.schoolId },
            subject: { schoolId: admin.schoolId },
          },
          select: {
            classId: true,
            subjectId: true,
          },
        })

        if (assignments.length === 0) {
          return {
            success: false,
            message: "No class-subject teacher assignments were found.",
          }
        }

        const existing = await tx.assessmentComponent.findMany({
          where: {
            schoolId: admin.schoolId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
          },
          select: {
            classId: true,
            subjectId: true,
          },
        })

        const existingPairs = new Set(
          existing.map((item) => `${item.classId}:${item.subjectId}`)
        )

        const eligiblePairs = assignments.filter(
          (pair) => !existingPairs.has(`${pair.classId}:${pair.subjectId}`)
        )

        const skippedPairs = assignments.length - eligiblePairs.length

        if (eligiblePairs.length === 0) {
          return {
            success: true,
            createdPairs: 0,
            skippedPairs,
            message:
              "No new configurations were created. All assigned pairs already have assessment components.",
          }
        }

        const rows = eligiblePairs.flatMap((pair) =>
          template.components.map((component) => ({
            name: component.name,
            maxScore: component.maxScore,
            weightPercentage: component.weightPercentage,
            sortOrder: component.sortOrder,
            isActive: true,
            schoolId: admin.schoolId,
            classId: pair.classId,
            subjectId: pair.subjectId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
            templateComponentId: component.id,
          }))
        )

        await tx.assessmentComponent.createMany({ data: rows })

        return {
          success: true,
          createdPairs: eligiblePairs.length,
          skippedPairs,
          message: `Template applied to ${eligiblePairs.length} class-subject pair(s). ${skippedPairs} existing pair(s) skipped.`,
        }
      },
      {
        maxWait: 30_000,
        timeout: 120_000,
      }
    )

    revalidatePath(route)
    return result
  } catch (error) {
    console.error("applyAssessmentTemplate:", error)

    return {
      success: false,
      message:
        "Unable to apply the template. No partial application was intended; check the database and try again.",
    }
  }
}


export async function resetCurrentTermAssessments(
  _confirmationPhrase: string,
  _expectedSnapshot: {
    counts: {
      assessmentComponents: number
      manualExams: number
      manualScores: number
      compiledReports: number
      cbtExams: number
      reconnectableCbtExams: number
      cbtExamsRequiringReview: number
      examsLinkedOutsideCurrentComponents: number
      unassignedCbtExams: number
    }
    pairCount: number
    newComponentCount: number
    pairs: {
      classId: number
      subjectId: number
      existingComponentCount: number
      hasAssignment: boolean
      cbtExamCount: number
      cbtAllocatedMarks: number
      reconnectableCbtExamCount: number
      externallyLinkedCbtExamCount: number
      exceedsExaminationLimit: boolean
    }[]
  }
) {
  return {
    success: false as const,
    message:
      "This legacy reset operation has been disabled because it is incompatible with Results Compilation V1. No database changes were made.",
  }
}

export async function migrateAssessmentComponentsToObjectiveTheory() {
  return {
    success: false as const,
    message:
      "This legacy migration has been disabled because Results Compilation V1 now manages assessment configurations. No database changes were made.",
  }
}