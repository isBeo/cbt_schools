"use server"

import { Prisma } from "@/lib/generated/prisma/client"
import { QUESTION_BANKS } from "@/lib/question_banks"
import { auth } from "@/auth"
import { loadQuestions } from "@/lib/question-loader"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"

// VERIFY THAT THE CURRENT USER CAN MANAGE AN EXAM
async function getAuthorizedExam(examId: number) {
  const session = await auth()

  if (!session?.user) {
    throw new Error("You must be logged in.")
  }

  if (!Number.isInteger(examId) || examId <= 0) {
    throw new Error("Invalid exam ID.")
  }

  const { id, role, schoolId } = session.user

  if (role !== "SUPER_ADMIN" && role !== "SCHOOL_ADMIN" && role !== "TEACHER") {
    throw new Error("You are not authorized to manage exams.")
  }

  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      class: {
        select: { schoolId: true },
      },
    },
  })

  if (!exam) {
    throw new Error("Exam not found.")
  }

  if (role === "SUPER_ADMIN") return exam

  if (role === "SCHOOL_ADMIN") {
    if (!schoolId || exam.class.schoolId !== schoolId) {
      throw new Error("You cannot manage this school's exam.")
    }

    return exam
  }

  const teacherId = Number(id)

  if (!Number.isInteger(teacherId)) {
    throw new Error("Invalid teacher account.")
  }

  const assignment = await prisma.teacherAssignment.findUnique({
    where: {
      teacherId_classId_subjectId: {
        teacherId,
        classId: exam.classId,
        subjectId: exam.subjectId,
      },
    },
  })

  if (!assignment) {
    throw new Error("You are not assigned to this class and subject.")
  }

  return exam
}

// IMPORT EXAM QUESTIONS
export async function importExamQuestions(examId: number) {
  const exam = await getAuthorizedExam(examId)

  if (!exam.questionSource) {
    throw new Error("No question source selected.")
  }

  if (exam.status !== "PUBLISHED") {
    throw new Error("Questions can only be imported into a published exam.")
  }

  const validQuestionSource = QUESTION_BANKS.some(
    (bank) => bank.value === exam.questionSource
  )

  if (!validQuestionSource) {
    throw new Error("This exam has an invalid question source.")
  }

  const questions = await loadQuestions(exam.questionSource)

  if (!questions.length) {
    throw new Error("No questions found in source.")
  }

  const existing = await prisma.question.count({
    where: { examId: exam.id },
  })

  if (existing > 0) {
    revalidatePath("/dashboard/exams")
    revalidatePath(`/dashboard/exams/${exam.id}/questions`)
    return
  }

  await prisma.$transaction(
    async (tx) => {
      for (const [index, q] of questions.entries()) {
        await tx.question.create({
          data: {
            examId: exam.id,
            questionText: q.questionText,
            questionType: "OBJECTIVE",
            marks: q.marks,
            questionOrder: index + 1,
            options: {
              create: q.options.map((option, optionIndex) => ({
                optionText: option.text,
                optionOrder: optionIndex + 1,
                isCorrect: option.correct,
              })),
            },
          },
        })
      }
    },
    {
      maxWait: 15000,
      timeout: 60000,
    }
  )

  revalidatePath("/dashboard/exams")
  revalidatePath(`/dashboard/exams/${exam.id}/questions`)
}

