"use server"

import type { Session } from "next-auth"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@/lib/generated/prisma/client"
import { revalidatePath } from "next/cache"

type ObjectiveExamMode = "CBT" | "MANUAL" | "NONE" | "CUSTOM"

type SaveLearnerAssessmentScoreInput = {
  studentId: number
  assessmentComponentId: number
  score: number | null
}

type AssessmentComponentScope = {
  id: number
  name: string
  maxScore: Prisma.Decimal
  weightPercentage: Prisma.Decimal
  classId: number
  subjectId: number
  sessionId: number
  termId: number
  templateComponent: {
    code: string
  } | null
}

async function getAccount(session: Session | null) {
  const userId = Number(session?.user?.id)
  const schoolId = Number(session?.user?.schoolId)
  const role = session?.user?.role

  if (
    !session?.user?.id ||
    !role ||
    !Number.isInteger(userId) ||
    userId <= 0 ||
    !Number.isInteger(schoolId) ||
    schoolId <= 0
  ) {
    return null
  }

  return {
    userId,
    schoolId,
    role,
    actorName: session.user.name ?? "School User",
  }
}

/**
 * Enforces the saved Objective/Theory configuration.
 *
 * These checks run on the server inside the score-saving transaction.
 * Browser-disabled inputs are never treated as security validation.
 */
async function validateComponentConfiguration(
  tx: Prisma.TransactionClient,
  {
    schoolId,
    studentId,
    component,
    manualObjectiveFallback = false,
  }: {
    schoolId: number
    studentId: number
    component: AssessmentComponentScope
    manualObjectiveFallback?: boolean
  }
) {
  const code = component.templateComponent?.code

  if (code !== "Obj" && code !== "Theory") {
    if (manualObjectiveFallback) {
      throw new Error(
        "Manual Objective fallback can only be used for the Objective component."
      )
    }
    return
  }

  if (manualObjectiveFallback && code !== "Obj") {
    throw new Error(
      "Manual Objective fallback can only be used for the Objective component."
    )
  }

  const configuration = await tx.subjectAssessmentConfiguration.findUnique({
    where: {
      schoolId_classId_subjectId_sessionId_termId: {
        schoolId,
        classId: component.classId,
        subjectId: component.subjectId,
        sessionId: component.sessionId,
        termId: component.termId,
      },
    },
    select: {
      objectiveExamMode: true,
      usesCbtObjective: true,
      hasTheory: true,
    },
  })

  const mode: ObjectiveExamMode = configuration?.objectiveExamMode ?? "MANUAL"
  const hasTheory = configuration?.hasTheory ?? true
  const usesCbtObjective = configuration?.usesCbtObjective ?? false

  const maximumScore = Number(component.maxScore)
  const weightPercentage = Number(component.weightPercentage)

  if (manualObjectiveFallback) {
    const fallbackAllowed =
      mode === "CBT" || (mode === "CUSTOM" && usesCbtObjective)

    if (code !== "Obj" || !fallbackAllowed) {
      throw new Error(
        "Manual Objective fallback is only available when this subject uses CBT Objective."
      )
    }
  }

  if (mode === "CUSTOM") {
    if (code === "Obj" && usesCbtObjective) {
      if (!manualObjectiveFallback) {
        throw new Error(
          "Manual Objective entry is available only as a fallback when this learner has no submitted CBT Objective result."
        )
      }

      const submittedCbtResult = await tx.examAttempt.findFirst({
        where: {
          studentId,
          submittedAt: { not: null },
          status: { in: ["SUBMITTED", "GRADED"] },
          exam: {
            assessmentComponentId: component.id,
          },
          result: {
            isNot: null,
          },
        },
        select: {
          id: true,
        },
      })

      if (submittedCbtResult) {
        throw new Error(
          "This learner already has a submitted CBT Objective result. The CBT result takes priority over manual fallback."
        )
      }
    }

    return
  }

  if (mode === "NONE" && !hasTheory) {
    throw new Error(
      "Invalid assessment configuration. At least one of Objective or Theory must be available."
    )
  }

  if (code === "Obj") {
    if (mode === "NONE") {
      throw new Error(
        "Objective examination is disabled for this subject. Objective scores cannot be entered."
      )
    }

    const expectedMaximum = hasTheory ? 20 : 60
    const expectedWeight = hasTheory ? 20 : 60

    if (
      maximumScore !== expectedMaximum ||
      weightPercentage !== expectedWeight
    ) {
      throw new Error(
        `Objective configuration is inconsistent. Objective must be allocated ${expectedMaximum} marks and ${expectedWeight}%. Save the assessment configuration again before entering scores.`
      )
    }

    const objectiveUsesCbt = mode === "CBT"

    if (objectiveUsesCbt && !manualObjectiveFallback) {
      throw new Error(
        "Manual Objective entry is available only as a fallback when this learner has no submitted CBT Objective result."
      )
    }

    if (!objectiveUsesCbt && manualObjectiveFallback) {
      throw new Error(
        "Manual Objective fallback is only available for CBT Objective subjects."
      )
    }

    const submittedCbtResult = await tx.examAttempt.findFirst({
      where: {
        studentId,
        submittedAt: { not: null },
        status: { in: ["SUBMITTED", "GRADED"] },
        exam: {
          assessmentComponentId: component.id,
        },
        result: {
          isNot: null,
        },
      },
      select: {
        id: true,
      },
    })

    if (submittedCbtResult) {
      throw new Error(
        "This learner already has a submitted CBT Objective result. The CBT result takes priority over manual fallback."
      )
    }
  }

  if (code === "Theory") {
    if (!hasTheory) {
      throw new Error(
        "Theory examination is disabled for this subject. Theory scores cannot be entered."
      )
    }

    const expectedMaximum = mode === "NONE" ? 60 : 40
    const expectedWeight = mode === "NONE" ? 60 : 40

    if (
      maximumScore !== expectedMaximum ||
      weightPercentage !== expectedWeight
    ) {
      throw new Error(
        `Theory configuration is inconsistent. Theory must be allocated ${expectedMaximum} marks and ${expectedWeight}%. Save the assessment configuration again before entering scores.`
      )
    }
  }
}

