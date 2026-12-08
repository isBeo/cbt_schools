
"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@/lib/generated/prisma/client"
import { revalidatePath } from "next/cache"

type CalculateTermResultsInput = {
  classId: number
  sessionId: number
  termId: number
}

function round2(value: number) {
  return Number(value.toFixed(2))
}

// Competition ranking: 1, 1, 3.
function getCompetitionPosition(
  values: { id: number; score: number }[],
  id: number
) {
  const current = values.find((item) => item.id === id)

  if (!current) return null

  return values.filter((item) => item.score > current.score).length + 1
}

const REQUIRED_ASSESSMENT_COMPONENTS = [
  { code: "FIRST_TEST", name: "1st Test", maxScore: 10, weight: 10 },
  { code: "SECOND_TEST", name: "2nd Test", maxScore: 15, weight: 15 },
  { code: "ASSIGNMENT", name: "Assignment", maxScore: 5, weight: 5 },
  {
    code: "CLASS_ACTIVITIES",
    name: "Class Activities",
    maxScore: 10,
    weight: 10,
  },
  { code: "Obj", name: "Objective", maxScore: 20, weight: 20 },
  { code: "Theory", name: "Theory", maxScore: 40, weight: 40 },
] as const

export async function calculateTermResults(
  input: CalculateTermResultsInput
) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return {
      success: false,
      message: "Only a school administrator can calculate term results.",
    }
  }

  const schoolId = session.user.schoolId
  const userId = Number(session.user.id)

  if (
    !Number.isInteger(input.classId) ||
    !Number.isInteger(input.sessionId) ||
    !Number.isInteger(input.termId) ||
    input.classId <= 0 ||
    input.sessionId <= 0 ||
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
              select: { id: true, name: true },
            }),

            tx.academicSession.findFirst({
              where: {
                id: input.sessionId,
                schoolId,
              },
              select: { id: true, name: true },
            }),

            tx.academicTerm.findFirst({
              where: {
                id: input.termId,
                schoolId,
                sessionId: input.sessionId,
              },
              select: { id: true, name: true },
            }),
          ])

        if (!schoolClass || !academicSession || !academicTerm) {
          throw new Error(
            "The selected class, session or term does not belong to your school."
          )
        }

        // Only active learners participate in term result calculation.
        const students = await tx.student.findMany({
          where: {
            schoolId,
            classId: input.classId,
            isArchived: false,
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
          orderBy: {
            id: "asc",
          },
        })

        if (students.length === 0) {
          throw new Error(
            "This class has no registered students. Term results cannot be calculated."
          )
        }

        // Retrieve distinct subjects assigned to this class.
        const assignedSubjects = await tx.teacherAssignment.findMany({
          where: {
            classId: input.classId,
            class: {
              schoolId,
            },
          },
          select: {
            subjectId: true,
            subject: {
              select: {
                name: true,
              },
            },
          },
          distinct: ["subjectId"],
        })

        const gradingScales = await tx.gradingScale.findMany({
          where: { schoolId },
          orderBy: { sortOrder: "asc" },
        })

        if (gradingScales.length === 0) {
          throw new Error(
            "Your school has no grading scale. Configure grading before calculating results."
          )
        }

        const components = await tx.assessmentComponent.findMany({
          where: {
            schoolId,
            classId: input.classId,
            sessionId: input.sessionId,
            termId: input.termId,
            isActive: true,
          },
          include: {
            subject: {
              select: {
                id: true,
                name: true,
                code: true,
              },
            },
            templateComponent: {
              select: {
                code: true,
              },
            },
            exams: {
              select: {
                id: true,
                title: true,
                totalMarks: true,
                status: true,
                questions: {
                  select: {
                    questionType: true,
                  },
                },
                attempts: {
                  select: {
                    studentId: true,
                    result: {
                      select: {
                        score: true,
                      },
                    },
                  },
                },
              },
            },
            manualExams: {
              select: {
                id: true,
                title: true,
                totalMarks: true,
                status: true,
                scores: {
                  select: {
                    studentId: true,
                    score: true,
                  },
                },
              },
            },
          },
          orderBy: [
            { subjectId: "asc" },
            { sortOrder: "asc" },
          ],
        })

        if (components.length === 0) {
          throw new Error(
            "No active assessment components were found for this class, session and term."
          )
        }

        // Ensure every assigned subject has active assessment components.
        const configuredSubjectIds = new Set(
          components.map((component) => component.subjectId)
        )

        const missingAssignedSubjects = assignedSubjects.filter(
          (subject) => !configuredSubjectIds.has(subject.subjectId)
        )

        if (missingAssignedSubjects.length > 0) {
          const missingNames = missingAssignedSubjects
            .map((subject) => subject.subject.name)
            .join(", ")

          throw new Error(
            `Assessment components are missing for these assigned subjects: ${missingNames}. Configure their assessment components before calculating term results.`
          )
        }

        // Group assessment components by subject.
        const componentsBySubject = new Map<
          number,
          typeof components
        >()

        for (const component of components) {
          const subjectComponents =
            componentsBySubject.get(component.subjectId) ?? []

          subjectComponents.push(component)
          componentsBySubject.set(
            component.subjectId,
            subjectComponents
          )
        }

        // Validate component configuration and examination completion.
        for (const component of components) {
          const maximum = Number(component.maxScore)
          const weight = Number(component.weightPercentage)
          const isObjective =
            component.templateComponent?.code === "Obj"

          if (
            !Number.isFinite(maximum) ||
            !Number.isFinite(weight) ||
            maximum <= 0 ||
            weight <= 0
          ) {
            throw new Error(
              `${component.subject.name}: "${component.name}" has an invalid maximum score or weight.`
            )
          }

          if (
            component.exams.length === 0 &&
            component.manualExams.length === 0
          ) {
            throw new Error(
              `${component.subject.name}: "${component.name}" has no examination configured. Create and complete an assessment before calculating term results.`
            )
          }

          const cbtAllocatedMarks = component.exams.reduce(
            (total, exam) => total + exam.totalMarks,
            0
          )

          const manualAllocatedMarks = component.manualExams.reduce(
            (total, exam) => total + exam.totalMarks,
            0
          )

          const allocatedMarks =
            cbtAllocatedMarks + manualAllocatedMarks

          if (allocatedMarks <= 0) {
            throw new Error(
              `${component.subject.name}: "${component.name}" has examinations but no valid examination allocation.`
            )
          }

          // Objective CBT and manual assessments are alternatives.
          // Their allocations must not be added together.
          if (isObjective) {
            if (maximum !== 20 || weight !== 20) {
              throw new Error(
                `${component.subject.name}: Objective must have a maximum score of 20 and a weight of 20%.`
              )
            }

            if (component.manualExams.length > 1) {
              throw new Error(
                `${component.subject.name}: only one manual Objective fallback examination is permitted.`
              )
            }

            if (
              component.manualExams.length === 1 &&
              component.manualExams[0].totalMarks !== 20
            ) {
              throw new Error(
                `${component.subject.name}: the manual Objective fallback examination must be configured for exactly 20 marks.`
              )
            }

            // Objective CBT examinations must contain objective questions.
            for (const exam of component.exams) {
              if (
                exam.questions.length === 0 ||
                !exam.questions.every(
                  (question) =>
                    question.questionType === "OBJECTIVE"
                )
              ) {
                throw new Error(
                  `CBT examination "${exam.title}" is linked to the Objective component but contains non-objective or missing questions.`
                )
              }
            }

            // CBT allocation is normalized to 20. The manual fallback
            // remains a separate 20-mark alternative.
            if (
              cbtAllocatedMarks > 0 &&
              cbtAllocatedMarks < 1
            ) {
              throw new Error(
                `${component.subject.name}: Objective CBT allocation is invalid.`
              )
            }
          } else if (allocatedMarks > maximum) {
            throw new Error(
              `${component.subject.name}: "${component.name}" has ${allocatedMarks} examination marks allocated, exceeding its configured maximum of ${maximum}. Correct the examination allocations before calculating results.`
            )
          }

          // Every CBT examination must be closed.
          for (const exam of component.exams) {
            if (exam.status !== "CLOSED") {
              throw new Error(
                `CBT examination "${exam.title}" must be closed before term results can be calculated.`
              )
            }

            if (!isObjective) {
              const attemptsByStudent = new Map(
                exam.attempts.map((attempt) => [
                  attempt.studentId,
                  attempt.result,
                ])
              )

              const missingStudent = students.find(
                (student) =>
                  !attemptsByStudent.get(student.id)
              )

              if (missingStudent) {
                throw new Error(
                  `${missingStudent.firstName} ${missingStudent.lastName} has no submitted result for "${exam.title}". Every student must have a result before calculation.`
                )
              }
            }
          }

          // Every manual examination must be finalized.
          for (const exam of component.manualExams) {
            if (exam.status !== "FINALIZED") {
              throw new Error(
                `Manual examination "${exam.title}" must be finalized before term results can be calculated.`
              )
            }

            if (!isObjective) {
              const scoredStudentIds = new Set(
                exam.scores.map((score) => score.studentId)
              )

              const missingStudent = students.find(
                (student) => !scoredStudentIds.has(student.id)
              )

              if (missingStudent) {
                throw new Error(
                  `${missingStudent.firstName} ${missingStudent.lastName} has no saved score for "${exam.title}".`
                )
              }
            }
          }

          // Objective validation is performed per learner.
          // A complete CBT result takes precedence. If no CBT result
          // exists, the learner must have the manual fallback score.
          if (isObjective) {
            for (const student of students) {
              const cbtResults = component.exams.filter((exam) =>
                exam.attempts.some(
                  (attempt) =>
                    attempt.studentId === student.id &&
                    attempt.result !== null
                )
              )

              if (
                cbtResults.length > 0 &&
                cbtResults.length !== component.exams.length
              ) {
                throw new Error(
                  `${student.firstName} ${student.lastName} has an incomplete set of Objective CBT results for ${component.subject.name}. Complete the CBT results before calculating term results.`
                )
              }

              const hasCompleteCbtResult =
                component.exams.length > 0 &&
                cbtResults.length === component.exams.length

              if (!hasCompleteCbtResult) {
                const hasManualFallbackScore =
                  component.manualExams.length === 1 &&
                  component.manualExams[0].scores.some(
                    (score) => score.studentId === student.id
                  )

                if (!hasManualFallbackScore) {
                  throw new Error(
                    `${student.firstName} ${student.lastName} has no Objective CBT result and no manual Objective fallback score for ${component.subject.name}.`
                  )
                }
              }
            }
          }
        }

        // Every subject must have exactly the six required components.
        for (const [, subjectComponents] of componentsBySubject) {
          const subjectName = subjectComponents[0].subject.name

          for (const required of REQUIRED_ASSESSMENT_COMPONENTS) {
            const matches = subjectComponents.filter(
              (component) =>
                component.templateComponent?.code === required.code
            )

            if (matches.length !== 1) {
              throw new Error(
                `${subjectName}: expected exactly one "${required.name}" assessment component, but found ${matches.length}. Correct the assessment configuration before calculating results.`
              )
            }

            const component = matches[0]
            const actualMaximum = Number(component.maxScore)
            const actualWeight = Number(component.weightPercentage)

            if (
              actualMaximum !== required.maxScore ||
              actualWeight !== required.weight
            ) {
              throw new Error(
                `${subjectName}: "${required.name}" must have a maximum score of ${required.maxScore} and a weight of ${required.weight}%.`
              )
            }
          }

          if (
            subjectComponents.length !==
            REQUIRED_ASSESSMENT_COMPONENTS.length
          ) {
            throw new Error(
              `${subjectName}: unexpected assessment components were found. Only the six configured components are permitted for Version 1.`
            )
          }
        }

        // Each subject's active component weights must total 100%.
        for (const [, subjectComponents] of componentsBySubject) {
          const totalWeight = round2(
            subjectComponents.reduce(
              (total, component) =>
                total + Number(component.weightPercentage),
              0
            )
          )

          if (totalWeight !== 100) {
            const subjectName = subjectComponents[0].subject.name

            throw new Error(
              `${subjectName}: active assessment component weights total ${totalWeight}%, not 100%. Correct the assessment configuration first.`
            )
          }
        }

        // Validate that every percentage matches exactly one grade.
        const getGrade = (percentage: number) => {
          const matching = gradingScales.filter((scale) => {
            const minimum = Number(scale.minPercentage)
            const maximum = Number(scale.maxPercentage)

            return percentage >= minimum && percentage <= maximum
          })

          if (matching.length !== 1) {
            throw new Error(
              `No unique grading range matches ${percentage}%. Check your school's grading configuration.`
            )
          }

          return matching[0]
        }

        const existingResults = await tx.termResult.findMany({
          where: {
            schoolId,
            studentId: { in: students.map((student) => student.id) },
            sessionId: input.sessionId,
            termId: input.termId,
          },
          select: {
            id: true,
            studentId: true,
            classId: true,
            status: true,
          },
        })

        const finalizedResult = existingResults.find(
          (result) => result.status === "FINALIZED"
        )

        if (finalizedResult) {
          throw new Error(
            "At least one student already has a finalized term result. Finalized results cannot be recalculated."
          )
        }

        const resultFromAnotherClass = existingResults.find(
          (result) => result.classId !== input.classId
        )

        if (resultFromAnotherClass) {
          throw new Error(
            "A term result already exists for a student in another class for this academic period. Resolve the class transfer before recalculating."
          )
        }

        const subjectIds = Array.from(componentsBySubject.keys())

        const subjectData = new Map<
          number,
          {
            subjectId: number
            subjectName: string
            studentScores: Map<
              number,
              {
                percentage: number
                grade: string
                remark: string
                components: {
                  assessmentComponentId: number
                  componentName: string
                  maxScore: number
                  weightPercentage: number
                  earnedMarks: number
                  allocatedMarks: number
                  normalizedScore: number
                  weightedScore: number
                }[]
              }
            >
          }
        >()

        // Calculate each learner's subject scores.
        for (const subjectId of subjectIds) {
          const subjectComponents =
            componentsBySubject.get(subjectId)!

          const subjectName = subjectComponents[0].subject.name

          const studentScores = new Map<
            number,
            {
              percentage: number
              grade: string
              remark: string
              components: {
                assessmentComponentId: number
                componentName: string
                maxScore: number
                weightPercentage: number
                earnedMarks: number
                allocatedMarks: number
                normalizedScore: number
                weightedScore: number
              }[]
            }
          >()

          for (const student of students) {
            let subjectPercentage = 0

            const componentResults: {
              assessmentComponentId: number
              componentName: string
              maxScore: number
              weightPercentage: number
              earnedMarks: number
              allocatedMarks: number
              normalizedScore: number
              weightedScore: number
            }[] = []

            for (const component of subjectComponents) {
              const maxScore = Number(component.maxScore)
              const weightPercentage = Number(
                component.weightPercentage
              )
              const isObjective =
                component.templateComponent?.code === "Obj"

              let earnedMarks = 0
              let allocatedMarks = 0
              let normalizedScore = 0

              if (isObjective) {
                // CBT takes precedence for this learner only.
                const learnerCbtExams = component.exams.filter(
                  (exam) =>
                    exam.attempts.some(
                      (attempt) =>
                        attempt.studentId === student.id &&
                        attempt.result !== null
                    )
                )

                const hasCompleteCbtResult =
                  component.exams.length > 0 &&
                  learnerCbtExams.length === component.exams.length

                if (hasCompleteCbtResult) {
                  for (const exam of component.exams) {
                    const attempt = exam.attempts.find(
                      (item) => item.studentId === student.id
                    )

                    if (!attempt?.result) {
                      throw new Error(
                        `A CBT Objective result is missing for ${student.firstName} ${student.lastName} in "${exam.title}".`
                      )
                    }

                    earnedMarks += Number(attempt.result.score)
                    allocatedMarks += exam.totalMarks
                  }

                  normalizedScore =
                    allocatedMarks > 0
                      ? round2(
                          (earnedMarks / allocatedMarks) * maxScore
                        )
                      : 0
                } else {
                  // No CBT result for this learner: use manual fallback.
                  const manualExam = component.manualExams[0]

                  if (!manualExam) {
                    throw new Error(
                      `${student.firstName} ${student.lastName} has no Objective CBT result or manual fallback examination for ${subjectName}.`
                    )
                  }

                  const manualScore = manualExam.scores.find(
                    (score) => score.studentId === student.id
                  )

                  if (!manualScore) {
                    throw new Error(
                      `${student.firstName} ${student.lastName} has no manual Objective fallback score for ${subjectName}.`
                    )
                  }

                  earnedMarks = Number(manualScore.score)
                  allocatedMarks = manualExam.totalMarks

                  normalizedScore =
                    allocatedMarks > 0
                      ? round2(
                          (earnedMarks / allocatedMarks) * maxScore
                        )
                      : 0
                }
              } else {
                // All non-Objective components retain additive scoring.
                for (const exam of component.exams) {
                  const attempt = exam.attempts.find(
                    (item) => item.studentId === student.id
                  )

                  if (!attempt?.result) {
                    throw new Error(
                      `A CBT result is missing for ${student.firstName} ${student.lastName} in "${exam.title}".`
                    )
                  }

                  earnedMarks += Number(attempt.result.score)
                }

                for (const exam of component.manualExams) {
                  const score = exam.scores.find(
                    (item) => item.studentId === student.id
                  )

                  if (!score) {
                    throw new Error(
                      `A manual score is missing for ${student.firstName} ${student.lastName} in "${exam.title}".`
                    )
                  }

                  earnedMarks += Number(score.score)
                }

                allocatedMarks =
                  component.exams.reduce(
                    (total, exam) => total + exam.totalMarks,
                    0
                  ) +
                  component.manualExams.reduce(
                    (total, exam) => total + exam.totalMarks,
                    0
                  )

                normalizedScore =
                  allocatedMarks > 0
                    ? round2(
                        (earnedMarks / allocatedMarks) * maxScore
                      )
                    : 0
              }

              const weightedScore = round2(
                (normalizedScore / maxScore) * weightPercentage
              )

              subjectPercentage += weightedScore

              componentResults.push({
                assessmentComponentId: component.id,
                componentName: component.name,
                maxScore,
                weightPercentage,
                earnedMarks: round2(earnedMarks),
                allocatedMarks,
                normalizedScore,
                weightedScore,
              })
            }

            const percentage = round2(subjectPercentage)
            const grade = getGrade(percentage)

            studentScores.set(student.id, {
              percentage,
              grade: grade.grade,
              remark: grade.remark,
              components: componentResults,
            })
          }

          subjectData.set(subjectId, {
            subjectId,
            subjectName,
            studentScores,
          })
        }

        // Calculate subject statistics and positions.
        const subjectPositions = new Map<
          number,
          Map<number, number>
        >()

        for (const [subjectId, data] of subjectData) {
          const sorted = students
            .map((student) => ({
              id: student.id,
              score:
                data.studentScores.get(student.id)!.percentage,
            }))
            .sort((a, b) => b.score - a.score)

          const positions = new Map<number, number>()

          for (const student of students) {
            positions.set(
              student.id,
              getCompetitionPosition(sorted, student.id)!
            )
          }

          subjectPositions.set(subjectId, positions)
        }

        const subjectStatistics = new Map<
          number,
          {
            highest: number
            lowest: number
            average: number
          }
        >()

        for (const [subjectId, data] of subjectData) {
          const scores = students.map(
            (student) =>
              data.studentScores.get(student.id)!.percentage
          )

          subjectStatistics.set(subjectId, {
            highest: Math.max(...scores),
            lowest: Math.min(...scores),
            average: round2(
              scores.reduce((total, score) => total + score, 0) /
                scores.length
            ),
          })
        }

        // Calculate each learner's overall term average.
        const overallScores = students.map((student) => {
          const percentages = Array.from(subjectData.values()).map(
            (subject) =>
              subject.studentScores.get(student.id)!.percentage
          )

          const totalScore = round2(
            percentages.reduce((total, score) => total + score, 0)
          )

          const totalPossible = percentages.length * 100

          const averagePercentage = round2(
            totalPossible > 0
              ? (totalScore / totalPossible) * 100
              : 0
          )

          return {
            studentId: student.id,
            totalScore,
            totalPossible,
            averagePercentage,
          }
        })

        const sortedOverall = overallScores
          .map((result) => ({
            id: result.studentId,
            score: result.averagePercentage,
          }))
          .sort((a, b) => b.score - a.score)

        // Save all draft results. Existing draft children are replaced.
        for (const overall of overallScores) {
          const termResult = await tx.termResult.upsert({
            where: {
              studentId_sessionId_termId: {
                studentId: overall.studentId,
                sessionId: input.sessionId,
                termId: input.termId,
              },
            },
            create: {
              schoolId,
              studentId: overall.studentId,
              classId: input.classId,
              sessionId: input.sessionId,
              termId: input.termId,
              totalScore: overall.totalScore,
              totalPossible: overall.totalPossible,
              averagePercentage: overall.averagePercentage,
              position: getCompetitionPosition(
                sortedOverall,
                overall.studentId
              ),
              classPopulation: students.length,
              status: "DRAFT",
              calculatedAt: new Date(),
            },
            update: {
              totalScore: overall.totalScore,
              totalPossible: overall.totalPossible,
              averagePercentage: overall.averagePercentage,
              position: getCompetitionPosition(
                sortedOverall,
                overall.studentId
              ),
              classPopulation: students.length,
              calculatedAt: new Date(),
            },
          })

          // Remove previous draft subject results and their component rows.
          await tx.termSubjectResult.deleteMany({
            where: { termResultId: termResult.id },
          })

          for (const [subjectId, data] of subjectData) {
            const studentSubject =
              data.studentScores.get(overall.studentId)!

            const statistics = subjectStatistics.get(subjectId)!

            await tx.termSubjectResult.create({
              data: {
                termResultId: termResult.id,
                subjectId,
                totalScore: studentSubject.percentage,
                percentage: studentSubject.percentage,
                grade: studentSubject.grade,
                remark: studentSubject.remark,
                highestScore: statistics.highest,
                lowestScore: statistics.lowest,
                classAverage: statistics.average,
                position:
                  subjectPositions.get(subjectId)?.get(
                    overall.studentId
                  ) ?? null,
                componentResults: {
                  create: studentSubject.components.map(
                    (component) => ({
                      assessmentComponentId:
                        component.assessmentComponentId,
                      componentName: component.componentName,
                      maxScore: component.maxScore,
                      weightPercentage:
                        component.weightPercentage,
                      earnedMarks: component.earnedMarks,
                      allocatedMarks: component.allocatedMarks,
                      normalizedScore:
                        component.normalizedScore,
                      weightedScore: component.weightedScore,
                    })
                  ),
                },
              },
            })
          }
        }

        await tx.auditLog.create({
          data: {
            userId,
            schoolId,
            actorName: session.user.name ?? "School Administrator",
            actorRole: "SCHOOL_ADMIN",
            action: "CREATE",
            entity: "TERM_RESULT",
            entityId: `${input.classId}-${input.sessionId}-${input.termId}`,
            description:
              `Calculated draft term results for ${schoolClass.name}, ` +
              `${academicSession.name}, ${academicTerm.name}.`,
            metadata: {
              classId: input.classId,
              sessionId: input.sessionId,
              termId: input.termId,
              studentCount: students.length,
              subjectCount: subjectIds.length,
              componentCount: components.length,
            },
          },
        })

        return {
          studentCount: students.length,
          subjectCount: subjectIds.length,
          componentCount: components.length,
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 30000,
        timeout: 120000,
      }
    )

    revalidatePath("/dashboard/results")

    return {
      success: true,
      ...summary,
      message:
        `Draft term results calculated successfully for ` +
        `${summary.studentCount} students across ${summary.subjectCount} subjects.`,
    }
  } catch (error) {
    console.error("Calculate term results error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to calculate term results. Please try again.",
    }
  }
}