// START OR RESUME A STUDENT EXAM
export async function startExam(examId: number) {
  const session = await auth()

  if (!session?.user || session.user.role !== "STUDENT") {
    throw new Error("You are not authorized to start this exam.")
  }

  const userId = Number(session.user.id)

  if (!Number.isInteger(userId) || !Number.isInteger(examId) || examId <= 0) {
    throw new Error("Invalid exam details.")
  }

  const student = await prisma.student.findUnique({
    where: { userId },
  })

  if (!student) {
    throw new Error("Student record not found.")
  }

  const now = new Date()

  const exam = await prisma.exam.findFirst({
    where: {
      id: examId,
      classId: student.classId,
      status: "ACTIVE",
      AND: [
        { OR: [{ startTime: null }, { startTime: { lte: now } }] },
        { OR: [{ endTime: null }, { endTime: { gte: now } }] },
      ],
    },
  })

  if (!exam) {
    throw new Error("This exam is unavailable to you.")
  }

  if (exam.durationMinutes <= 0) {
    throw new Error("This exam has an invalid duration.")
  }

  if (exam.assessmentComponentId) {
    const component = await prisma.assessmentComponent.findFirst({
      where: {
        id: exam.assessmentComponentId,
        schoolId: student.schoolId,
        classId: student.classId,
        subjectId: exam.subjectId,
        isActive: true,
      },
      include: {
        templateComponent: { select: { code: true } },
      },
    })

    if (!component) {
      throw new Error(
        "This examination is no longer linked to an active assessment component."
      )
    }

    if (component.templateComponent?.code === "Obj") {
      const configuration =
        await prisma.subjectAssessmentConfiguration.findUnique({
          where: {
            schoolId_classId_subjectId_sessionId_termId: {
              schoolId: student.schoolId,
              classId: student.classId,
              subjectId: exam.subjectId,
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

      const cbtAllowed =
        configuration?.objectiveExamMode === "CBT" ||
        (configuration?.objectiveExamMode === "CUSTOM" &&
          configuration?.usesCbtObjective === true)

      if (!cbtAllowed) {
        throw new Error(
          "This Objective examination is not enabled for CBT in the current assessment configuration."
        )
      }

      if (exam.totalMarks !== Number(component.maxScore)) {
        throw new Error(
          "This CBT examination's total marks no longer match its Objective component. Contact the school administrator."
        )
      }

      if (configuration?.objectiveExamMode === "CBT") {
        const expectedAllocation = configuration.hasTheory ? 20 : 60
        if (
          Number(component.maxScore) !== expectedAllocation ||
          Number(component.weightPercentage) !== expectedAllocation
        ) {
          throw new Error(
            "The Objective component allocation does not match the configured Theory setting. Contact the school administrator."
          )
        }
      }

      const otherActiveObjectiveExams = await prisma.exam.count({
        where: {
          assessmentComponentId: component.id,
          status: "ACTIVE",
          id: { not: exam.id },
        },
      })

      if (otherActiveObjectiveExams > 0) {
        throw new Error(
          "More than one CBT examination is active for this Objective component. Ask the school administrator to close the duplicate examination before starting."
        )
      }
    }
  }

  const completedAttempt = await prisma.examAttempt.findFirst({
    where: {
      studentId: student.id,
      examId: exam.id,
      status: { in: ["SUBMITTED", "GRADED"] },
    },
    select: { id: true },
  })

  if (completedAttempt) {
    throw new Error("You have already submitted this exam.")
  }

  const latestAttempt = await prisma.examAttempt.findFirst({
    where: { studentId: student.id, examId: exam.id },
    orderBy: { attemptNumber: "desc" },
  })

  if (
    latestAttempt &&
    latestAttempt.status !== "IN_PROGRESS" &&
    latestAttempt.status !== "ABANDONED"
  ) {
    throw new Error("This exam attempt cannot be resumed.")
  }

  let attempt = latestAttempt

  if (!attempt || attempt.status === "ABANDONED") {
    try {
      attempt = await prisma.examAttempt.create({
        data: {
          studentId: student.id,
          examId: exam.id,
          attemptNumber: (latestAttempt?.attemptNumber ?? 0) + 1,
          startedAt: now,
          status: "IN_PROGRESS",
        },
      })
    } catch (error) {
      const errorCode =
        typeof error === "object" && error !== null && "code" in error
          ? error.code
          : undefined

      if (errorCode !== "P2002") throw error

      const concurrentAttempt = await prisma.examAttempt.findFirst({
        where: { studentId: student.id, examId: exam.id },
        orderBy: { attemptNumber: "desc" },
      })

      if (!concurrentAttempt || concurrentAttempt.status !== "IN_PROGRESS") {
        throw new Error(
          "Another exam attempt was created. Please reload and try again."
        )
      }

      attempt = concurrentAttempt
    }
  }

  const durationDeadline = new Date(
    attempt.startedAt.getTime() + exam.durationMinutes * 60 * 1000
  )

  const expiresAt =
    exam.endTime && exam.endTime < durationDeadline
      ? exam.endTime
      : durationDeadline

  return {
    attemptId: attempt.id,
    startedAt: attempt.startedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  }
}

// SCHOOL ADMIN: ABANDON AN EMPTY IN-PROGRESS ATTEMPT TO AUTHORIZE A RETAKE
export async function abandonExamAttempt(attemptId: number, reason: string) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    throw new Error("Only a school administrator can abandon an exam attempt.")
  }

  if (!Number.isInteger(attemptId) || attemptId <= 0) {
    throw new Error("Invalid exam attempt.")
  }

  const normalizedReason =
    typeof reason === "string" ? reason.trim().slice(0, 500) : ""
  if (normalizedReason.length < 5) {
    throw new Error(
      "Enter a reason of at least 5 characters for this status change."
    )
  }

  const schoolId = Number(session.user.schoolId)
  const userId = Number(session.user.id)

  await prisma.$transaction(
    async (tx) => {
      const attempt = await tx.examAttempt.findFirst({
        where: {
          id: attemptId,
          exam: { class: { schoolId } },
        },
        include: {
          exam: {
            select: { id: true, title: true, classId: true, status: true },
          },
          student: { select: { id: true, firstName: true, lastName: true } },
          answers: { select: { id: true }, take: 1 },
          result: { select: { id: true } },
        },
      })

      if (!attempt) {
        throw new Error("Exam attempt not found in your school.")
      }

      if (attempt.status !== "IN_PROGRESS") {
        throw new Error("Only an in-progress attempt can be abandoned.")
      }

      if (attempt.exam.status !== "CLOSED") {
        throw new Error("Close the examination before abandoning an attempt.")
      }

      if (attempt.answers.length > 0 || attempt.result) {
        throw new Error(
          "This attempt contains saved work or a result and cannot be abandoned using this action."
        )
      }

      const updated = await tx.examAttempt.updateMany({
        where: {
          id: attempt.id,
          status: "IN_PROGRESS",
        },
        data: { status: "ABANDONED" },
      })

      if (updated.count !== 1) {
        throw new Error(
          "The attempt changed while being processed. Refresh and try again."
        )
      }

      await tx.auditLog.create({
        data: {
          userId,
          schoolId,
          actorName: session.user.name || "School Administrator",
          actorRole: "SCHOOL_ADMIN",
          action: "UPDATE",
          entity: "EXAM_ATTEMPT",
          entityId: String(attempt.id),
          description:
            "Abandoned empty CBT attempt #" +
            attempt.id +
            " for " +
            attempt.student.firstName +
            " " +
            attempt.student.lastName +
            ' in "' +
            attempt.exam.title +
            '". Reason: ' +
            normalizedReason,
          metadata: {
            attemptId: attempt.id,
            studentId: attempt.student.id,
            examId: attempt.exam.id,
            previousStatus: "IN_PROGRESS",
            newStatus: "ABANDONED",
            reason: normalizedReason,
          },
        },
      })
    },
    { maxWait: 15000, timeout: 30000 }
  )

  revalidatePath("/student/exams")
  revalidatePath("/dashboard/exams")
  revalidatePath("/dashboard/exams/attempts")
  return { success: true }
}

export async function confirmExamReplacement(
  oldExamId: number,
  replacementExamId: number
) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    throw new Error(
      "Only a school administrator can confirm an exam replacement."
    )
  }

  if (
    !Number.isInteger(oldExamId) ||
    oldExamId <= 0 ||
    !Number.isInteger(replacementExamId) ||
    replacementExamId <= 0 ||
    oldExamId === replacementExamId
  ) {
    throw new Error("Select two different valid examinations.")
  }

  const schoolId = Number(session.user.schoolId)
  const userId = Number(session.user.id)

  await prisma.$transaction(
    async (tx) => {
      const oldExam = await tx.exam.findFirst({
        where: { id: oldExamId, class: { schoolId } },
        select: {
          id: true,
          title: true,
          status: true,
          classId: true,
          subjectId: true,
          term: true,
          session: true,
          assessmentComponentId: true,
          replacedByExamId: true,
        },
      })

      const replacement = await tx.exam.findFirst({
        where: { id: replacementExamId, class: { schoolId } },
        select: {
          id: true,
          title: true,
          status: true,
          classId: true,
          totalMarks: true,
          subjectId: true,
          term: true,
          session: true,
          assessmentComponentId: true,
          replacedByExamId: true,
          assessmentComponent: {
            select: {
              id: true,
              schoolId: true,
              classId: true,
              subjectId: true,
              sessionId: true,
              termId: true,
              maxScore: true,
              weightPercentage: true,
              isActive: true,
              session: { select: { name: true } },
              term: { select: { name: true } },
              templateComponent: { select: { code: true } },
            },
          },
          attempts: {
            where: {
              status: { in: ["SUBMITTED", "GRADED"] },
              result: { isNot: null },
            },
            select: { id: true },
            take: 1,
          },
        },
      })

      if (!oldExam || !replacement) {
        throw new Error("Both examinations must belong to your school.")
      }

      if (oldExam.status !== "CLOSED" || replacement.status !== "CLOSED") {
        throw new Error(
          "Both the old and replacement examinations must be closed."
        )
      }

      if (oldExam.assessmentComponentId !== null) {
        throw new Error(
          "This examination is already linked to an assessment component. Its component-linked exams are handled automatically by Results Compilation."
        )
      }

      if (oldExam.replacedByExamId) {
        throw new Error(
          "A replacement has already been confirmed for this examination."
        )
      }

      if (replacement.replacedByExamId !== null) {
        throw new Error(
          "This examination is already marked as an old exam and cannot be used as a replacement."
        )
      }

      if (
        oldExam.classId !== replacement.classId ||
        oldExam.subjectId !== replacement.subjectId ||
        oldExam.term !== replacement.term ||
        oldExam.session !== replacement.session
      ) {
        throw new Error(
          "The examinations must have the same class, subject, academic session and term."
        )
      }

      const component = replacement.assessmentComponent
      if (
        !component ||
        replacement.assessmentComponentId === null ||
        !component.isActive ||
        component.schoolId !== schoolId ||
        component.classId !== replacement.classId ||
        component.subjectId !== replacement.subjectId ||
        component.session.name !== replacement.session ||
        component.term.name !== replacement.term ||
        component.templateComponent?.code !== "Obj" ||
        Number(component.maxScore) !== replacement.totalMarks
      ) {
        throw new Error(
          "The replacement must be linked to an active Objective assessment component in your school."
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

      if (
        !configuration ||
        !(
          configuration.objectiveExamMode === "CBT" ||
          (configuration.objectiveExamMode === "CUSTOM" &&
            configuration.usesCbtObjective)
        )
      ) {
        throw new Error(
          "The replacement's Objective configuration must allow CBT."
        )
      }

      if (
        configuration.objectiveExamMode === "CBT" &&
        (Number(component.maxScore) !== (configuration.hasTheory ? 20 : 60) ||
          Number(component.weightPercentage) !==
            (configuration.hasTheory ? 20 : 60))
      ) {
        throw new Error(
          "The replacement Objective component allocation does not match the configured Theory setting."
        )
      }

      if (replacement.attempts.length === 0) {
        throw new Error(
          "The replacement examination must have at least one submitted or graded result."
        )
      }

      const alreadyUsed = await tx.exam.findFirst({
        where: { replacedByExamId: replacement.id },
        select: { id: true },
      })

      if (alreadyUsed) {
        throw new Error(
          "This replacement examination is already assigned to another old examination."
        )
      }

      const updated = await tx.exam.updateMany({
        where: {
          id: oldExam.id,
          class: { schoolId },
          replacedByExamId: null,
          assessmentComponentId: null,
          status: "CLOSED",
        },
        data: { replacedByExamId: replacement.id },
      })

      if (updated.count !== 1) {
        throw new Error(
          "The old examination changed while being processed. Refresh and try again."
        )
      }

      await tx.auditLog.create({
        data: {
          userId,
          schoolId,
          actorName: session.user.name || "School Administrator",
          actorRole: "SCHOOL_ADMIN",
          action: "UPDATE",
          entity: "EXAM_REPLACEMENT",
          entityId: String(oldExam.id),
          description:
            'Confirmed "' +
            replacement.title +
            '" (exam #' +
            replacement.id +
            ') as the replacement for "' +
            oldExam.title +
            '" (exam #' +
            oldExam.id +
            ").",
          metadata: {
            oldExamId: oldExam.id,
            oldExamTitle: oldExam.title,
            replacementExamId: replacement.id,
            replacementExamTitle: replacement.title,
            assessmentComponentId: component.id,
          },
        },
      })
    },
    { maxWait: 15000, timeout: 30000 }
  )

  revalidatePath("/dashboard/exams")
  revalidatePath("/dashboard/exams/attempts")
  revalidatePath("/dashboard/results")
  return { success: true }
}

// CHECK WHETHER THE STUDENT HAS ANY UNATTEMPTED EXAMS
export async function hasAvailableExams() {
  const session = await auth()

  if (!session?.user || session.user.role !== "STUDENT") {
    return false
  }

  const userId = Number(session.user.id)

  if (!Number.isInteger(userId)) return false

  const student = await prisma.student.findUnique({
    where: { userId },
  })

  if (!student) return false

  const now = new Date()

  const count = await prisma.exam.count({
    where: {
      classId: student.classId,
      status: "ACTIVE",
      AND: [
        {
          OR: [{ startTime: null }, { startTime: { lte: now } }],
        },
        {
          OR: [{ endTime: null }, { endTime: { gte: now } }],
        },
      ],
      attempts: {
        none: {
          studentId: student.id,
          status: { in: ["SUBMITTED", "GRADED"] },
        },
      },
    },
  })

  return count > 0
}

type SubmitExamInput = {
  examId: number
  attemptId: number
  answers: Record<number, number>
}

// SUBMIT STUDENT EXAM
export async function submitExam(data: SubmitExamInput) {
  const session = await auth()

  if (!session?.user || session.user.role !== "STUDENT") {
    throw new Error("You are not authorized to submit this exam.")
  }

  const userId = Number(session.user.id)

  if (
    !Number.isInteger(userId) ||
    !Number.isInteger(data.examId) ||
    data.examId <= 0 ||
    !Number.isInteger(data.attemptId) ||
    data.attemptId <= 0
  ) {
    throw new Error("Invalid exam submission.")
  }

  if (
    !data.answers ||
    typeof data.answers !== "object" ||
    Array.isArray(data.answers)
  ) {
    throw new Error("Invalid exam answers.")
  }

  const GRACE_PERIOD_MS = 15 * 1000

  const studentRecord = await prisma.student.findUnique({
    where: { userId },
    select: { id: true },
  })

  if (!studentRecord) {
    throw new Error("Student record not found.")
  }

  const studentId = studentRecord.id

  async function getExistingResult() {
    const attempt = await prisma.examAttempt.findFirst({
      where: {
        id: data.attemptId,
        studentId,
        examId: data.examId,
      },
      include: { result: true },
    })

    if (
      !attempt ||
      attempt.id !== data.attemptId ||
      (attempt.status !== "SUBMITTED" && attempt.status !== "GRADED") ||
      !attempt.result
    ) {
      return null
    }

    return {
      success: true,
      attemptId: attempt.id,
    }
  }

  try {
    return await prisma.$transaction(
      async (tx) => {
        const now = new Date()

        const student = await tx.student.findUnique({
          where: { id: studentId },
        })

        if (!student) {
          throw new Error("Student record not found.")
        }

        const exam = await tx.exam.findFirst({
          where: {
            id: data.examId,
            classId: student.classId,
            status: "ACTIVE",
          },
          include: {
            questions: {
              include: {
                options: true,
              },
              orderBy: {
                questionOrder: "asc",
              },
            },
          },
        })

        if (!exam) {
          throw new Error("This exam is unavailable to you.")
        }

        if (exam.questions.length === 0) {
          throw new Error("This exam has no questions.")
        }

        const attempt = await tx.examAttempt.findFirst({
          where: {
            id: data.attemptId,
            studentId: student.id,
            examId: exam.id,
          },
        })

        if (!attempt || attempt.id !== data.attemptId) {
          throw new Error("This exam attempt is invalid.")
        }

        if (attempt.status !== "IN_PROGRESS") {
          const existingResult = await tx.result.findUnique({
            where: { attemptId: attempt.id },
          })

          if (!existingResult) {
            throw new Error(
              "This attempt was submitted, but its result is unavailable. Contact your school administrator."
            )
          }

          return {
            success: true,
            attemptId: attempt.id,
          }
        }

        const durationDeadline = new Date(
          attempt.startedAt.getTime() + exam.durationMinutes * 60 * 1000
        )

        const expiresAt =
          exam.endTime && exam.endTime < durationDeadline
            ? exam.endTime
            : durationDeadline

        if (now.getTime() > expiresAt.getTime() + GRACE_PERIOD_MS) {
          throw new Error("Your exam submission deadline has passed.")
        }

        const questionMap = new Map(
          exam.questions.map((question) => [question.id, question])
        )

        for (const [questionId, optionId] of Object.entries(data.answers)) {
          const parsedQuestionId = Number(questionId)
          const parsedOptionId = Number(optionId)

          const question = questionMap.get(parsedQuestionId)

          if (
            !question ||
            !Number.isInteger(parsedOptionId) ||
            !question.options.some((option) => option.id === parsedOptionId)
          ) {
            throw new Error("Invalid answer submitted.")
          }
        }

        const updatedAttempt = await tx.examAttempt.updateMany({
          where: {
            id: attempt.id,
            studentId: student.id,
            examId: exam.id,
            status: "IN_PROGRESS",
          },
          data: {
            submittedAt: now,
            status: "SUBMITTED",
          },
        })

        if (updatedAttempt.count !== 1) {
          throw new Error("SUBMISSION_ALREADY_PROCESSED")
        }

        let score = 0
        let totalMarks = 0

        const answersToCreate = exam.questions.map((question) => {
          totalMarks += question.marks

          const selectedOptionId =
            data.answers[question.id] !== undefined
              ? Number(data.answers[question.id])
              : null

          const correctOption = question.options.find(
            (option) => option.isCorrect
          )

          const isCorrect = correctOption?.id === selectedOptionId
          const marksAwarded = isCorrect ? question.marks : 0

          score += marksAwarded

          return {
            attemptId: attempt.id,
            questionId: question.id,
            selectedOptionId,
            answeredAt: now,
            isCorrect,
            marksAwarded,
          }
        })

        await tx.studentAnswer.createMany({
          data: answersToCreate.map((answer) => ({
            attemptId: answer.attemptId,
            questionId: answer.questionId,
            selectedOptionId: answer.selectedOptionId,
            answeredAt: answer.answeredAt,
          })),
        })

        const percentage =
          totalMarks === 0 ? 0 : Number(((score / totalMarks) * 100).toFixed(2))

        const gradingScale = await tx.gradingScale.findFirst({
          where: {
            schoolId: student.schoolId,
            minPercentage: { lte: percentage },
            maxPercentage: { gte: percentage },
          },
          orderBy: {
            sortOrder: "asc",
          },
        })

        if (!gradingScale) {
          throw new Error(
            `No grading scale matches ${percentage}%. Ask your school administrator to check the grading configuration.`
          )
        }

        const result = await tx.result.create({
          data: {
            attemptId: attempt.id,
            score,
            percentage,
            grade: gradingScale.grade,
          },
        })

        await tx.resultDetail.createMany({
          data: answersToCreate.map((answer) => ({
            resultId: result.id,
            questionId: answer.questionId,
            isCorrect: answer.isCorrect,
            marksAwarded: answer.marksAwarded,
          })),
        })

        return {
          success: true,
          attemptId: attempt.id,
        }
      },
      {
        maxWait: 15000,
        timeout: 60000,
      }
    )
  } catch (error) {
    const existingResult = await getExistingResult()

    if (existingResult) {
      return existingResult
    }

    const errorCode =
      typeof error === "object" && error !== null && "code" in error
        ? error.code
        : undefined

    if (errorCode === "P2002") {
      throw new Error("This exam submission already exists.")
    }

    if (errorCode === "P2034") {
      throw new Error(
        "Your submission encountered a database conflict. Please try again."
      )
    }

    throw error
  }
}

// ACTIVATE OR REOPEN EXAM
export async function activateExam(examId: number) {
  const exam = await getAuthorizedExam(examId)

  if (exam.status !== "PUBLISHED" && exam.status !== "CLOSED") {
    throw new Error("Only published or closed exams can be activated.")
  }

  const questionCount = await prisma.question.count({
    where: { examId: exam.id },
  })

  if (questionCount === 0) {
    throw new Error("Import questions before activating this exam.")
  }

  await prisma.exam.update({
    where: { id: exam.id },
    data: { status: "ACTIVE" },
  })

  revalidatePath("/dashboard/exams")
}

// PUBLISH EXAM
export async function publishExam(examId: number) {
  const exam = await getAuthorizedExam(examId)

  if (exam.status !== "DRAFT") {
    throw new Error("Only draft exams can be published.")
  }

  await prisma.exam.update({
    where: { id: exam.id },
    data: { status: "PUBLISHED" },
  })

  revalidatePath("/dashboard/exams")
}

// CLOSE EXAM
export async function closeExam(examId: number) {
  const exam = await getAuthorizedExam(examId)

  if (exam.status !== "ACTIVE") {
    throw new Error("Only active exams can be closed.")
  }

  await prisma.exam.update({
    where: { id: exam.id },
    data: { status: "CLOSED" },
  })

  revalidatePath("/dashboard/exams")
}

// RETURN EXAM TO DRAFT
export async function draftExam(examId: number) {
  const exam = await getAuthorizedExam(examId)

  if (exam.status !== "PUBLISHED") {
    throw new Error("Only published exams can be returned to draft.")
  }

  await prisma.exam.update({
    where: { id: examId },
    data: { status: "DRAFT" },
  })

  revalidatePath("/dashboard/exams")
}

// CREATE EXAM FROM DATABASE QUESTION BANK

export async function createExam(formData: FormData) {
  const session = await auth()

  if (!session?.user) {
    throw new Error("You must be logged in.")
  }

  const { id, role, schoolId } = session.user

  if (role !== "SUPER_ADMIN" && role !== "SCHOOL_ADMIN" && role !== "TEACHER") {
    throw new Error("You are not authorized to create exams.")
  }

  const durationMinutes = Number(formData.get("durationMinutes"))
  const classId = Number(formData.get("classId"))
  const subjectId = Number(formData.get("subjectId"))
  const assessmentComponentId = Number(formData.get("assessmentComponentId"))

  const bankQuestionIds = formData
    .getAll("bankQuestionIds")
    .map((value) => Number(value))

  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes <= 0 ||
    !Number.isInteger(classId) ||
    classId <= 0 ||
    !Number.isInteger(subjectId) ||
    subjectId <= 0 ||
    !Number.isInteger(assessmentComponentId) ||
    assessmentComponentId <= 0 ||
    bankQuestionIds.length === 0 ||
    bankQuestionIds.some(
      (questionId) => !Number.isInteger(questionId) || questionId <= 0
    ) ||
    new Set(bankQuestionIds).size !== bankQuestionIds.length
  ) {
    throw new Error("Invalid exam details or question selection.")
  }

  const [classRecord, subjectRecord] = await Promise.all([
    prisma.class.findUnique({
      where: { id: classId },
      select: {
        id: true,
        schoolId: true,
      },
    }),
    prisma.subject.findUnique({
      where: { id: subjectId },
      select: {
        id: true,
        schoolId: true,
        name: true,
      },
    }),
  ])

  if (!classRecord || !subjectRecord) {
    throw new Error("Selected class or subject does not exist.")
  }

  if (classRecord.schoolId !== subjectRecord.schoolId) {
    throw new Error("Class and subject must belong to the same school.")
  }

  const examTitle = subjectRecord.name.replace(/\s+/g, " ").trim()

  if (!examTitle) {
    throw new Error("The selected subject must have a valid name.")
  }

  if (role === "SCHOOL_ADMIN") {
    if (!schoolId || classRecord.schoolId !== schoolId) {
      throw new Error("You can only create exams for your own school.")
    }
  }

  if (role === "TEACHER") {
    const teacherId = Number(id)

    if (!Number.isInteger(teacherId)) {
      throw new Error("Invalid teacher account.")
    }

    const assignment = await prisma.teacherAssignment.findUnique({
      where: {
        teacherId_classId_subjectId: {
          teacherId,
          classId,
          subjectId,
        },
      },
    })

    if (!assignment) {
      throw new Error("You are not assigned to this class and subject.")
    }
  }

  const activeSession = await prisma.academicSession.findFirst({
    where: {
      schoolId: classRecord.schoolId,
      isCurrent: true,
    },
    select: {
      id: true,
      name: true,
    },
  })

  if (!activeSession) {
    throw new Error("There is no active academic session for this school.")
  }

  const activeTerm = await prisma.academicTerm.findFirst({
    where: {
      schoolId: classRecord.schoolId,
      sessionId: activeSession.id,
      isCurrent: true,
    },
    select: {
      id: true,
      name: true,
    },
  })

  if (!activeTerm) {
    throw new Error("There is no active academic term for this school.")
  }

  const assessmentComponent = await prisma.assessmentComponent.findFirst({
    where: {
      id: assessmentComponentId,
      schoolId: classRecord.schoolId,
      classId,
      subjectId,
      sessionId: activeSession.id,
      termId: activeTerm.id,
      isActive: true,
    },
    include: {
      templateComponent: {
        select: { code: true },
      },
    },
  })

  if (!assessmentComponent) {
    throw new Error(
      "The selected assessment component is invalid or does not belong to this class, subject and current term."
    )
  }

  // Fetch and validate the selected questions from the actual question bank.
  const bankQuestions = await prisma.bankQuestion.findMany({
    where: {
      id: { in: bankQuestionIds },
      schoolId: classRecord.schoolId,
      classId,
      subjectId,
      isActive: true,
    },
    include: {
      options: {
        orderBy: {
          optionOrder: "asc",
        },
      },
    },
  })

  if (bankQuestions.length !== bankQuestionIds.length) {
    throw new Error(
      "Some selected questions are unavailable or do not belong to this school, class and subject."
    )
  }

  // Preserve the order in which the teacher selected the questions.
  const orderedQuestions = bankQuestionIds.map((questionId) => {
    const question = bankQuestions.find((item) => item.id === questionId)

    if (!question) {
      throw new Error("A selected question could not be found.")
    }

    return question
  })

  const totalMarks = orderedQuestions.reduce(
    (total, question) => total + question.marks,
    0
  )

  if (totalMarks <= 0) {
    throw new Error("The selected questions must have a valid total mark.")
  }

  // Identify the Objective Examination component.
  const isObjective = assessmentComponent.templateComponent?.code === "Obj"

  const componentMaxScore = Number(assessmentComponent.maxScore)
  const componentWeight = Number(assessmentComponent.weightPercentage)

  if (isObjective) {
    const configuration =
      await prisma.subjectAssessmentConfiguration.findUnique({
        where: {
          schoolId_classId_subjectId_sessionId_termId: {
            schoolId: classRecord.schoolId,
            classId,
            subjectId,
            sessionId: activeSession.id,
            termId: activeTerm.id,
          },
        },
        select: {
          objectiveExamMode: true,
          usesCbtObjective: true,
          hasTheory: true,
        },
      })

    if (!configuration) {
      throw new Error(
        "Configure the Objective examination mode for this class, subject, session and term before creating a CBT examination."
      )
    }

    const mode = configuration.objectiveExamMode

    const cbtObjectiveAllowed =
      mode === "CBT" || (mode === "CUSTOM" && configuration.usesCbtObjective)

    if (!cbtObjectiveAllowed) {
      throw new Error(
        mode === "NONE"
          ? "This subject is configured without an Objective examination."
          : "This subject is configured for a manual Objective examination. You cannot create a CBT Objective examination."
      )
    }

    // Standard CBT Objective uses 20/20 when Theory exists and 60/60 otherwise.
    if (mode === "CBT") {
      const expectedAllocation = configuration.hasTheory ? 20 : 60

      if (
        componentMaxScore !== expectedAllocation ||
        componentWeight !== expectedAllocation
      ) {
        throw new Error(
          "The CBT Objective allocation does not match the configured Theory setting. Expected " +
            expectedAllocation +
            " marks and " +
            expectedAllocation +
            "%."
        )
      }
    }

    // The CBT Objective examination must cover the entire configured component.
    if (totalMarks !== componentMaxScore) {
      throw new Error(
        `The Objective CBT examination must total exactly ${componentMaxScore} marks. The selected questions currently total ${totalMarks} marks.`
      )
    }
  }

  // Create the exam and its questions atomically.
  await prisma.$transaction(
    async (tx) => {
      if (isObjective) {
        // Objective CBT and manual fallback are mutually exclusive.
        const [existingCbtExam, existingManualExam] = await Promise.all([
          tx.exam.findFirst({
            where: {
              assessmentComponentId: assessmentComponent.id,
            },
            select: { id: true },
          }),

          tx.manualExam.findFirst({
            where: {
              assessmentComponentId: assessmentComponent.id,
            },
            select: { id: true },
          }),
        ])

        if (existingCbtExam) {
          throw new Error(
            "An Objective CBT examination already exists for this component. Multiple CBT examinations cannot be used to make up the Objective Examination."
          )
        }

        if (existingManualExam) {
          throw new Error(
            "A manual Objective fallback examination already exists for this component. You cannot create a CBT examination as well."
          )
        }
      } else {
        // Other components may contain multiple CBT/manual assessments,
        // provided their combined allocation does not exceed maxScore.
        const [cbtUsage, manualUsage] = await Promise.all([
          tx.exam.aggregate({
            where: {
              assessmentComponentId: assessmentComponent.id,
            },
            _sum: {
              totalMarks: true,
            },
          }),

          tx.manualExam.aggregate({
            where: {
              assessmentComponentId: assessmentComponent.id,
            },
            _sum: {
              totalMarks: true,
            },
          }),
        ])

        const usedMarks =
          Number(cbtUsage._sum.totalMarks ?? 0) +
          Number(manualUsage._sum.totalMarks ?? 0)

        const remainingMarks = componentMaxScore - usedMarks

        if (totalMarks > remainingMarks) {
          throw new Error(
            `Only ${Math.max(0, remainingMarks)} marks remain in ${assessmentComponent.name}. You cannot create an exam worth ${totalMarks} marks.`
          )
        }
      }

      const exam = await tx.exam.create({
        data: {
          title: examTitle,
          term: activeTerm.name,
          session: activeSession.name,
          durationMinutes,
          totalMarks,
          classId,
          subjectId,
          assessmentComponentId: assessmentComponent.id,
        },
      })

      for (const [index, bankQuestion] of orderedQuestions.entries()) {
        await tx.question.create({
          data: {
            examId: exam.id,
            sourceBankQuestionId: bankQuestion.id,
            questionText: bankQuestion.questionText,
            questionType: bankQuestion.questionType,
            marks: bankQuestion.marks,
            questionOrder: index + 1,
            options: {
              create: bankQuestion.options.map((option) => ({
                optionText: option.optionText,
                optionOrder: option.optionOrder,
                isCorrect: option.isCorrect,
              })),
            },
          },
        })
      }
    },
    {
      maxWait: 15000,
      timeout: 60000,
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    }
  )

  revalidatePath("/dashboard/exams")
  redirect("/dashboard/exams")
}

// DELETE EXAM
export async function deleteExam(examId: number) {
  const session = await auth()

  if (!session?.user) {
    throw new Error("You must be logged in.")
  }

  const { role, schoolId } = session.user

  if (role !== "SUPER_ADMIN" && role !== "SCHOOL_ADMIN") {
    throw new Error("You are not authorized to delete exams.")
  }

  if (!Number.isInteger(examId) || examId <= 0) {
    throw new Error("Invalid exam ID.")
  }

  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    include: {
      class: {
        select: { schoolId: true },
      },
      _count: {
        select: { attempts: true },
      },
    },
  })

  if (!exam) {
    throw new Error("Exam not found.")
  }

  if (
    role === "SCHOOL_ADMIN" &&
    (!schoolId || exam.class.schoolId !== schoolId)
  ) {
    throw new Error("You cannot delete another school's exam.")
  }

  if (exam.status !== "DRAFT") {
    throw new Error("Only draft exams can be deleted.")
  }

  if (exam._count.attempts > 0) {
    throw new Error("This exam has student attempts and cannot be deleted.")
  }

  await prisma.$transaction(
    async (tx) => {
      const currentExam = await tx.exam.findUnique({
        where: { id: examId },
        include: {
          _count: {
            select: { attempts: true },
          },
        },
      })

      if (!currentExam || currentExam.status !== "DRAFT") {
        throw new Error("This exam can no longer be deleted.")
      }

      if (currentExam._count.attempts > 0) {
        throw new Error("This exam has student attempts and cannot be deleted.")
      }

      await tx.option.deleteMany({
        where: {
          question: { examId },
        },
      })

      await tx.question.deleteMany({
        where: { examId },
      })

      await tx.exam.delete({
        where: { id: examId },
      })
    },
    {
      maxWait: 15000,
      timeout: 60000,
    }
  )

  revalidatePath("/dashboard/exams")
}
