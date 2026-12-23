
"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@/lib/generated/prisma/client"
import { revalidatePath } from "next/cache"
import type { ObjectiveExamMode } from "@/lib/results/types"

export type { ObjectiveExamMode } from "@/lib/results/types"

type ComponentSetting = {
  id: number
  isActive: boolean
  maxScore: number
  weightPercentage: number
}

type UpdateObjectiveConfigurationInput = {
  classId: number
  subjectId: number
  sessionId: number
  termId: number
  objectiveExamMode: ObjectiveExamMode
  usesCbtObjective: boolean
  hasTheory?: boolean
  components?: ComponentSetting[]
  confirmChange: boolean
}

const MODE_LABELS: Record<ObjectiveExamMode, string> = {
  CBT: "CBT Objective examination",
  MANUAL: "Manual paper-and-pencil Objective examination",
  NONE: "No Objective examination",
  CUSTOM: "Custom assessment configuration",
}

export async function updateSubjectObjectiveConfiguration(
  input: UpdateObjectiveConfigurationInput
) {
  const session = await auth()

  if (
    !session?.user ||
    !["SCHOOL_ADMIN", "TEACHER"].includes(session.user.role ?? "")
  ) {
    return {
      success: false,
      message:
        "You are not authorized to change this assessment configuration.",
    }
  }

  const schoolId = Number(session.user.schoolId)
  const userId = Number(session.user.id)
  const role = session.user.role

  if (
    !Number.isInteger(schoolId) ||
    schoolId <= 0 ||
    !Number.isInteger(userId) ||
    userId <= 0 ||
    !input ||
    !Number.isInteger(input.classId) ||
    !Number.isInteger(input.subjectId) ||
    !Number.isInteger(input.sessionId) ||
    !Number.isInteger(input.termId) ||
    !["CBT", "MANUAL", "NONE", "CUSTOM"].includes(input.objectiveExamMode) ||
    typeof input.usesCbtObjective !== "boolean" ||
    (input.hasTheory !== undefined && typeof input.hasTheory !== "boolean") ||
    typeof input.confirmChange !== "boolean"
  ) {
    return {
      success: false,
      message: "Invalid assessment configuration information.",
    }
  }

  if (input.objectiveExamMode === "CUSTOM") {
    if (
      !Array.isArray(input.components) ||
      input.components.length === 0 ||
      input.components.length > 20
    ) {
      return {
        success: false,
        message: "Custom configuration must include its assessment components.",
      }
    }

    const ids = input.components.map((component) => component.id)

    if (
      ids.some((id) => !Number.isInteger(id) || id <= 0) ||
      new Set(ids).size !== ids.length ||
      input.components.some(
        (component) =>
          typeof component.isActive !== "boolean" ||
          !Number.isFinite(component.maxScore) ||
          component.maxScore < 0 ||
          !Number.isFinite(component.weightPercentage) ||
          component.weightPercentage < 0 ||
          component.weightPercentage > 100 ||
          (component.isActive &&
            (component.maxScore <= 0 || component.weightPercentage <= 0))
      )
    ) {
      return {
        success: false,
        message: "One or more custom component settings are invalid.",
      }
    }

    const activeWeight = input.components
      .filter((component) => component.isActive)
      .reduce((total, component) => total + component.weightPercentage, 0)

    if (Math.abs(activeWeight - 100) > 0.000001) {
      return {
        success: false,
        message:
          "The active assessment component weights must total exactly 100%.",
      }
    }
  }

  if (
    input.objectiveExamMode !== "CUSTOM" &&
    input.objectiveExamMode !== "NONE" &&
    input.usesCbtObjective !== (input.objectiveExamMode === "CBT")
  ) {
    return {
      success: false,
      message:
        "The Objective examination source does not match the selected mode.",
    }
  }

  if (input.objectiveExamMode === "NONE" && input.usesCbtObjective) {
    return {
      success: false,
      message:
        "An examination without an Objective component cannot use CBT Objective scores.",
    }
  }

  try {
    await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const [schoolClass, subject, academicSession, academicTerm] =
          await Promise.all([
            tx.class.findFirst({
              where: { id: input.classId, schoolId },
              select: { id: true, name: true },
            }),
            tx.subject.findFirst({
              where: { id: input.subjectId, schoolId },
              select: { id: true, name: true },
            }),
            tx.academicSession.findFirst({
              where: {
                id: input.sessionId,
                schoolId,
                isCurrent: true,
              },
              select: { id: true, name: true },
            }),
            tx.academicTerm.findFirst({
              where: {
                id: input.termId,
                schoolId,
                sessionId: input.sessionId,
                isCurrent: true,
              },
              select: { id: true, name: true },
            }),
          ])

        if (!schoolClass || !subject || !academicSession || !academicTerm) {
          throw new Error(
            "The selected class, subject or academic period is invalid."
          )
        }

        if (role === "TEACHER") {
          const assignment = await tx.teacherAssignment.findFirst({
            where: {
              teacherId: userId,
              classId: input.classId,
              subjectId: input.subjectId,
              class: { schoolId },
              subject: { schoolId },
            },
            select: { id: true },
          })

          if (!assignment) {
            throw new Error(
              "You are not assigned to teach this subject in this class."
            )
          }
        }

        const existingConfiguration =
          await tx.subjectAssessmentConfiguration.findUnique({
            where: {
              schoolId_classId_subjectId_sessionId_termId: {
                schoolId,
                classId: input.classId,
                subjectId: input.subjectId,
                sessionId: input.sessionId,
                termId: input.termId,
              },
            },
            select: {
              id: true,
              objectiveExamMode: true,
              usesCbtObjective: true,
              hasTheory: true,
            },
          })

        const currentMode = existingConfiguration?.objectiveExamMode ?? "MANUAL"

        const nextHasTheory =
          input.objectiveExamMode === "CUSTOM"
            ? (input.hasTheory ?? existingConfiguration?.hasTheory ?? true)
            : true

        const currentHasTheory = existingConfiguration?.hasTheory ?? true

        const components = await tx.assessmentComponent.findMany({
          where: {
            schoolId,
            classId: input.classId,
            subjectId: input.subjectId,
            sessionId: input.sessionId,
            termId: input.termId,
          },
          include: {
            templateComponent: {
              select: { code: true },
            },
          },
        })

        if (components.length === 0) {
          throw new Error(
            "No assessment components were found for this class and subject."
          )
        }

        const objective = components.find(
          (component) => component.templateComponent?.code === "Obj"
        )

        const theory = components.find(
          (component) => component.templateComponent?.code === "Theory"
        )

        if (input.objectiveExamMode !== "CUSTOM" && (!objective || !theory)) {
          throw new Error(
            "Objective and Theory assessment components must exist before changing this setting."
          )
        }

        let nextUsesCbtObjective = input.usesCbtObjective
        const updates: ComponentSetting[] = []

        if (input.objectiveExamMode === "CUSTOM") {
          const submittedIds = new Set(
            input.components!.map((component) => component.id)
          )

          if (
            submittedIds.size !== components.length ||
            components.some((component) => !submittedIds.has(component.id))
          ) {
            throw new Error(
              "The custom configuration does not match the current assessment components. Refresh the page and try again."
            )
          }

          if (
            nextUsesCbtObjective &&
            !input.components!.some(
              (setting) => setting.id === objective?.id && setting.isActive
            )
          ) {
            throw new Error(
              "CBT Objective can only be selected when the Objective component is active."
            )
          }

          const activeWeight = input
            .components!.filter((setting) => setting.isActive)
            .reduce((total, setting) => total + setting.weightPercentage, 0)

          if (Math.abs(activeWeight - 100) > 0.000001) {
            throw new Error(
              "The active assessment component weights must total exactly 100%."
            )
          }

          updates.push(...input.components!)
        } else {
          if (!objective || !theory) {
            throw new Error(
              "Objective and Theory assessment components must exist before changing this setting."
            )
          }

          nextUsesCbtObjective = input.objectiveExamMode === "CBT"

          const objectiveEnabled = input.objectiveExamMode !== "NONE"

          const objectiveMaximum = objectiveEnabled ? 20 : 0
          const theoryMaximum = objectiveEnabled ? 40 : 60

          updates.push(
            {
              id: objective.id,
              isActive: objectiveEnabled,
              maxScore: objectiveMaximum,
              weightPercentage: objectiveMaximum,
            },
            {
              id: theory.id,
              isActive: true,
              maxScore: theoryMaximum,
              weightPercentage: theoryMaximum,
            }
          )
        }

        const changedComponents = updates.filter((setting) => {
          const existing = components.find(
            (component) => component.id === setting.id
          )

          if (!existing) return true

          return (
            existing.isActive !== setting.isActive ||
            Number(existing.maxScore) !== setting.maxScore ||
            Number(existing.weightPercentage) !== setting.weightPercentage
          )
        })

        const configurationChanged =
          !existingConfiguration ||
          currentMode !== input.objectiveExamMode ||
          (existingConfiguration?.usesCbtObjective ?? false) !==
            nextUsesCbtObjective ||
          currentHasTheory !== nextHasTheory ||
          changedComponents.length > 0

        if (!configurationChanged) return

        if (!input.confirmChange) {
          throw new Error(
            "Please confirm that you want to change this assessment configuration."
          )
        }

        const finalizedResult = await tx.termResult.findFirst({
          where: {
            schoolId,
            classId: input.classId,
            sessionId: input.sessionId,
            termId: input.termId,
            status: "FINALIZED",
          },
          select: { id: true },
        })

        if (finalizedResult) {
          throw new Error(
            "This class already has finalized term results. The assessment configuration cannot be changed."
          )
        }

        // Only CBT examinations with actual learner attempts are protected.
        // Unused examinations and their questions/options remain untouched.
        const cbtExamScope = {
          classId: input.classId,
          subjectId: input.subjectId,
          session: academicSession.name,
          term: academicTerm.name,
        }

        for (const setting of changedComponents) {
          const [learnerScores, cbtExamsWithAttempts, linkedManualScores] =
            await Promise.all([
              tx.learnerAssessmentScore.findMany({
                where: {
                  schoolId,
                  classId: input.classId,
                  subjectId: input.subjectId,
                  sessionId: input.sessionId,
                  termId: input.termId,
                  assessmentComponentId: setting.id,
                },
                select: { score: true },
              }),
              tx.exam.count({
                where: {
                  ...cbtExamScope,
                  assessmentComponentId: setting.id,
                  attempts: {
                    some: {},
                  },
                },
              }),
              tx.manualExamScore.findMany({
                where: {
                  manualExam: {
                    is: {
                      schoolId,
                      classId: input.classId,
                      subjectId: input.subjectId,
                      sessionId: input.sessionId,
                      termId: input.termId,
                      assessmentComponentId: setting.id,
                    },
                  },
                },
                select: { score: true },
              }),
            ])

          const preservingCbtObjective =
            setting.id === objective?.id && nextUsesCbtObjective

          const hasInvalidLearnerScore = learnerScores.some(
            (record) =>
              !setting.isActive ||
              Number(record.score) < 0 ||
              Number(record.score) > setting.maxScore
          )

          const hasInvalidLegacyScore = linkedManualScores.some(
            (record) =>
              !setting.isActive ||
              Number(record.score) < 0 ||
              Number(record.score) > setting.maxScore
          )

          if (
            hasInvalidLearnerScore ||
            hasInvalidLegacyScore ||
            (cbtExamsWithAttempts > 0 && !preservingCbtObjective)
          ) {
            const component = components.find((item) => item.id === setting.id)

            throw new Error(
              `The "${component?.name ?? "assessment"}" component has existing scores or examinations with learner attempts that conflict with this configuration change. Review those records before proceeding. No records were deleted or changed.`
            )
          }
        }

        const objectiveSourceChanged =
          (existingConfiguration?.usesCbtObjective ?? false) !==
          nextUsesCbtObjective

        if (
          objective &&
          objectiveSourceChanged &&
          !changedComponents.some((component) => component.id === objective.id)
        ) {
          const [manualScores, cbtExamsWithAttempts, linkedManualScores] =
            await Promise.all([
              tx.learnerAssessmentScore.count({
                where: {
                  schoolId,
                  classId: input.classId,
                  subjectId: input.subjectId,
                  sessionId: input.sessionId,
                  termId: input.termId,
                  assessmentComponentId: objective.id,
                },
              }),
              tx.exam.count({
                where: {
                  ...cbtExamScope,
                  assessmentComponentId: objective.id,
                  attempts: {
                    some: {},
                  },
                },
              }),
              tx.manualExamScore.count({
                where: {
                  manualExam: {
                    is: {
                      schoolId,
                      classId: input.classId,
                      subjectId: input.subjectId,
                      sessionId: input.sessionId,
                      termId: input.termId,
                      assessmentComponentId: objective.id,
                    },
                  },
                },
              }),
            ])

          if (
            manualScores > 0 ||
            linkedManualScores > 0 ||
            (cbtExamsWithAttempts > 0 && !nextUsesCbtObjective)
          ) {
            throw new Error(
              "Existing Objective records with learner scores or attempts conflict with the selected score source. Review those records before changing the source. No records were deleted or changed."
            )
          }
        }

        await tx.subjectAssessmentConfiguration.upsert({
          where: {
            schoolId_classId_subjectId_sessionId_termId: {
              schoolId,
              classId: input.classId,
              subjectId: input.subjectId,
              sessionId: input.sessionId,
              termId: input.termId,
            },
          },
          create: {
            schoolId,
            classId: input.classId,
            subjectId: input.subjectId,
            sessionId: input.sessionId,
            termId: input.termId,
            objectiveExamMode: input.objectiveExamMode,
            usesCbtObjective: nextUsesCbtObjective,
            hasTheory: nextHasTheory,
          },
          update: {
            objectiveExamMode: input.objectiveExamMode,
            usesCbtObjective: nextUsesCbtObjective,
            hasTheory: nextHasTheory,
          },
        })

        for (const setting of changedComponents) {
          await tx.assessmentComponent.update({
            where: { id: setting.id },
            data: {
              isActive: setting.isActive,
              maxScore: setting.maxScore,
              weightPercentage: setting.weightPercentage,
            },
          })
        }

        const invalidatedDrafts = await tx.termResult.deleteMany({
          where: {
            schoolId,
            classId: input.classId,
            sessionId: input.sessionId,
            termId: input.termId,
            status: "DRAFT",
          },
        })

        await tx.auditLog.create({
          data: {
            userId,
            schoolId,
            actorName: session.user.name?.trim() || "School Staff",
            actorRole: role,
            action: "UPDATE",
            entity: "SUBJECT_ASSESSMENT_CONFIGURATION",
            entityId: `${input.classId}-${input.subjectId}-${input.sessionId}-${input.termId}`,
            description:
              `${subject.name} in ${schoolClass.name}: assessment configuration changed from ` +
              `${MODE_LABELS[currentMode]} to ${MODE_LABELS[input.objectiveExamMode]}. ` +
              `Theory examination: ${input.objectiveExamMode === "CUSTOM" ? (nextHasTheory ? "Enabled" : "Disabled") : "Required"}.`,
            metadata: {
              classId: input.classId,
              subjectId: input.subjectId,
              sessionId: input.sessionId,
              termId: input.termId,
              previousObjectiveExamMode: currentMode,
              objectiveExamMode: input.objectiveExamMode,
              previousHasTheory: currentHasTheory,
              hasTheory: nextHasTheory,
              usesCbtObjective: nextUsesCbtObjective,
              changedComponentIds: changedComponents.map(
                (component) => component.id
              ),
              invalidatedDraftResultCount: invalidatedDrafts.count,
              components: updates,
            },
          },
        })
      },
      {
        maxWait: 15000,
        timeout: 30000,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    revalidatePath("/dashboard/results/score-entry")
    revalidatePath("/dashboard/results")
    revalidatePath("/dashboard/assessment-components")

    return {
      success: true,
      message: "Assessment configuration updated successfully.",
    }
  } catch (error) {
    console.error("Update assessment configuration error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to update the assessment configuration.",
    }
  }
}
