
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

        // Compare actual subject IDs across all student results.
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
        maxWait: 10000,
        timeout: 20000,
        isolationLevel:
          Prisma.TransactionIsolationLevel.Serializable,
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
