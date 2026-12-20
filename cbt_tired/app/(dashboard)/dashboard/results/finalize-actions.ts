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

export async function finalizeTermResults(input: FinalizeTermResultsInput) {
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
        const [schoolClass, academicSession, academicTerm] = await Promise.all([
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
          throw new Error("This class has no registered students.")
        }

        const studentIds = students.map((student) => student.id)

        // Load all components so inactive Objective records can also be validated.
        const [allConfiguredComponents, configurations] = await Promise.all([
          tx.assessmentComponent.findMany({
            where: {
              schoolId,
              classId: input.classId,
              sessionId: input.sessionId,
              termId: input.termId,
            },
            select: {
              id: true,
              subjectId: true,
              name: true,
              maxScore: true,
              weightPercentage: true,
              isActive: true,
              templateComponent: {
                select: { code: true },
              },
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

        const configuredComponents = allConfiguredComponents.filter(
          (component) => component.isActive
        )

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

          const ids =
            configuredBySubject.get(component.subjectId) ?? new Set<number>()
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

        const requiredBaseComponents = [
          { code: "FIRST_TEST", name: "1st Test", maxScore: 10, weight: 10 },
          { code: "SECOND_TEST", name: "2nd Test", maxScore: 15, weight: 15 },
          { code: "ASSIGNMENT", name: "Assignment", maxScore: 5, weight: 5 },
          {
            code: "CLASS_ACTIVITIES",
            name: "Class Activities",
            maxScore: 10,
            weight: 10,
          },
        ]

        for (const component of allConfiguredComponents) {
          if (
            !component.isActive &&
            (Number(component.maxScore) !== 0 ||
              Number(component.weightPercentage) !== 0)
          ) {
            throw new Error(
              `Inactive component "${component.name}" must have 0 marks and 0% weight.`
            )
          }
        }

        for (const subjectId of configuredBySubject.keys()) {
          const configuration = configurations.find(
            (item) => item.subjectId === subjectId
          )!

          const mode = configuration.objectiveExamMode

          if (mode === "CUSTOM") {
            continue
          }

          if (mode !== "CBT" && mode !== "MANUAL" && mode !== "NONE") {
            throw new Error(
              `Subject ID ${subjectId} has an unsupported Objective mode. Recalculate the draft results.`
            )
          }

          const subjectComponents = allConfiguredComponents.filter(
            (component) => component.subjectId === subjectId
          )

          const activeComponents = subjectComponents.filter(
            (component) => component.isActive
          )

          const objectiveComponents = subjectComponents.filter(
            (component) => component.templateComponent?.code === "Obj"
          )

          const theoryComponents = subjectComponents.filter(
            (component) => component.templateComponent?.code === "Theory"
          )

          if (
            objectiveComponents.length !== 1 ||
            theoryComponents.length !== 1
          ) {
            throw new Error(
              `Subject ID ${subjectId} must have exactly one Objective and one Theory component record.`
            )
          }

          const objective = objectiveComponents[0]
          const theory = theoryComponents[0]
          const objectiveMarks = mode === "NONE" ? 0 : 20
          const theoryMarks = mode === "NONE" ? 60 : 40

          if (
            mode === "NONE"
              ? objective.isActive ||
                Number(objective.maxScore) !== 0 ||
                Number(objective.weightPercentage) !== 0
              : !objective.isActive ||
                Number(objective.maxScore) !== objectiveMarks ||
                Number(objective.weightPercentage) !== objectiveMarks
          ) {
            throw new Error(
              `Subject ID ${subjectId} has an invalid Objective allocation for ${mode} mode.`
            )
          }

          if (
            !theory.isActive ||
            Number(theory.maxScore) !== theoryMarks ||
            Number(theory.weightPercentage) !== theoryMarks
          ) {
            throw new Error(
              `Subject ID ${subjectId} must have Theory allocated ${theoryMarks} marks and ${theoryMarks}% weight.`
            )
          }

          const expectedComponents = [
            ...requiredBaseComponents,
            ...(mode === "NONE"
              ? []
              : [
                  {
                    code: "Obj",
                    name: "Objective",
                    maxScore: objectiveMarks,
                    weight: objectiveMarks,
                  },
                ]),
            {
              code: "Theory",
              name: "Theory",
              maxScore: theoryMarks,
              weight: theoryMarks,
            },
          ]

          if (activeComponents.length !== expectedComponents.length) {
            throw new Error(
              `Subject ID ${subjectId} has an incorrect number of active components for ${mode} mode.`
            )
          }

          for (const expected of expectedComponents) {
            const matches = activeComponents.filter(
              (component) => component.templateComponent?.code === expected.code
            )

            if (
              matches.length !== 1 ||
              Number(matches[0].maxScore) !== expected.maxScore ||
              Number(matches[0].weightPercentage) !== expected.weight
            ) {
              throw new Error(
                `Subject ID ${subjectId}: "${expected.name}" must have ${expected.maxScore} marks and ${expected.weight}% weight.`
              )
            }
          }

          const expectedCodes = new Set(
            expectedComponents.map((component) => component.code)
          )

          const unexpected = activeComponents.find(
            (component) =>
              !component.templateComponent?.code ||
              !expectedCodes.has(component.templateComponent.code)
          )

          if (unexpected) {
            throw new Error(
              `Subject ID ${subjectId} has unexpected active component "${unexpected.name}".`
            )
          }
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
            totalScore: true,
            totalPossible: true,
            averagePercentage: true,
            position: true,
            classPopulation: true,
            subjectResults: {
              select: {
                id: true,
                subjectId: true,
                totalScore: true,
                percentage: true,
                grade: true,
                remark: true,
                highestScore: true,
                lowestScore: true,
                classAverage: true,
                position: true,
                componentResults: {
                  select: {
                    id: true,
                    assessmentComponentId: true,
                    componentName: true,
                    maxScore: true,
                    weightPercentage: true,
                    earnedMarks: true,
                    allocatedMarks: true,
                    normalizedScore: true,
                    weightedScore: true,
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
          results[0].subjectResults.map((subject) => subject.subjectId)
        )

        const expectedSubjectCount = expectedSubjectIds.size

        const inconsistentResults = results.filter((result) => {
          const currentSubjectIds = new Set(
            result.subjectResults.map((subject) => subject.subjectId)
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

        // Validate the saved calculation snapshots against the current
        // configuration and school grading scale before finalization.
        const gradingScales = await tx.gradingScale.findMany({
          where: { schoolId },
          orderBy: { sortOrder: "asc" },
          select: {
            grade: true,
            minPercentage: true,
            maxPercentage: true,
            remark: true,
          },
        })

        if (gradingScales.length === 0) {
          throw new Error("No grading scale is configured for your school.")
        }

        const closeEnough = (actual: number, expected: number) =>
          Number.isFinite(actual) && Math.abs(actual - expected) <= 0.02
        const round2 = (value: number) => Number(value.toFixed(2))
        const expectedComponentById = new Map(
          configuredComponents.map((component) => [component.id, component])
        )
        const expectedGrade = (percentage: number) => {
          const matches = gradingScales.filter(
            (scale) =>
              percentage >= Number(scale.minPercentage) &&
              percentage <= Number(scale.maxPercentage)
          )
          if (matches.length !== 1) {
            throw new Error(
              `The grading scale does not contain exactly one grade range for ${percentage}%. Correct the grading scale before finalization.`
            )
          }
          return matches[0]
        }

        const learnerOverallScores = results.map((result) => {
          const percentages = result.subjectResults.map((subject) =>
            Number(subject.percentage)
          )
          const totalScore = round2(
            percentages.reduce((sum, value) => sum + value, 0)
          )
          const totalPossible = percentages.length * 100
          const averagePercentage = round2(
            totalPossible > 0 ? (totalScore / totalPossible) * 100 : 0
          )
          return {
            id: result.studentId,
            totalScore,
            totalPossible,
            averagePercentage,
          }
        })
        const sortedOverall = [...learnerOverallScores].sort(
          (a, b) => b.averagePercentage - a.averagePercentage
        )

        for (const result of results) {
          const overall = learnerOverallScores.find(
            (item) => item.id === result.studentId
          )!
          const expectedPosition =
            sortedOverall.filter(
              (item) => item.averagePercentage > overall.averagePercentage
            ).length + 1

          if (
            !closeEnough(Number(result.totalScore), overall.totalScore) ||
            !closeEnough(Number(result.totalPossible), overall.totalPossible) ||
            !closeEnough(
              Number(result.averagePercentage),
              overall.averagePercentage
            ) ||
            result.position !== expectedPosition ||
            result.classPopulation !== students.length
          ) {
            throw new Error(
              `Learner ID ${result.studentId} has inconsistent overall totals, average, population or position. Recalculate the draft results before finalization.`
            )
          }

          for (const subject of result.subjectResults) {
            const subjectScores = results.map((item) => {
              const row = item.subjectResults.find(
                (entry) => entry.subjectId === subject.subjectId
              )!
              return { id: item.studentId, score: Number(row.percentage) }
            })
            const ownScore = Number(subject.percentage)
            const highest = Math.max(...subjectScores.map((item) => item.score))
            const lowest = Math.min(...subjectScores.map((item) => item.score))
            const average = round2(
              subjectScores.reduce((sum, item) => sum + item.score, 0) /
                subjectScores.length
            )
            const position =
              subjectScores.filter((item) => item.score > ownScore).length + 1

            if (
              !closeEnough(Number(subject.totalScore), ownScore) ||
              !closeEnough(Number(subject.highestScore), highest) ||
              !closeEnough(Number(subject.lowestScore), lowest) ||
              !closeEnough(Number(subject.classAverage), average) ||
              subject.position !== position
            ) {
              throw new Error(
                `Learner ID ${result.studentId} has inconsistent statistics or position in subject ID ${subject.subjectId}. Recalculate the draft results before finalization.`
              )
            }

            const grade = expectedGrade(ownScore)
            if (
              subject.grade !== grade.grade ||
              subject.remark !== grade.remark
            ) {
              throw new Error(
                `Learner ID ${result.studentId} has a grade or remark that does not match the school's grading scale in subject ID ${subject.subjectId}. Recalculate the draft results before finalization.`
              )
            }

            const snapshots = subject.componentResults
            let calculatedPercentage = 0
            for (const snapshot of snapshots) {
              const configured =
                snapshot.assessmentComponentId === null
                  ? undefined
                  : expectedComponentById.get(snapshot.assessmentComponentId)
              if (!configured) {
                throw new Error(
                  "A draft component no longer matches the active assessment configuration. Recalculate before finalization."
                )
              }
              const maxScore = Number(configured.maxScore)
              const weight = Number(configured.weightPercentage)
              const earned = Number(snapshot.earnedMarks)
              const weighted = (earned / maxScore) * weight

              if (
                snapshot.componentName !== configured.name ||
                !closeEnough(Number(snapshot.maxScore), maxScore) ||
                !closeEnough(Number(snapshot.weightPercentage), weight) ||
                !Number.isFinite(earned) ||
                earned < 0 ||
                earned > maxScore ||
                !closeEnough(Number(snapshot.allocatedMarks), maxScore) ||
                !closeEnough(
                  Number(snapshot.normalizedScore),
                  round2((earned / maxScore) * 100)
                ) ||
                !closeEnough(
                  Number(snapshot.normalizedScore),
                  round2((earned / maxScore) * 100)
                ) ||
                !closeEnough(Number(snapshot.weightedScore), round2(weighted))
              ) {
                throw new Error(
                  `A component calculation for learner ID ${result.studentId}, subject ID ${subject.subjectId} is inconsistent with its configuration. Recalculate before finalization.`
                )
              }
              calculatedPercentage += weighted
            }

            if (!closeEnough(ownScore, round2(calculatedPercentage))) {
              throw new Error(
                `Learner ID ${result.studentId} has a subject total that does not equal its component contributions. Recalculate before finalization.`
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
            actorName: session.user.name ?? "School Administrator",
            actorRole: "SCHOOL_ADMIN",
            action: "UPDATE",
            entity: "TERM_RESULT",
            entityId: `${input.classId}-${input.sessionId}-${input.termId}`,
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
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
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
      message: `Term results finalized successfully for ${summary.studentCount} students.`,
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
