
import "dotenv/config"

import { PrismaClient } from "../lib/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"

const schoolCode = "ECWIS"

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
  console.log(" ACE-SCHOOLS RESULTS CLEANUP PREVIEW")
  console.log(" READ ONLY — NO RECORDS WILL BE DELETED")
  console.log("========================================\n")

  const schools = await prisma.school.findMany({
    where: { code: schoolCode },
    select: {
      id: true,
      name: true,
      code: true,
    },
  })

  if (schools.length !== 1) {
    throw new Error(
      `Expected exactly one school with code ${schoolCode}, found ${schools.length}.`
    )
  }

  const school = schools[0]

  console.log("SCHOOL")
  console.log({
    id: school.id,
    name: school.name,
    code: school.code,
  })

  const [
    classes,
    subjects,
    components,
    manualExams,
    termResults,
  ] = await Promise.all([
    prisma.class.findMany({
      where: { schoolId: school.id },
      select: { id: true, name: true },
    }),
    prisma.subject.findMany({
      where: { schoolId: school.id },
      select: { id: true, name: true },
    }),
    prisma.assessmentComponent.findMany({
      where: { schoolId: school.id },
      select: {
        id: true,
        name: true,
        classId: true,
        subjectId: true,
        templateComponent: {
          select: { code: true },
        },
      },
    }),
    prisma.manualExam.findMany({
      where: { schoolId: school.id },
      select: {
        id: true,
        title: true,
        status: true,
        classId: true,
        subjectId: true,
      },
    }),
    prisma.termResult.findMany({
      where: { schoolId: school.id },
      select: {
        id: true,
        status: true,
        classId: true,
        studentId: true,
      },
    }),
  ])

  const classMap = new Map(
    classes.map((item) => [item.id, item.name])
  )

  const subjectMap = new Map(
    subjects.map((item) => [item.id, item.name])
  )

  const componentMap = new Map(
    components.map((item) => [item.id, item])
  )

  const manualExamIds = manualExams.map((item) => item.id)
  const termResultIds = termResults.map((item) => item.id)

  // NEW MANUAL LEARNER ASSESSMENT SCORES
  const learnerScoreGroups =
    await prisma.learnerAssessmentScore.groupBy({
      by: [
        "classId",
        "subjectId",
        "assessmentComponentId",
      ],
      where: { schoolId: school.id },
      _count: { id: true },
    })

  console.log("\n----------------------------------------")
  console.log("1. NEW MANUAL LEARNER SCORES")
  console.log("----------------------------------------")

  let learnerScoreTotal = 0

  for (const group of learnerScoreGroups) {
    const count = group._count.id
    learnerScoreTotal += count

    const component = componentMap.get(
      group.assessmentComponentId
    )

    console.log({
      class: classMap.get(group.classId) ?? group.classId,
      subject:
        subjectMap.get(group.subjectId) ?? group.subjectId,
      component: component?.name ?? group.assessmentComponentId,
      componentCode:
        component?.templateComponent?.code ?? "UNKNOWN",
      records: count,
    })
  }

  console.log("TOTAL NEW MANUAL SCORES:", learnerScoreTotal)

  // LEGACY MANUAL EXAM SCORES
  const manualScoreGroups =
    manualExamIds.length > 0
      ? await prisma.manualExamScore.groupBy({
          by: ["manualExamId"],
          where: {
            manualExamId: { in: manualExamIds },
          },
          _count: { id: true },
        })
      : []

  console.log("\n----------------------------------------")
  console.log("2. LEGACY MANUAL EXAM SCORES")
  console.log("----------------------------------------")

  let manualScoreTotal = 0

  for (const exam of manualExams) {
    const group = manualScoreGroups.find(
      (item) => item.manualExamId === exam.id
    )

    const count = group?._count.id ?? 0
    manualScoreTotal += count

    console.log({
      manualExamId: exam.id,
      title: exam.title,
      status: exam.status,
      class: classMap.get(exam.classId) ?? exam.classId,
      subject:
        subjectMap.get(exam.subjectId) ?? exam.subjectId,
      scoreRecords: count,
    })
  }

  console.log("TOTAL LEGACY MANUAL SCORES:", manualScoreTotal)
  console.log("MANUAL EXAM DEFINITIONS TO PRESERVE:", manualExams.length)

  // CALCULATED TERM RESULTS
  const termResultStatusGroups =
    termResults.reduce(
      (groups, item) => {
        groups[item.status] = (groups[item.status] ?? 0) + 1
        return groups
      },
      {} as Record<string, number>
    )

  const termSubjectResults =
    termResultIds.length > 0
      ? await prisma.termSubjectResult.findMany({
          where: {
            termResultId: { in: termResultIds },
          },
          select: { id: true },
        })
      : []

  const termSubjectResultIds = termSubjectResults.map(
    (item) => item.id
  )

  const termComponentResultCount =
    termSubjectResultIds.length > 0
      ? await prisma.termComponentResult.count({
          where: {
            termSubjectResultId: {
              in: termSubjectResultIds,
            },
          },
        })
      : 0

  console.log("\n----------------------------------------")
  console.log("3. CALCULATED TERM RESULTS")
  console.log("----------------------------------------")
  console.log("Term result records:", termResults.length)
  console.log("Term result status counts:", termResultStatusGroups)
  console.log("Term subject results:", termSubjectResults.length)
  console.log("Term component results:", termComponentResultCount)

  // CBT EXAMS AND THEIR PRESERVED RESULT TRAIL
  const classIds = classes.map((item) => item.id)

  const exams =
    classIds.length > 0
      ? await prisma.exam.findMany({
          where: {
            classId: { in: classIds },
          },
          select: {
            id: true,
            title: true,
            classId: true,
            subjectId: true,
            assessmentComponentId: true,
          },
        })
      : []

  const examIds = exams.map((item) => item.id)

  const attempts =
    examIds.length > 0
      ? await prisma.examAttempt.findMany({
          where: {
            examId: { in: examIds },
          },
          select: { id: true, examId: true },
        })
      : []

  const attemptIds = attempts.map((item) => item.id)

  const results =
    attemptIds.length > 0
      ? await prisma.result.findMany({
          where: {
            attemptId: { in: attemptIds },
          },
          select: { id: true, attemptId: true },
        })
      : []

  const resultIds = results.map((item) => item.id)

  const studentAnswerCount =
    attemptIds.length > 0
      ? await prisma.studentAnswer.count({
          where: {
            attemptId: { in: attemptIds },
          },
        })
      : 0

  const resultDetailCount =
    resultIds.length > 0
      ? await prisma.resultDetail.count({
          where: {
            resultId: { in: resultIds },
          },
        })
      : 0

  const objectiveExamIds = exams
    .filter((exam) => {
      const component = exam.assessmentComponentId
        ? componentMap.get(exam.assessmentComponentId)
        : null

      return component?.templateComponent?.code === "Obj"
    })
    .map((exam) => exam.id)

  const objectiveAttemptIds = attempts
    .filter((attempt) =>
      objectiveExamIds.includes(attempt.examId)
    )
    .map((attempt) => attempt.id)

  const objectiveResultIds = results
    .filter((result) =>
      objectiveAttemptIds.includes(result.attemptId)
    )
    .map((result) => result.id)

  const objectiveAnswerCount =
    objectiveAttemptIds.length > 0
      ? await prisma.studentAnswer.count({
          where: {
            attemptId: { in: objectiveAttemptIds },
          },
        })
      : 0

  const objectiveResultDetailCount =
    objectiveResultIds.length > 0
      ? await prisma.resultDetail.count({
          where: {
            resultId: { in: objectiveResultIds },
          },
        })
      : 0

  console.log("\n----------------------------------------")
  console.log("4. CBT RECORDS — MUST BE PRESERVED")
  console.log("----------------------------------------")

  console.log("ALL CBT RECORDS:", {
    exams: exams.length,
    attempts: attempts.length,
    submittedAnswers: studentAnswerCount,
    results: results.length,
    resultDetails: resultDetailCount,
  })

  console.log("CBT OBJECTIVE RECORDS:", {
    objectiveExams: objectiveExamIds.length,
    attempts: objectiveAttemptIds.length,
    submittedAnswers: objectiveAnswerCount,
    results: objectiveResultIds.length,
    resultDetails: objectiveResultDetailCount,
  })

  console.log("\n----------------------------------------")
  console.log("5. SUMMARY")
  console.log("----------------------------------------")

  console.log({
    school: school.name,
    classes: classes.length,
    subjects: subjects.length,
    assessmentComponents: components.length,
    newManualLearnerScores: learnerScoreTotal,
    legacyManualExamScores: manualScoreTotal,
    manualExamDefinitionsPreserved: manualExams.length,
    termResults: termResults.length,
    termSubjectResults: termSubjectResults.length,
    termComponentResults: termComponentResultCount,
    cbtExamsPreserved: exams.length,
    cbtAttemptsPreserved: attempts.length,
    cbtAnswersPreserved: studentAnswerCount,
    cbtResultsPreserved: results.length,
    cbtResultDetailsPreserved: resultDetailCount,
  })

  console.log("\nPREVIEW COMPLETE.")
  console.log("NO DATABASE RECORDS WERE MODIFIED.")
}

main()
  .catch((error) => {
    console.error("\nPREVIEW FAILED:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
