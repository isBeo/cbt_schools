
"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { Prisma } from "@/lib/generated/prisma/client"

export async function createManualExam(formData: FormData) {
  const session = await auth()

  if (!session?.user?.id || !session.user.role) {
    return { success: false, message: "Please sign in to continue." }
  }

  const role = session.user.role

  if (role !== "SCHOOL_ADMIN" && role !== "TEACHER") {
    return {
      success: false,
      message: "You are not authorized to create manual exams.",
    }
  }

  const userId = Number(session.user.id)
  const schoolId = Number(session.user.schoolId)

  if (
    !Number.isInteger(userId) ||
    userId <= 0 ||
    !Number.isInteger(schoolId) ||
    schoolId <= 0
  ) {
    return {
      success: false,
      message: "Unable to verify your account. Please sign in again.",
    }
  }

  const title = String(formData.get("title") ?? "").trim()
  const classId = Number(formData.get("classId"))
  const subjectId = Number(formData.get("subjectId"))
  const totalMarks = Number(formData.get("totalMarks"))
  const assessmentComponentId = Number(
    formData.get("assessmentComponentId")
  )

  if (!title) {
    return { success: false, message: "Enter an examination title." }
  }

  if (
    !Number.isInteger(classId) ||
    classId <= 0 ||
    !Number.isInteger(subjectId) ||
    subjectId <= 0
  ) {
    return {
      success: false,
      message: "Select a valid class and subject.",
    }
  }

  if (!Number.isInteger(totalMarks) || totalMarks <= 0) {
    return {
      success: false,
      message: "Total marks must be a positive whole number.",
    }
  }

  if (
    !Number.isInteger(assessmentComponentId) ||
    assessmentComponentId <= 0
  ) {
    return {
      success: false,
      message: "Select a valid assessment component.",
    }
  }

  try {
    const classRecord = await prisma.class.findFirst({
      where: { id: classId, schoolId },
      select: { id: true, name: true },
    })

    if (!classRecord) {
      return {
        success: false,
        message: "The selected class does not belong to your school.",
      }
    }

    const subjectRecord = await prisma.subject.findFirst({
      where: { id: subjectId, schoolId },
      select: { id: true, name: true },
    })

    if (!subjectRecord) {
      return {
        success: false,
        message: "The selected subject does not belong to your school.",
      }
    }

    if (role === "TEACHER") {
      const assignment = await prisma.teacherAssignment.findFirst({
        where: { teacherId: userId, classId, subjectId },
      })

      if (!assignment) {
        return {
          success: false,
          message:
            "You are not assigned to teach this subject in this class.",
        }
      }
    }

    const activeSession = await prisma.academicSession.findFirst({
      where: { schoolId, isCurrent: true },
      select: { id: true, name: true },
    })

    if (!activeSession) {
      return {
        success: false,
        message:
          "Your school has no active academic session. Contact the school administrator.",
      }
    }

    const activeTerm = await prisma.academicTerm.findFirst({
      where: {
        schoolId,
        sessionId: activeSession.id,
        isCurrent: true,
      },
      select: { id: true, name: true },
    })

    if (!activeTerm) {
      return {
        success: false,
        message:
          "Your school has no active term for the current session. Contact the school administrator.",
      }
    }

    const assessmentComponent =
      await prisma.assessmentComponent.findFirst({
        where: {
          id: assessmentComponentId,
          schoolId,
          classId,
          subjectId,
          sessionId: activeSession.id,
          termId: activeTerm.id,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          maxScore: true,
          weightPercentage: true,
          templateComponent: {
            select: { code: true },
          },
        },
      })

    if (!assessmentComponent) {
      return {
        success: false,
        message:
          "The selected assessment component is invalid or does not belong to this class, subject and current term.",
      }
    }

    const isObjective =
      assessmentComponent.templateComponent?.code === "Obj"

    if (
      isObjective &&
      (Number(assessmentComponent.maxScore) !== 20 ||
        Number(assessmentComponent.weightPercentage) !== 20)
    ) {
      return {
        success: false,
        message:
          "The Objective component must be configured as 20 marks and 20%. Correct its assessment configuration before creating the fallback examination.",
      }
    }

    if (isObjective && totalMarks !== 20) {
      return {
        success: false,
        message:
          "The manual Objective fallback examination must be worth exactly 20 marks.",
      }
    }

    const manualExam = await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const [cbtUsage, manualUsage] = await Promise.all([
          tx.exam.aggregate({
            where: {
              assessmentComponentId: assessmentComponent.id,
            },
            _sum: { totalMarks: true },
          }),
          tx.manualExam.aggregate({
            where: {
              assessmentComponentId: assessmentComponent.id,
            },
            _sum: { totalMarks: true },
          }),
        ])

        if (isObjective) {
          const existingManualExam = await tx.manualExam.findFirst({
            where: {
              assessmentComponentId: assessmentComponent.id,
            },
            select: { id: true },
          })

          if (existingManualExam) {
            throw new Error(
              "A manual Objective fallback examination already exists for this component."
            )
          }
        } else {
          const usedMarks =
            Number(cbtUsage._sum.totalMarks ?? 0) +
            Number(manualUsage._sum.totalMarks ?? 0)

          const remainingMarks =
            Number(assessmentComponent.maxScore) - usedMarks

          if (totalMarks > remainingMarks) {
            throw new Error(
              `Only ${Math.max(0, remainingMarks)} marks remain in ${assessmentComponent.name}. You cannot create an assessment worth ${totalMarks} marks.`
            )
          }
        }

        const exam = await tx.manualExam.create({
          data: {
            title,
            totalMarks,
            schoolId,
            classId,
            subjectId,
            sessionId: activeSession.id,
            termId: activeTerm.id,
            assessmentComponentId: assessmentComponent.id,
            createdById: userId,
          },
        })

        await tx.auditLog.create({
          data: {
            userId,
            schoolId,
            actorName: session.user.name ?? "School User",
            actorRole: role,
            action: "CREATE",
            entity: "MANUAL_EXAM",
            entityId: String(exam.id),
            description: `Created manual examination "${title}" for ${classRecord.name} - ${subjectRecord.name}.`,
            metadata: {
              title,
              classId,
              className: classRecord.name,
              subjectId,
              subjectName: subjectRecord.name,
              totalMarks,
              assessmentComponentId: assessmentComponent.id,
              assessmentComponentName: assessmentComponent.name,
              sessionId: activeSession.id,
              sessionName: activeSession.name,
              termId: activeTerm.id,
              termName: activeTerm.name,
            },
          },
        })

        return exam
      },
      {
        maxWait: 15000,
        timeout: 60000,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    revalidatePath("/dashboard/results")
    revalidatePath("/dashboard/results/manual-score-entry")
    revalidatePath("/dashboard/audit-logs")

    return {
      success: true,
      message: "Manual examination created successfully.",
      examId: manualExam.id,
    }
  } catch (error) {
    console.error("Create manual exam error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to create the manual examination. Please try again.",
    }
  }
}