async function validateTeacherAssignment(
  tx: Prisma.TransactionClient,
  {
    role,
    userId,
    schoolId,
    classId,
    subjectId,
    componentName,
  }: {
    role: string
    userId: number
    schoolId: number
    classId: number
    subjectId: number
    componentName: string
  }
) {
  if (role !== "TEACHER") {
    return
  }

  const assignment = await tx.teacherAssignment.findFirst({
    where: {
      teacherId: userId,
      classId,
      subjectId,
      class: {
        schoolId,
      },
      subject: {
        schoolId,
      },
    },
    select: {
      id: true,
    },
  })

  if (!assignment) {
    throw new Error(
      `You are not assigned to teach ${componentName} for this class and subject.`
    )
  }
}

async function validateCurrentAcademicPeriod(
  tx: Prisma.TransactionClient,
  {
    schoolId,
    sessionId,
    termId,
  }: {
    schoolId: number
    sessionId: number
    termId: number
  }
) {
  const [activeSession, activeTerm] = await Promise.all([
    tx.academicSession.findFirst({
      where: {
        id: sessionId,
        schoolId,
        isCurrent: true,
      },
      select: {
        id: true,
      },
    }),
    tx.academicTerm.findFirst({
      where: {
        id: termId,
        schoolId,
        sessionId,
        isCurrent: true,
      },
      select: {
        id: true,
      },
    }),
  ])

  if (!activeSession || !activeTerm) {
    throw new Error(
      "Scores can only be entered for your school's current academic session and term."
    )
  }
}

/**
 * Prevents any score changes after results have been finalized
 * for the affected class, academic session and term.
 *
 * This check must remain inside the score-saving transaction.
 */
async function validateNoFinalizedTermResults(
  tx: Prisma.TransactionClient,
  {
    schoolId,
    classId,
    sessionId,
    termId,
  }: {
    schoolId: number
    classId: number
    sessionId: number
    termId: number
  }
) {
  const finalizedResult = await tx.termResult.findFirst({
    where: {
      schoolId,
      classId,
      sessionId,
      termId,
      status: "FINALIZED",
    },
    select: {
      id: true,
    },
  })

  if (finalizedResult) {
    throw new Error(
      "These term results have already been finalized. Assessment scores can no longer be changed."
    )
  }
}

