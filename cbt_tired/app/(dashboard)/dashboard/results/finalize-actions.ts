
"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@/lib/generated/prisma/client"
import { revalidatePath } from "next/cache"

type FinalizeTermResultsInput = {
  classId: number
  sessionId: number
  termId: number
}

export async function finalizeTermResults(
  input: FinalizeTermResultsInput
) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return {
      success: false,
      message: "Only a school administrator can finalize term results.",
    }
  }

  const userId = Number(session.user.id)
  const schoolId = Number(session.user.schoolId)

  if (
    !Number.isInteger(userId) ||
    userId <= 0 ||
    !Number.isInteger(schoolId) ||
    schoolId <= 0 ||
    !Number.isInteger(input.classId) ||
    input.classId <= 0 ||
    !Number.isInteger(input.sessionId) ||
    input.sessionId <= 0 ||
    !Number.isInteger(input.termId) ||
    input.termId <= 0
  ) {
    return {
      success: false,
      message: "Select a valid class, academic session and term.",
    }
  }

  try {
    const summary = await prisma.$transaction(
      async (tx) => {
        const [schoolClass, academicSession, academicTerm] =
          await Promise.all([
            tx.class.findFirst({
              where: {
                id: input.classId,
                schoolId,
              },
              select: {
                id: true,
                name: true,
              },
            }),

            tx.academicSession.findFirst({
              where: {
                id: input.sessionId,
                schoolId,
              },
              select: {
                id: true,
                name: true,
              },
            }),

            tx.academicTerm.findFirst({
              where: {
                id: input.termId,
                schoolId,
                sessionId: input.sessionId,
              },
              select: {
                id: true,
                name: true,
              },
            }),
          ])

        if (!schoolClass || !academicSession || !academicTerm) {
          throw new Error(
            "The selected class, session or term does not belong to your school."
          )
        }

        const students = await tx.student.findMany({
          where: {
            schoolId,
            classId: input.classId,
            isArchived: false,
          },
          select: {
            id: true,
          },
        })

        if (students.length === 0) {
          throw new Error(
            "This class has no registered students."
          )
        }

        const studentIds = students.map((student) => student.id)

        // Load the actual active assessment configuration.
        const [configuredComponents, configurations] =
          await Promise.all([
            tx.assessmentComponent.findMany({
              where: {
                schoolId,
                classId: input.classId,
                sessionId: input.sessionId,
                termId: input.termId,
                isActive: true,
              },
              select: {
                id: true,
                subjectId: true,
                maxScore: true,
                weightPercentage: true,
                subject: {
                  select: { schoolId: true },
                },
              },
            }),
            tx.subjectAssessmentConfiguration.findMany({
              where: {
                schoolId,
                classId: input.classId,
                sessionId: input.sessionId,
                termId: input.termId,
              },
              select: {
                subjectId: true,
                objectiveExamMode: true,
              },
            }),
          ])

        if (configuredComponents.length === 0) {
          throw new Error(
            "No active assessment components exist for this class and academic period."
          )
        }

        const configuredBySubject = new Map<number, Set<number>>()

        for (const component of configuredComponents) {
          if (component.subject.schoolId !== schoolId) {
            throw new Error(
              "An assessment component references a subject outside this school."
            )
          }

          const maximum = Number(component.maxScore)
          const weight = Number(component.weightPercentage)

          if (
            !Number.isFinite(maximum) ||
            maximum <= 0 ||
            !Number.isFinite(weight) ||
            weight <= 0 ||
            weight > 100
          ) {
            throw new Error(
              "An active assessment component has invalid marks or weight. Correct the assessment configuration before finalization."
            )
          }

          const ids = configuredBySubject.get(component.subjectId) ?? new Set<number>()
          ids.add(component.id)
          configuredBySubject.set(component.subjectId, ids)
        }

        for (const [subjectId, componentIds] of configuredBySubject) {
          const configuration = configurations.find(
            (item) => item.subjectId === subjectId
          )

          if (!configuration) {
            throw new Error(
              `Subject ID ${subjectId} has no assessment configuration for this academic period.`
            )
          }

          const totalWeight = configuredComponents
            .filter((component) => component.subjectId === subjectId)
            .reduce(
              (total, component) => total + Number(component.weightPercentage),
              0
            )

          if (Math.abs(totalWeight - 100) > 0.01) {
            throw new Error(
              `Subject ID ${subjectId} has active component weights totalling ${totalWeight}%, not 100%.`
            )
          }

          if (componentIds.size === 0) {
            throw new Error(
              `Subject ID ${subjectId} has no active assessment components.`
            )
          }
        }

        if (configurations.length !== configuredBySubject.size) {
          throw new Error(
            "Assessment configurations and active subject components do not match. Recalculate the draft results before finalization."
          )
        }

        const results = await tx.termResult.findMany({
          where: {
            schoolId,
            classId: input.classId,
            sessionId: input.sessionId,
            termId: input.termId,
            studentId: {
              in: studentIds,
            },
          },
          select: {
            id: true,
            studentId: true,
            status: true,
            subjectResults: {
              select: {
                id: true,
                subjectId: true,
                componentResults: {
                  select: {
                    id: true,
                    assessmentComponentId: true,
                  },
                },
              },
            },
          },
        })

        if (results.length !== students.length) {
          const existingStudentIds = new Set(
            results.map((result) => result.studentId)
          )

          const missingCount = students.filter(
            (student) => !existingStudentIds.has(student.id)
          ).length

          throw new Error(
            `${missingCount} student(s) do not have calculated term results. Calculate results for the entire class first.`
          )
        }

        const nonDraftResult = results.find(
          (result) => result.status !== "DRAFT"
        )

        if (nonDraftResult) {
          throw new Error(
            "Some results are already finalized. Refresh the page and review the class results before proceeding."
          )
        }

        const incompleteResults = results.filter((result) => {
          if (result.subjectResults.length === 0) {
            return true
          }

          return result.subjectResults.some(
            (subject) => subject.componentResults.length === 0
          )
        })

        if (incompleteResults.length > 0) {
          throw new Error(
            `${incompleteResults.length} student result(s) have missing subject or component records. Recalculate the draft results before finalization.`
          )
        }

        // Every learner must have the same subject records.
        const expectedSubjectIds = new Set(
          results[0].subjectResults.map(
            (subject) => subject.subjectId
          )
        )

        const expectedSubjectCount = expectedSubjectIds.size

        const inconsistentResults = results.filter((result) => {
          const currentSubjectIds = new Set(
            result.subjectResults.map(
              (subject) => subject.subjectId
            )
          )

          return (
            currentSubjectIds.size !== expectedSubjectCount ||
            [...expectedSubjectIds].some(
              (subjectId) => !currentSubjectIds.has(subjectId)
            )
          )
        })

        if (inconsistentResults.length > 0) {
          throw new Error(
            "Students do not have consistent subject-result records. Review the draft results before finalization."
          )
        }

        // Ensure the calculated subjects match the configured subjects.
        if (
          expectedSubjectIds.size !== configuredBySubject.size ||
          [...expectedSubjectIds].some(
            (subjectId) => !configuredBySubject.has(subjectId)
          )
        ) {
          throw new Error(
            "The calculated subject records do not match the active assessment configuration. Recalculate the draft results before finalization."
          )
        }

        // Verify the exact six configured component IDs for every subject.
        for (const result of results) {
          for (const subject of result.subjectResults) {
            const expectedIds = configuredBySubject.get(subject.subjectId)

            if (!expectedIds) {
              throw new Error(
                "A subject result has no matching active assessment configuration."
              )
            }

            const actualIds = subject.componentResults
              .map((component) => component.assessmentComponentId)
              .filter((id): id is number => id !== null)

            const actualIdSet = new Set(actualIds)

            const hasExactComponents =
              actualIds.length === expectedIds.size &&
              actualIdSet.size === expectedIds.size &&
              [...expectedIds].every((id) => actualIdSet.has(id))

            if (!hasExactComponents) {
              throw new Error(
                `A subject result for learner ID ${result.studentId} does not contain the exact active assessment components configured for subject ID ${subject.subjectId}. Recalculate the draft results before finalization.`
              )
            }
          }
        }

        const resultIds = results.map((result) => result.id)
        const finalizedAt = new Date()

        const updateResult = await tx.termResult.updateMany({
          where: {
            id: {
              in: resultIds,
            },
            schoolId,
            classId: input.classId,
            sessionId: input.sessionId,
            termId: input.termId,
            status: "DRAFT",
          },
          data: {
            status: "FINALIZED",
            finalizedAt,
          },
        })

        if (updateResult.count !== students.length) {
          throw new Error(
            "The result records have changed. No complete finalization was performed. Refresh and try again."
          )
        }

        await tx.auditLog.create({
          data: {
            userId,
            schoolId,
            actorName:
              session.user.name ?? "School Administrator",
            actorRole: "SCHOOL_ADMIN",
            action: "UPDATE",
            entity: "TERM_RESULT",
            entityId:
              `${input.classId}-${input.sessionId}-${input.termId}`,
            description:
              `Finalized term results for ${schoolClass.name}, ` +
              `${academicSession.name}, ${academicTerm.name}.`,
            metadata: {
              classId: input.classId,
              sessionId: input.sessionId,
              termId: input.termId,
              studentCount: students.length,
              subjectCount: expectedSubjectCount,
              componentCount: configuredComponents.length,
              finalizedResultCount: updateResult.count,
              finalizedAt: finalizedAt.toISOString(),
            },
          },
        })

        return {
          studentCount: students.length,
          subjectCount: expectedSubjectCount,
        }
      },
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 30000,
        timeout: 120000,
      }
    )

    revalidatePath("/dashboard/results")
    revalidatePath("/dashboard/audit-logs")
    revalidatePath("/dashboard/results/term-reports")

    return {
      success: true,
      ...summary,
      message:
        `Term results finalized successfully for ${summary.studentCount} students.`,
    }
  } catch (error) {
    console.error("Finalize term results error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to finalize term results. Please try again.",
    }
  }
}