export async function getManualExamForScoreEntry(manualExamId: number) {
  const session = await auth()

  if (!session?.user?.id || !session.user.role) {
    return { success: false, message: "Please sign in to continue." }
  }

  const role = session.user.role

  if (role !== "SCHOOL_ADMIN" && role !== "TEACHER") {
    return {
      success: false,
      message: "You are not authorized to access this examination.",
    }
  }

  const userId = Number(session.user.id)
  const schoolId = Number(session.user.schoolId)

  if (
    !Number.isInteger(userId) ||
    userId <= 0 ||
    !Number.isInteger(schoolId) ||
    schoolId <= 0 ||
    !Number.isInteger(manualExamId) ||
    manualExamId <= 0
  ) {
    return {
      success: false,
      message: "Invalid examination or account information.",
    }
  }

  try {
    const exam = await prisma.manualExam.findFirst({
      where: { id: manualExamId, schoolId },
      select: {
        id: true,
        title: true,
        totalMarks: true,
        status: true,
        classId: true,
        subjectId: true,
        assessmentComponentId: true,
        assessmentComponent: {
          select: {
            templateComponent: {
              select: { code: true },
            },
            exams: {
              select: {
                attempts: {
                  select: {
                    studentId: true,
                    result: {
                      select: { score: true },
                    },
                  },
                },
              },
            },
          },
        },
        class: { select: { name: true } },
        subject: { select: { name: true } },
      },
    })

    if (!exam) {
      return {
        success: false,
        message:
          "Examination not found or you are not authorized to access it.",
      }
    }

    if (role === "TEACHER") {
      const assignment = await prisma.teacherAssignment.findFirst({
        where: {
          teacherId: userId,
          classId: exam.classId,
          subjectId: exam.subjectId,
        },
      })

      if (!assignment) {
        return {
          success: false,
          message: "You are no longer assigned to this class and subject.",
        }
      }
    }

    const isObjective =
      exam.assessmentComponent?.templateComponent?.code === "Obj"

    const cbtScoredStudentIds = new Set(
      exam.assessmentComponent?.exams.flatMap((cbtExam) =>
        cbtExam.attempts
          .filter((attempt) => attempt.result !== null)
          .map((attempt) => attempt.studentId)
      ) ?? []
    )

    const students = await prisma.student.findMany({
      where: {
        schoolId,
        classId: exam.classId,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        admissionNo: true,
        manualExamScores: {
          where: { manualExamId: exam.id },
          select: { score: true },
        },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    })

    return {
      success: true,
      exam: {
        id: exam.id,
        title: exam.title,
        totalMarks: exam.totalMarks,
        status: exam.status,
        className: exam.class.name,
        subjectName: exam.subject.name,
      },
      students: students.map((student) => ({
        id: student.id,
        firstName: student.firstName,
        lastName: student.lastName,
        admissionNo: student.admissionNo,
        score:
          student.manualExamScores.length > 0
            ? student.manualExamScores[0].score.toNumber()
            : null,
        hasCbtScore:
          isObjective && cbtScoredStudentIds.has(student.id),
      })),
    }
  } catch (error) {
    console.error("Load manual exam students error:", error)

    return {
      success: false,
      message: "Unable to load students for this examination.",
    }
  }
}

export async function saveManualExamScores(
  manualExamId: number,
  scores: { studentId: number; score: number | null }[]
) {
  const session = await auth()

  if (!session?.user?.id || !session.user.role) {
    return { success: false, message: "Please sign in to continue." }
  }

  const role = session.user.role

  if (role !== "SCHOOL_ADMIN" && role !== "TEACHER") {
    return {
      success: false,
      message: "You are not authorized to enter scores.",
    }
  }

  const userId = Number(session.user.id)
  const schoolId = Number(session.user.schoolId)

  if (
    !Number.isInteger(userId) ||
    userId <= 0 ||
    !Number.isInteger(schoolId) ||
    schoolId <= 0 ||
    !Number.isInteger(manualExamId) ||
    manualExamId <= 0 ||
    !Array.isArray(scores) ||
    scores.length > 500
  ) {
    return {
      success: false,
      message: "Invalid examination or score information.",
    }
  }

  const studentIds = scores.map((entry) => entry.studentId)
  const uniqueStudentIds = new Set(studentIds)

  if (
    uniqueStudentIds.size !== scores.length ||
    scores.some(
      (entry) =>
        !Number.isInteger(entry.studentId) ||
        entry.studentId <= 0 ||
        (entry.score !== null &&
          (!Number.isInteger(entry.score) || entry.score < 0))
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
        const exam = await tx.manualExam.findFirst({
          where: { id: manualExamId, schoolId },
          select: {
            id: true,
            title: true,
            totalMarks: true,
            status: true,
            classId: true,
            subjectId: true,
            assessmentComponentId: true,
            assessmentComponent: {
              select: {
                templateComponent: {
                  select: { code: true },
                },
              },
            },
          },
        })

        if (!exam) {
          throw new Error("Examination not found or access denied.")
        }

        if (exam.status !== "DRAFT") {
          throw new Error(
            "This examination is finalized and cannot be edited."
          )
        }

        if (
          scores.some(
            (entry) => entry.score !== null && entry.score > exam.totalMarks
          )
        ) {
          throw new Error(
            `Scores cannot exceed the examination's total marks (${exam.totalMarks}).`
          )
        }

        if (role === "TEACHER") {
          const assignment = await tx.teacherAssignment.findFirst({
            where: {
              teacherId: userId,
              classId: exam.classId,
              subjectId: exam.subjectId,
            },
          })

          if (!assignment) {
            throw new Error(
              "You are not assigned to teach this class and subject."
            )
          }
        }

        const validStudents = await tx.student.findMany({
          where: {
            id: { in: studentIds },
            schoolId,
            classId: exam.classId,
          },
          select: { id: true },
        })

        if (validStudents.length !== studentIds.length) {
          throw new Error(
            "Some students do not belong to this examination's class."
          )
        }

        const isObjective =
          exam.assessmentComponent?.templateComponent?.code === "Obj"

        if (isObjective && studentIds.length > 0) {
          const cbtAttempts = await tx.examAttempt.findMany({
            where: {
              exam: {
                assessmentComponentId: exam.assessmentComponentId,
              },
              studentId: { in: studentIds },
              result: { isNot: null },
            },
            select: { studentId: true },
          })

          const cbtScoredStudentIds = new Set(
            cbtAttempts.map((attempt) => attempt.studentId)
          )

          if (
            scores.some(
              (entry) =>
                entry.score !== null &&
                cbtScoredStudentIds.has(entry.studentId)
            )
          ) {
            throw new Error(
              "A learner who already has a CBT Objective result cannot receive a manual Objective score."
            )
          }
        }

        for (const entry of scores) {
          if (entry.score === null) {
            await tx.manualExamScore.deleteMany({
              where: {
                manualExamId,
                studentId: entry.studentId,
              },
            })
            continue
          }

          await tx.manualExamScore.upsert({
            where: {
              manualExamId_studentId: {
                manualExamId,
                studentId: entry.studentId,
              },
            },
            create: {
              manualExamId,
              studentId: entry.studentId,
              score: entry.score,
              enteredById: userId,
            },
            update: {
              score: entry.score,
              enteredById: userId,
            },
          })
        }

        await tx.auditLog.create({
          data: {
            userId,
            schoolId,
            actorName: session.user.name ?? "School User",
            actorRole: role,
            action: "UPDATE",
            entity: "MANUAL_EXAM_SCORE",
            entityId: String(manualExamId),
            description: `Saved scores for manual examination "${exam.title}".`,
            metadata: {
              manualExamId,
              submittedStudents: scores.length,
              enteredScores: scores.filter(
                (entry) => entry.score !== null
              ).length,
              clearedScores: scores.filter(
                (entry) => entry.score === null
              ).length,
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
    revalidatePath("/dashboard/results/manual-score-entry")
    revalidatePath(`/dashboard/results/manual-score-entry/${manualExamId}`)
    revalidatePath("/dashboard/audit-logs")

    return {
      success: true,
      message: "Student scores saved successfully.",
    }
  } catch (error) {
    console.error("Save manual exam scores error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to save student scores. Please try again.",
    }
  }
}

export async function finalizeManualExam(manualExamId: number) {
  const session = await auth()

  if (!session?.user?.id || !session.user.role) {
    return { success: false, message: "Please sign in to continue." }
  }

  const role = session.user.role

  if (role !== "SCHOOL_ADMIN" && role !== "TEACHER") {
    return {
      success: false,
      message: "You are not authorized to finalize examinations.",
    }
  }

  const userId = Number(session.user.id)
  const schoolId = Number(session.user.schoolId)

  if (
    !Number.isInteger(userId) ||
    userId <= 0 ||
    !Number.isInteger(schoolId) ||
    schoolId <= 0 ||
    !Number.isInteger(manualExamId) ||
    manualExamId <= 0
  ) {
    return {
      success: false,
      message: "Invalid examination information.",
    }
  }

  try {
    await prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const exam = await tx.manualExam.findFirst({
          where: { id: manualExamId, schoolId },
          select: {
            id: true,
            title: true,
            status: true,
            classId: true,
            subjectId: true,
            assessmentComponentId: true,
            assessmentComponent: {
              select: {
                templateComponent: {
                  select: { code: true },
                },
              },
            },
          },
        })

        if (!exam) {
          throw new Error("Examination not found or access denied.")
        }

        if (exam.status !== "DRAFT") {
          throw new Error(
            "This examination has already been finalized."
          )
        }

        if (role === "TEACHER") {
          const assignment = await tx.teacherAssignment.findFirst({
            where: {
              teacherId: userId,
              classId: exam.classId,
              subjectId: exam.subjectId,
            },
          })

          if (!assignment) {
            throw new Error(
              "You are not assigned to this class and subject."
            )
          }
        }

        const students = await tx.student.findMany({
          where: {
            schoolId,
            classId: exam.classId,
          },
          select: { id: true },
        })

        if (students.length === 0) {
          throw new Error(
            "This class has no registered students. The examination cannot be finalized."
          )
        }

        const savedScores = await tx.manualExamScore.findMany({
          where: { manualExamId: exam.id },
          select: { studentId: true },
        })

        const scoredStudentIds = new Set(
          savedScores.map((score) => score.studentId)
        )

        const isObjective =
          exam.assessmentComponent?.templateComponent?.code === "Obj"

        let cbtScoredStudentIds = new Set<number>()

        if (isObjective) {
          const cbtAttempts = await tx.examAttempt.findMany({
            where: {
              exam: {
                assessmentComponentId: exam.assessmentComponentId,
              },
              result: { isNot: null },
            },
            select: { studentId: true },
          })

          cbtScoredStudentIds = new Set(
            cbtAttempts.map((attempt) => attempt.studentId)
          )
        }

        const missingScores = students.filter(
          (student) =>
            !scoredStudentIds.has(student.id) &&
            !cbtScoredStudentIds.has(student.id)
        )

        if (missingScores.length > 0) {
          throw new Error(
            `${missingScores.length} student(s) still have no saved manual or CBT Objective score. Save the required manual scores before finalizing.`
          )
        }

        const updateResult = await tx.manualExam.updateMany({
          where: {
            id: exam.id,
            schoolId,
            status: "DRAFT",
          },
          data: { status: "FINALIZED" },
        })

        if (updateResult.count !== 1) {
          throw new Error(
            "The examination status has changed. Refresh the page and try again."
          )
        }

        await tx.auditLog.create({
          data: {
            userId,
            schoolId,
            actorName: session.user.name ?? "School User",
            actorRole: role,
            action: "UPDATE",
            entity: "MANUAL_EXAM",
            entityId: String(manualExamId),
            description: `Finalized manual examination "${exam.title}".`,
            metadata: {
              manualExamId,
              totalStudents: students.length,
              submittedScores: savedScores.length,
              studentsUsingCbt:
                cbtScoredStudentIds.size,
            },
          },
        })
      },
      {
        maxWait: 10000,
        timeout: 20000,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    revalidatePath("/dashboard/results")
    revalidatePath("/dashboard/results/manual-score-entry")
    revalidatePath(`/dashboard/results/manual-score-entry/${manualExamId}`)
    revalidatePath("/dashboard/audit-logs")

    return {
      success: true,
      message: "Manual examination finalized successfully.",
    }
  } catch (error) {
    console.error("Finalize manual examination error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to finalize this examination. Please try again.",
    }
  }
}