async function validateLearner(
  tx: Prisma.TransactionClient,
  {
    studentId,
    schoolId,
    classId,
  }: {
    studentId: number
    schoolId: number
    classId: number
  }
) {
  const learner = await tx.student.findFirst({
    where: {
      id: studentId,
      schoolId,
      classId,
      isArchived: false,
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
    },
  })

  if (!learner) {
    throw new Error("The selected learner does not belong to this class.")
  }

  return learner
}

async function saveScoreRecord(
  tx: Prisma.TransactionClient,
  {
    schoolId,
    userId,
    studentId,
    component,
    score,
  }: {
    schoolId: number
    userId: number
    studentId: number
    component: AssessmentComponentScope
    score: number | null
  }
) {
  if (score === null) {
    await tx.learnerAssessmentScore.deleteMany({
      where: {
        studentId,
        assessmentComponentId: component.id,
        schoolId,
      },
    })

    return
  }

  await tx.learnerAssessmentScore.upsert({
    where: {
      studentId_assessmentComponentId: {
        studentId,
        assessmentComponentId: component.id,
      },
    },
    create: {
      schoolId,
      studentId,
      classId: component.classId,
      subjectId: component.subjectId,
      sessionId: component.sessionId,
      termId: component.termId,
      assessmentComponentId: component.id,
      score,
      enteredById: userId,
    },
    update: {
      score,
      enteredById: userId,
      classId: component.classId,
      subjectId: component.subjectId,
      sessionId: component.sessionId,
      termId: component.termId,
    },
  })
}

async function createScoreAuditLog(
  tx: Prisma.TransactionClient,
  {
    schoolId,
    userId,
    actorName,
    role,
    studentId,
    learnerName,
    component,
    score,
    batchSave = false,
  }: {
    schoolId: number
    userId: number
    actorName: string
    role: string
    studentId: number
    learnerName: string
    component: AssessmentComponentScope
    score: number | null
    batchSave?: boolean
  }
) {
  await tx.auditLog.create({
    data: {
      userId,
      schoolId,
      actorName,
      actorRole: role,
      action: "UPDATE",
      entity: "LEARNER_ASSESSMENT_SCORE",
      entityId: `${studentId}-${component.id}`,
      description:
        score === null
          ? `Cleared ${component.name} score for ${learnerName}.`
          : `Saved ${component.name} score (${score}) for ${learnerName}.`,
      metadata: {
        studentId,
        learnerName,
        assessmentComponentId: component.id,
        componentName: component.name,
        score,
        batchSave,
      },
    },
  })
}

function revalidateScoreEntryPaths() {
  revalidatePath("/dashboard/results")
  revalidatePath("/dashboard/results/score-entry")
  revalidatePath("/dashboard/audit-logs")
}