export async function recalculateExistingGrades() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return {
      success: false,
      message: "You are not authorised to perform this operation.",
    }
  }

  const schoolId = session.user.schoolId

  try {
    const gradingScales = await prisma.gradingScale.findMany({
      where: { schoolId },
      orderBy: { sortOrder: "asc" },
    })

    if (gradingScales.length === 0) {
      return {
        success: false,
        message: "No grading scale is configured for your school.",
      }
    }

    const results = await prisma.result.findMany({
      where: {
        attempt: {
          student: {
            schoolId,
          },
        },
      },
      select: {
        id: true,
        percentage: true,
        grade: true,
      },
    })

    if (results.length === 0) {
      return {
        success: true,
        updatedCount: 0,
        unchangedCount: 0,
        message: "There are no existing examination results to update.",
      }
    }

    const updates = new Map<string, number[]>()
    let unchangedCount = 0
    let unmatchedCount = 0

    for (const result of results) {
      const percentage = Number(
        Number(result.percentage).toFixed(2)
      )

      const matchingScales = gradingScales.filter((scale) => {
        const minimum = Number(scale.minPercentage)
        const maximum = Number(scale.maxPercentage)

        return percentage >= minimum && percentage <= maximum
      })

      if (matchingScales.length !== 1) {
        unmatchedCount++
        continue
      }

      const correctGrade = matchingScales[0].grade

      if (result.grade === correctGrade) {
        unchangedCount++
        continue
      }

      const existingIds = updates.get(correctGrade) ?? []
      existingIds.push(result.id)
      updates.set(correctGrade, existingIds)
    }

    if (unmatchedCount > 0) {
      return {
        success: false,
        message:
          `${unmatchedCount} result(s) could not be matched to exactly one grade. ` +
          "No records were changed. Check your school's grading configuration.",
      }
    }

    let updatedCount = 0

    await prisma.$transaction(
      async (tx) => {
        for (const [grade, resultIds] of updates.entries()) {
          const updateResult = await tx.result.updateMany({
            where: {
              id: { in: resultIds },
              attempt: {
                student: {
                  schoolId,
                },
              },
            },
            data: {
              grade,
            },
          })

          updatedCount += updateResult.count
        }
      },
      {
        maxWait: 30000,
        timeout: 120000,
      }
    )

    revalidatePath("/dashboard/results")

    return {
      success: true,
      updatedCount,
      unchangedCount,
      message:
        `Grade correction completed. ${updatedCount} result(s) corrected; ` +
        `${unchangedCount} result(s) already had the correct grade.`,
    }
  } catch (error) {
    console.error("Recalculate existing grades error:", error)

    return {
      success: false,
      message: "Unable to recalculate existing grades. Please try again.",
    }
  }
}
