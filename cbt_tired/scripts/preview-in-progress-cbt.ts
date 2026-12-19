import "dotenv/config"

import { PrismaClient } from "../lib/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"

const SCHOOL_CODE = "ECWIS"

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing from your environment.")
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
  }),
})

async function main() {
  console.log("\n========================================")
  console.log(" ACE-SCHOOLS CBT ATTEMPT PREVIEW")
  console.log(" READ ONLY - NO DATABASE CHANGES")
  console.log("========================================\n")

  const school = await prisma.school.findUnique({
    where: { code: SCHOOL_CODE },
    select: {
      id: true,
      name: true,
      code: true,
    },
  })

  if (!school) {
    throw new Error(`School ${SCHOOL_CODE} was not found.`)
  }

  console.log("SCHOOL:", school)

  const attempts = await prisma.examAttempt.findMany({
    where: {
      status: "IN_PROGRESS",
      exam: {
        class: {
          schoolId: school.id,
        },
      },
    },
    orderBy: [{ examId: "asc" }, { studentId: "asc" }],
    select: {
      id: true,
      studentId: true,
      examId: true,
      startedAt: true,
      submittedAt: true,
      status: true,

      student: {
        select: {
          firstName: true,
          lastName: true,
          admissionNo: true,
          schoolId: true,
          class: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },

      exam: {
        select: {
          id: true,
          title: true,
          status: true,
          totalMarks: true,
          classId: true,
          subject: {
            select: {
              id: true,
              name: true,
            },
          },
          questions: {
            select: {
              id: true,
            },
          },
        },
      },

      answers: {
        select: {
          questionId: true,
          selectedOptionId: true,
        },
      },

      result: {
        select: {
          id: true,
        },
      },
    },
  })

  console.log("\n----------------------------------------")
  console.log("IN-PROGRESS ATTEMPTS")
  console.log("----------------------------------------")

  let totalQuestions = 0
  let totalSavedAnswers = 0
  let totalSelectedAnswers = 0
  let totalMissingAnswers = 0
  let attemptsWithAnswers = 0
  let attemptsWithoutAnswers = 0
  let attemptsWithExistingResults = 0
  let attemptsWithUnexpectedAnswers = 0

  const report = attempts.map((attempt) => {
    const questionIds = new Set(
      attempt.exam.questions.map((question) => question.id)
    )

    const validAnswers = attempt.answers.filter((answer) =>
      questionIds.has(answer.questionId)
    )

    const unexpectedAnswers = attempt.answers.length - validAnswers.length

    const selectedAnswers = validAnswers.filter(
      (answer) => answer.selectedOptionId !== null
    ).length

    const missingAnswers = Math.max(0, questionIds.size - validAnswers.length)

    totalQuestions += questionIds.size
    totalSavedAnswers += validAnswers.length
    totalSelectedAnswers += selectedAnswers
    totalMissingAnswers += missingAnswers

    if (validAnswers.length > 0) {
      attemptsWithAnswers++
    } else {
      attemptsWithoutAnswers++
    }

    if (attempt.result) {
      attemptsWithExistingResults++
    }

    if (unexpectedAnswers > 0) {
      attemptsWithUnexpectedAnswers++
    }

    return {
      attemptId: attempt.id,
      studentId: attempt.studentId,
      student: `${attempt.student.firstName} ${attempt.student.lastName}`,
      admissionNo: attempt.student.admissionNo,
      class: attempt.student.class.name,
      classId: attempt.student.class.id,
      studentSchoolId: attempt.student.schoolId,

      examId: attempt.exam.id,
      exam: attempt.exam.title,
      examStatus: attempt.exam.status,
      subject: attempt.exam.subject.name,
      subjectId: attempt.exam.subject.id,

      attemptStatus: attempt.status,
      startedAt: attempt.startedAt,

      questionCount: questionIds.size,
      savedAnswerRecords: validAnswers.length,
      selectedAnswers,
      unansweredOrBlankRecords: validAnswers.length - selectedAnswers,
      missingAnswerRecords: missingAnswers,
      unexpectedAnswerRecords: unexpectedAnswers,

      existingResultId: attempt.result?.id ?? null,
      totalMarks: attempt.exam.totalMarks,
    }
  })

  for (const item of report) {
    console.log("\n", item)
  }

  console.log("\n----------------------------------------")
  console.log("PREVIEW SUMMARY")
  console.log("----------------------------------------")

  console.log({
    school: school.name,
    schoolCode: school.code,

    inProgressAttempts: attempts.length,

    attemptsWithSavedAnswers: attemptsWithAnswers,
    attemptsWithoutSavedAnswers: attemptsWithoutAnswers,

    totalQuestions,
    totalSavedAnswerRecords: totalSavedAnswers,
    totalSelectedAnswers,
    totalMissingAnswerRecords: totalMissingAnswers,

    attemptsWithExistingResults,
    attemptsWithUnexpectedAnswers,
  })

  console.log("\nIMPORTANT")
  console.log("No answers were copied between students.")
  console.log("No attempt was submitted or graded.")
  console.log("No database records were modified.")

  console.log("\nPREVIEW COMPLETE.")
}

main()
  .catch((error) => {
    console.error("\nPREVIEW FAILED:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