export async function saveLearnerAssessmentScore(
  input: SaveLearnerAssessmentScoreInput
) {
  const session = await auth()
  const account = await getAccount(session)

  if (!account) {
    return {
      success: false,
      message: "Please sign in again to continue.",
    }
  }

  if (account.role !== "SCHOOL_ADMIN" && account.role !== "TEACHER") {
    return {
      success: false,
      message: "You are not authorized to enter assessment scores.",
    }
  }

  if (
    !input ||
    typeof input !== "object" ||
    !Number.isInteger(input.studentId) ||
    input.studentId <= 0 ||
    !Number.isInteger(input.assessmentComponentId) ||
    input.assessmentComponentId <= 0 ||
    (input.score !== null &&
      (typeof input.score !== "number" ||
        !Number.isFinite(input.score) ||
        input.score < 0))
  ) {
    return {
      success: false,
      message: "Invalid learner or assessment score.",
    }
  }

  const { studentId, assessmentComponentId, score } = input

  try {
    await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const component = await tx.assessmentComponent.findFirst({
          where: {
            id: assessmentComponentId,
            schoolId: account.schoolId,
            isActive: true,
            class: {
              is: {
                schoolId: account.schoolId,
              },
            },
            subject: {
              is: {
                schoolId: account.schoolId,
              },
            },
          },
          select: {
            id: true,
            name: true,
            maxScore: true,
            weightPercentage: true,
            classId: true,
            subjectId: true,
            sessionId: true,
            termId: true,
            templateComponent: {
              select: {
                code: true,
              },
            },
          },
        })

        if (!component) {
          throw new Error(
            "Assessment component not found, inactive or not associated with your school."
          )
        }

        await validateCurrentAcademicPeriod(tx, {
          schoolId: account.schoolId,
          sessionId: component.sessionId,
          termId: component.termId,
        })

        await validateNoFinalizedTermResults(tx, {
          schoolId: account.schoolId,
          classId: component.classId,
          sessionId: component.sessionId,
          termId: component.termId,
        })

        const maximumScore = Number(component.maxScore)

        if (score !== null && score > maximumScore) {
          throw new Error(
            `The maximum score for ${component.name} is ${maximumScore}.`
          )
        }

        await validateTeacherAssignment(tx, {
          role: account.role,
          userId: account.userId,
          schoolId: account.schoolId,
          classId: component.classId,
          subjectId: component.subjectId,
          componentName: component.name,
        })

        const learner = await validateLearner(tx, {
          studentId,
          schoolId: account.schoolId,
          classId: component.classId,
        })

        await validateComponentConfiguration(tx, {
          schoolId: account.schoolId,
          studentId,
          component,
        })

        await saveScoreRecord(tx, {
          schoolId: account.schoolId,
          userId: account.userId,
          studentId,
          component,
          score,
        })

        await tx.termResult.deleteMany({
          where: {
            schoolId: account.schoolId,
            classId: component.classId,
            sessionId: component.sessionId,
            termId: component.termId,
            status: "DRAFT",
          },
        })

        await createScoreAuditLog(tx, {
          schoolId: account.schoolId,
          userId: account.userId,
          actorName: account.actorName,
          role: account.role,
          studentId,
          learnerName: `${learner.firstName} ${learner.lastName}`,
          component,
          score,
        })
      },
      {
        maxWait: 15000,
        timeout: 30000,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    revalidateScoreEntryPaths()

    return {
      success: true,
      message:
        score === null
          ? "Assessment score cleared successfully."
          : "Assessment score saved successfully.",
    }
  } catch (error) {
    console.error("Save learner assessment score error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to save the assessment score.",
    }
  }
}

type SaveLearnerAssessmentScoresInput = {
  studentId: number
  scores: {
    assessmentComponentId: number
    score: number | null
    manualObjectiveFallback?: boolean
  }[]
}

export async function saveLearnerAssessmentScores(
  input: SaveLearnerAssessmentScoresInput
) {
  const session = await auth()
  const account = await getAccount(session)

  if (!account) {
    return {
      success: false,
      message: "Please sign in again to continue.",
    }
  }

  if (account.role !== "SCHOOL_ADMIN" && account.role !== "TEACHER") {
    return {
      success: false,
      message: "You are not authorized to enter assessment scores.",
    }
  }

  if (
    !input ||
    !Number.isInteger(input.studentId) ||
    input.studentId <= 0 ||
    !Array.isArray(input.scores) ||
    input.scores.length === 0 ||
    input.scores.length > 6
  ) {
    return {
      success: false,
      message: "Invalid assessment score submission.",
    }
  }

  const componentIds = input.scores.map((item) => item?.assessmentComponentId)

  if (
    componentIds.some((id) => !Number.isInteger(id) || id <= 0) ||
    new Set(componentIds).size !== componentIds.length ||
    input.scores.some(
      (item) =>
        !item ||
        (item.manualObjectiveFallback !== undefined &&
          typeof item.manualObjectiveFallback !== "boolean") ||
        (item.score !== null &&
          (typeof item.score !== "number" ||
            !Number.isFinite(item.score) ||
            item.score < 0))
    )
  ) {
    return {
      success: false,
      message: "One or more submitted scores are invalid.",
    }
  }

  try {
    await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        let batchScope: {
          classId: number
          subjectId: number
          sessionId: number
          termId: number
        } | null = null

        const validatedItems: {
          component: AssessmentComponentScope
          score: number | null
          manualObjectiveFallback: boolean
          learner: {
            id: number
            firstName: string
            lastName: string
          }
        }[] = []

        for (const item of input.scores) {
          const component = await tx.assessmentComponent.findFirst({
            where: {
              id: item.assessmentComponentId,
              schoolId: account.schoolId,
              isActive: true,
              class: {
                is: {
                  schoolId: account.schoolId,
                },
              },
              subject: {
                is: {
                  schoolId: account.schoolId,
                },
              },
            },
            select: {
              id: true,
              name: true,
              maxScore: true,
              weightPercentage: true,
              classId: true,
              subjectId: true,
              sessionId: true,
              termId: true,
              templateComponent: {
                select: {
                  code: true,
                },
              },
            },
          })

          if (!component) {
            throw new Error(
              "An assessment component is inactive, unavailable or does not belong to your school."
            )
          }

          if (!batchScope) {
            batchScope = {
              classId: component.classId,
              subjectId: component.subjectId,
              sessionId: component.sessionId,
              termId: component.termId,
            }
          } else if (
            batchScope.classId !== component.classId ||
            batchScope.subjectId !== component.subjectId ||
            batchScope.sessionId !== component.sessionId ||
            batchScope.termId !== component.termId
          ) {
            throw new Error(
              "All scores in one save operation must belong to the same class, subject and academic period."
            )
          }

          const maximumScore = Number(component.maxScore)

          if (item.score !== null && item.score > maximumScore) {
            throw new Error(
              `${component.name}: maximum score is ${maximumScore}.`
            )
          }

          await validateCurrentAcademicPeriod(tx, {
            schoolId: account.schoolId,
            sessionId: component.sessionId,
            termId: component.termId,
          })

          await validateNoFinalizedTermResults(tx, {
            schoolId: account.schoolId,
            classId: component.classId,
            sessionId: component.sessionId,
            termId: component.termId,
          })

          await validateTeacherAssignment(tx, {
            role: account.role,
            userId: account.userId,
            schoolId: account.schoolId,
            classId: component.classId,
            subjectId: component.subjectId,
            componentName: component.name,
          })

          const learner = await validateLearner(tx, {
            studentId: input.studentId,
            schoolId: account.schoolId,
            classId: component.classId,
          })

          await validateComponentConfiguration(tx, {
            schoolId: account.schoolId,
            studentId: input.studentId,
            component,
            manualObjectiveFallback: item.manualObjectiveFallback === true,
          })

          validatedItems.push({
            component,
            score: item.score,
            manualObjectiveFallback: item.manualObjectiveFallback === true,
            learner,
          })
        }

        for (const item of validatedItems) {
          await saveScoreRecord(tx, {
            schoolId: account.schoolId,
            userId: account.userId,
            studentId: input.studentId,
            component: item.component,
            score: item.score,
          })

          await createScoreAuditLog(tx, {
            schoolId: account.schoolId,
            userId: account.userId,
            actorName: account.actorName,
            role: account.role,
            studentId: input.studentId,
            learnerName: `${item.learner.firstName} ${item.learner.lastName}`,
            component: item.component,
            score: item.score,
            batchSave: true,
          })
        }

        if (batchScope) {
          await tx.termResult.deleteMany({
            where: {
              schoolId: account.schoolId,
              classId: batchScope.classId,
              sessionId: batchScope.sessionId,
              termId: batchScope.termId,
              status: "DRAFT",
            },
          })
        }
      },
      {
        maxWait: 15000,
        timeout: 30000,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    revalidateScoreEntryPaths()

    return {
      success: true,
      message: "All changed assessment scores were saved successfully.",
    }
  } catch (error) {
    console.error("Save learner assessment scores error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to save the assessment scores.",
    }
  }
}

// Retained for compatibility with the existing administrator UI.
// Approval is no longer required before manual Objective entry.

export async function setManualObjectiveApproval(
  assessmentComponentId: number,
  approved: boolean
) {
  const session = await auth()
  const account = await getAccount(session)

  if (!account || account.role !== "SCHOOL_ADMIN") {
    return {
      success: false,
      message:
        "Only a school administrator can update Objective approval settings.",
    }
  }

  if (
    !Number.isInteger(assessmentComponentId) ||
    assessmentComponentId <= 0 ||
    typeof approved !== "boolean"
  ) {
    return {
      success: false,
      message: "Invalid approval information.",
    }
  }

  try {
    const component = await prisma.assessmentComponent.findFirst({
      where: {
        id: assessmentComponentId,
        schoolId: account.schoolId,
        isActive: true,
        templateComponent: {
          is: {
            code: "Obj",
          },
        },
      },
      select: {
        id: true,
        name: true,
        classId: true,
        subjectId: true,
      },
    })

    if (!component) {
      throw new Error("Active Objective assessment component not found.")
    }

    await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        await tx.assessmentComponent.update({
          where: {
            id: component.id,
          },
          data: {
            manualObjectiveApproved: approved,
          },
        })

        await tx.auditLog.create({
          data: {
            userId: account.userId,
            schoolId: account.schoolId,
            actorName: account.actorName,
            actorRole: account.role,
            action: "UPDATE",
            entity: "ASSESSMENT_COMPONENT",
            entityId: String(component.id),
            description: `${approved ? "Approved" : "Revoked"} manual Objective entry for ${component.name}.`,
            metadata: {
              assessmentComponentId: component.id,
              componentName: component.name,
              classId: component.classId,
              subjectId: component.subjectId,
              manualObjectiveApproved: approved,
            },
          },
        })
      },
      {
        maxWait: 10000,
        timeout: 20000,
      }
    )

    revalidatePath("/dashboard/results")
    revalidatePath("/dashboard/assessment-components")
    revalidatePath("/dashboard/results/score-entry")
    revalidatePath("/dashboard/audit-logs")

    return {
      success: true,
      message: approved
        ? "Manual Objective approval setting updated."
        : "Manual Objective approval setting revoked.",
    }
  } catch (error) {
    console.error("Manual Objective approval error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to update Objective approval.",
    }
  }
}

type SaveSubjectAssessmentScoresInput = {
  classId: number
  subjectId: number
  scores: {
    studentId: number
    assessmentComponentId: number
    score: number | null
    manualObjectiveFallback?: boolean
  }[]
}

/**
 * Saves a subject-wide score grid in one all-or-nothing transaction.
 * Every submitted cell is checked against the same rules as learner-first entry.
 */
export async function saveSubjectAssessmentScores(
  input: SaveSubjectAssessmentScoresInput
) {
  const session = await auth()
  const account = await getAccount(session)

  if (!account) {
    return { success: false, message: "Please sign in again to continue." }
  }

  if (account.role !== "SCHOOL_ADMIN" && account.role !== "TEACHER") {
    return {
      success: false,
      message: "You are not authorized to enter assessment scores.",
    }
  }

  if (
    !input ||
    !Number.isInteger(input.classId) ||
    input.classId <= 0 ||
    !Number.isInteger(input.subjectId) ||
    input.subjectId <= 0 ||
    !Array.isArray(input.scores) ||
    input.scores.length === 0 ||
    input.scores.length > 500
  ) {
    return { success: false, message: "Invalid subject score submission." }
  }

  const keys = input.scores.map(
    (item) => `${item?.studentId}:${item?.assessmentComponentId}`
  )

  if (
    new Set(keys).size !== keys.length ||
    input.scores.some(
      (item) =>
        !item ||
        !Number.isInteger(item.studentId) ||
        item.studentId <= 0 ||
        !Number.isInteger(item.assessmentComponentId) ||
        item.assessmentComponentId <= 0 ||
        (item.score !== null &&
          (typeof item.score !== "number" ||
            !Number.isFinite(item.score) ||
            item.score < 0))
    )
  ) {
    return {
      success: false,
      message: "One or more submitted score cells are invalid.",
    }
  }

  try {
    await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const [schoolClass, subject] = await Promise.all([
          tx.class.findFirst({
            where: { id: input.classId, schoolId: account.schoolId },
            select: { id: true, name: true },
          }),
          tx.subject.findFirst({
            where: { id: input.subjectId, schoolId: account.schoolId },
            select: { id: true, name: true },
          }),
        ])

        if (!schoolClass || !subject) {
          throw new Error(
            "The selected class or subject does not belong to your school."
          )
        }

        await validateTeacherAssignment(tx, {
          role: account.role,
          userId: account.userId,
          schoolId: account.schoolId,
          classId: input.classId,
          subjectId: input.subjectId,
          componentName: subject.name,
        })

        const learners = await tx.student.findMany({
          where: {
            schoolId: account.schoolId,
            classId: input.classId,
            isArchived: false,
            id: {
              in: [...new Set(input.scores.map((item) => item.studentId))],
            },
          },
          select: { id: true, firstName: true, lastName: true },
        })

        const learnerMap = new Map(
          learners.map((learner) => [learner.id, learner])
        )

        if (
          learnerMap.size !==
          new Set(input.scores.map((item) => item.studentId)).size
        ) {
          throw new Error(
            "A learner is inactive or does not belong to the selected class."
          )
        }

        const componentIds = [
          ...new Set(input.scores.map((item) => item.assessmentComponentId)),
        ]

        const components = await tx.assessmentComponent.findMany({
          where: {
            id: { in: componentIds },
            schoolId: account.schoolId,
            classId: input.classId,
            subjectId: input.subjectId,
            isActive: true,
            class: { schoolId: account.schoolId },
            subject: { schoolId: account.schoolId },
          },
          select: {
            id: true,
            name: true,
            maxScore: true,
            weightPercentage: true,
            classId: true,
            subjectId: true,
            sessionId: true,
            termId: true,
            templateComponent: { select: { code: true } },
          },
        })

        const componentMap = new Map(
          components.map((component) => [component.id, component])
        )

        if (componentMap.size !== componentIds.length) {
          throw new Error(
            "A component is inactive or is not configured for this class and subject."
          )
        }

        const first = components[0]

        if (!first) {
          throw new Error("No active assessment components were selected.")
        }

        for (const component of components) {
          if (
            component.sessionId !== first.sessionId ||
            component.termId !== first.termId
          ) {
            throw new Error(
              "All score cells must belong to the same academic period."
            )
          }
        }

        await validateCurrentAcademicPeriod(tx, {
          schoolId: account.schoolId,
          sessionId: first.sessionId,
          termId: first.termId,
        })

        await validateNoFinalizedTermResults(tx, {
          schoolId: account.schoolId,
          classId: input.classId,
          sessionId: first.sessionId,
          termId: first.termId,
        })

        // Validate every submitted cell before writing any score.
        for (const item of input.scores) {
          const component = componentMap.get(item.assessmentComponentId)
          const learner = learnerMap.get(item.studentId)

          if (!component || !learner) {
            throw new Error(
              "A submitted score cell is outside the selected subject."
            )
          }

          if (item.score !== null && item.score > Number(component.maxScore)) {
            throw new Error(
              `${learner.firstName} ${learner.lastName} — ${component.name}: maximum score is ${Number(component.maxScore)}.`
            )
          }

          await validateComponentConfiguration(tx, {
  schoolId: account.schoolId,
  studentId: item.studentId,
  component,
  manualObjectiveFallback: item.manualObjectiveFallback === true,
})
        }

        for (const item of input.scores) {
          const component = componentMap.get(item.assessmentComponentId)!
          const learner = learnerMap.get(item.studentId)!

          await saveScoreRecord(tx, {
            schoolId: account.schoolId,
            userId: account.userId,
            studentId: item.studentId,
            component,
            score: item.score,
          })

          await createScoreAuditLog(tx, {
            schoolId: account.schoolId,
            userId: account.userId,
            actorName: account.actorName,
            role: account.role,
            studentId: item.studentId,
            learnerName: `${learner.firstName} ${learner.lastName}`,
            component,
            score: item.score,
            batchSave: true,
          })
        }

        await tx.termResult.deleteMany({
          where: {
            schoolId: account.schoolId,
            classId: input.classId,
            sessionId: first.sessionId,
            termId: first.termId,
            status: "DRAFT",
          },
        })
      },
      {
        maxWait: 15000,
        timeout: 30000,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    revalidateScoreEntryPaths()

    return {
      success: true,
      message: `${input.scores.length} subject score cell(s) saved successfully.`,
    }
  } catch (error) {
    console.error("Save subject assessment scores error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to save subject scores.",
    }
  }
}
