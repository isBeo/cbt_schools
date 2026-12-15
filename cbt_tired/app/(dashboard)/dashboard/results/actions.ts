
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
              where: { id: input.classId, schoolId },
              select: { id: true, name: true },
            }),
            tx.academicSession.findFirst({
              where: { id: input.sessionId, schoolId },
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
          orderBy: { id: "asc" },
        })

        if (students.length === 0) {
          throw new Error(
            "This class has no registered students. Term results cannot be calculated."
          )
        }

        // The registered class curriculum is the source of truth for
        // subjects included in official results. Teacher assignments govern
        // teaching access, not whether a subject belongs to the class.
        const classSubjects = await tx.classSubject.findMany({
          where: {
            schoolId,
            classId: input.classId,
            subject: {
              is: { schoolId },
            },
          },
          select: {
            subjectId: true,
            subject: {
              select: { name: true },
            },
          },
          orderBy: {
            subject: { name: "asc" },
          },
        })

        if (classSubjects.length === 0) {
          throw new Error(
            "No subjects are registered for this class. Add the class subjects before calculating term results."
          )
        }

        const subjectIds = classSubjects.map(
          (item) => item.subjectId
        )

        const [gradingScales, configurations, allComponents] =
          await Promise.all([
            tx.gradingScale.findMany({
              where: { schoolId },
              orderBy: { sortOrder: "asc" },
            }),

            tx.subjectAssessmentConfiguration.findMany({
              where: {
                schoolId,
                classId: input.classId,
                sessionId: input.sessionId,
                termId: input.termId,
                subjectId: { in: subjectIds },
              },
            }),

            tx.assessmentComponent.findMany({
              where: {
                schoolId,
                classId: input.classId,
                sessionId: input.sessionId,
                termId: input.termId,
                subjectId: { in: subjectIds },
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
                  select: { code: true },
                },
                exams: {
                  select: {
                    id: true,
                    title: true,
                    classId: true,
                    subjectId: true,
                    totalMarks: true,
                    status: true,
                    questions: {
                      select: { questionType: true },
                    },
                    attempts: {
                      where: {
                        studentId: {
                          in: students.map((student) => student.id),
                        },
                      },
                      select: {
                        studentId: true,
                        attemptNumber: true,
                        status: true,
                        submittedAt: true,
                        result: {
                          select: { score: true },
                        },
                      },
                    },
                  },
                },
              },
              orderBy: [
                { subjectId: "asc" },
                { sortOrder: "asc" },
              ],
            }),
          ])

        if (gradingScales.length === 0) {
          throw new Error(
            "Your school has no grading scale. Configure grading before calculating results."
          )
        }

        const configurationBySubject = new Map(
          configurations.map((configuration) => [
            configuration.subjectId,
            configuration,
          ])
        )

        const allComponentsBySubject = new Map<
          number,
          typeof allComponents
        >()

        for (const component of allComponents) {
          const current =
            allComponentsBySubject.get(component.subjectId) ?? []

          current.push(component)
          allComponentsBySubject.set(
            component.subjectId,
            current
          )
        }

        const requiredBaseComponents = [
          {
            code: "FIRST_TEST",
            name: "1st Test",
            maxScore: 10,
            weight: 10,
          },
          {
            code: "SECOND_TEST",
            name: "2nd Test",
            maxScore: 15,
            weight: 15,
          },
          {
            code: "ASSIGNMENT",
            name: "Assignment",
            maxScore: 5,
            weight: 5,
          },
          {
            code: "CLASS_ACTIVITIES",
            name: "Class Activities",
            maxScore: 10,
            weight: 10,
          },
        ] as const

        type Component = (typeof allComponents)[number]

        const componentsBySubject = new Map<
          number,
          Component[]
        >()

        const objectiveModeBySubject = new Map<
          number,
          "CBT" | "MANUAL" | "NONE" | "CUSTOM"
        >()

        for (const subjectId of subjectIds) {
          const subjectComponents =
            allComponentsBySubject.get(subjectId) ?? []

          const subjectName =
            classSubjects.find(
              (item) => item.subjectId === subjectId
            )?.subject.name ?? `Subject ${subjectId}`

          const configuration =
            configurationBySubject.get(subjectId)

          if (!configuration) {
            throw new Error(
              `${subjectName}: no Subject Assessment Configuration exists for this class, session and term. Configure the Objective mode first.`
            )
          }

          const mode = configuration.objectiveExamMode

          if (
            mode !== "CBT" &&
            mode !== "MANUAL" &&
            mode !== "NONE" &&
            mode !== "CUSTOM"
          ) {
            throw new Error(
              `${subjectName}: the Objective mode "${mode}" is not supported by Results Compilation V1. Use CBT, MANUAL or NONE.`
            )
          }

          const hasTheory = configuration.hasTheory;
          const usesCbtObjective = configuration.usesCbtObjective;

          objectiveModeBySubject.set(subjectId, mode);

          const activeComponents = subjectComponents.filter(
            (component) => component.isActive
          );

          if (mode === "CUSTOM") {
            if (activeComponents.length === 0) {
              throw new Error(`${subjectName}: custom assessment has no active components.`);
            }

            for (const component of activeComponents) {
              const maximum = Number(component.maxScore);
              const weight = Number(component.weightPercentage);

              if (
                !Number.isFinite(maximum) ||
                maximum <= 0 ||
                !Number.isFinite(weight) ||
                weight <= 0 ||
                weight > 100
              ) {
                throw new Error(
                  `${subjectName}: active component "${component.name}" must have a positive maximum score and a weight between 0 and 100%.`
                );
              }
            }

            const customWeight = activeComponents.reduce(
              (total, component) =>
                total + Number(component.weightPercentage),
              0
            );

            if (Math.abs(customWeight - 100) > 0.01) {
              throw new Error(
                `${subjectName}: custom active component weights total ${round2(customWeight)}%, not 100%.`
              );
            }

            if (usesCbtObjective) {
              const objectiveComponents = activeComponents.filter(
                (component) => component.templateComponent?.code === "Obj"
              );

              if (objectiveComponents.length !== 1) {
                throw new Error(
                  `${subjectName}: CBT Objective is enabled for this custom assessment, but exactly one active Objective component is required.`
                );
              }

              const objectiveExams = objectiveComponents[0].exams;

              if (objectiveExams.length === 0) {
                throw new Error(
                  `${subjectName}: CBT Objective mode requires at least one CBT examination linked to the Objective component.`
                );
              }

              for (const exam of objectiveExams) {
                if (
                  exam.classId !== input.classId ||
                  exam.subjectId !== subjectId
                ) {
                  throw new Error(
                    `CBT examination "${exam.title}" does not belong to the configured class and subject.`
                  );
                }

                if (exam.status !== "CLOSED") {
                  throw new Error(
                    `CBT examination "${exam.title}" must be closed before term results can be calculated.`
                  );
                }

                if (
                  exam.questions.length === 0 ||
                  !exam.questions.every(
                    (question) => question.questionType === "OBJECTIVE"
                  )
                ) {
                  throw new Error(
                    `CBT examination "${exam.title}" contains non-objective or missing questions.`
                  );
                }

                const examMaximum = Number(exam.totalMarks);

                if (!Number.isFinite(examMaximum) || examMaximum <= 0) {
                  throw new Error(
                    `CBT examination "${exam.title}" has an invalid mark allocation.`
                  );
                }
              }
            }
          } else {
            if (mode === "NONE" && !hasTheory) {
              throw new Error(
                `${subjectName}: NONE Objective mode requires Theory. Without Objective or Theory, the assessment would total only 40 marks.`
              );
            }

            const objectiveComponents = subjectComponents.filter(
              (component) => component.templateComponent?.code === "Obj"
            );

            if (objectiveComponents.length !== 1) {
              throw new Error(
                `${subjectName}: expected exactly one Objective component record, but found ${objectiveComponents.length}.`
              );
            }

            const objectiveComponent = objectiveComponents[0];

            const theoryComponents = subjectComponents.filter(
              (component) => component.templateComponent?.code === "Theory"
            );

            if (theoryComponents.length !== 1) {
              throw new Error(
                `${subjectName}: expected exactly one Theory component record, but found ${theoryComponents.length}.`
              );
            }

            const theoryComponent = theoryComponents[0];

            const expectedObjectiveMarks =
              mode === "NONE" ? 0 : hasTheory ? 20 : 60;

            const expectedTheoryMarks =
              !hasTheory ? 0 : mode === "NONE" ? 60 : 40;

            if (mode === "NONE") {
              if (
                objectiveComponent.isActive ||
                Number(objectiveComponent.maxScore) !== 0 ||
                Number(objectiveComponent.weightPercentage) !== 0
              ) {
                throw new Error(
                  `${subjectName}: in NONE mode, Objective must be inactive with 0 marks and 0% weight.`
                );
              }
            } else if (
              !objectiveComponent.isActive ||
              Number(objectiveComponent.maxScore) !== expectedObjectiveMarks ||
              Number(objectiveComponent.weightPercentage) !== expectedObjectiveMarks
            ) {
              throw new Error(
                `${subjectName}: Objective must be active with ${expectedObjectiveMarks} marks and ${expectedObjectiveMarks}% weight for ${mode} mode with ${hasTheory ? "Theory" : "no Theory"}.`
              );
            }

            if (hasTheory) {
              if (
                !theoryComponent.isActive ||
                Number(theoryComponent.maxScore) !== expectedTheoryMarks ||
                Number(theoryComponent.weightPercentage) !== expectedTheoryMarks
              ) {
                throw new Error(
                  `${subjectName}: Theory must be active with ${expectedTheoryMarks} marks and ${expectedTheoryMarks}% weight.`
                );
              }
            } else if (
              theoryComponent.isActive ||
              Number(theoryComponent.maxScore) !== 0 ||
              Number(theoryComponent.weightPercentage) !== 0
            ) {
              throw new Error(
                `${subjectName}: when Theory is not applicable, its component must be inactive with 0 marks and 0% weight.`
              );
            }

            const expectedComponents = [
              ...requiredBaseComponents,
              ...(mode === "NONE"
                ? []
                : [{
                    code: "Obj",
                    name: "Objective",
                    maxScore: expectedObjectiveMarks,
                    weight: expectedObjectiveMarks,
                  }]),
              ...(hasTheory
                ? [{
                    code: "Theory",
                    name: "Theory",
                    maxScore: expectedTheoryMarks,
                    weight: expectedTheoryMarks,
                  }]
                : []),
            ];

            if (activeComponents.length !== expectedComponents.length) {
              throw new Error(
                `${subjectName}: expected ${expectedComponents.length} active assessment components for ${mode} mode with ${hasTheory ? "Theory" : "no Theory"}, but found ${activeComponents.length}.`
              );
            }

            for (const expected of expectedComponents) {
              const matches = activeComponents.filter(
                (component) => component.templateComponent?.code === expected.code
              );

              if (matches.length !== 1) {
                throw new Error(
                  `${subjectName}: expected exactly one active "${expected.name}" component, but found ${matches.length}.`
                );
              }

              const component = matches[0];
              const maximum = Number(component.maxScore);
              const weight = Number(component.weightPercentage);

              if (
                !Number.isFinite(maximum) ||
                !Number.isFinite(weight) ||
                maximum !== expected.maxScore ||
                weight !== expected.weight
              ) {
                throw new Error(
                  `${subjectName}: "${expected.name}" must have a maximum score of ${expected.maxScore} and a weight of ${expected.weight}%.`
                );
              }
            }

            const expectedCodes = new Set(
              expectedComponents.map((item) => item.code)
            );

            const unexpected = activeComponents.find(
              (component) =>
                !component.templateComponent?.code ||
                !expectedCodes.has(component.templateComponent.code)
            );

            if (unexpected) {
              throw new Error(
                `${subjectName}: unexpected active assessment component "${unexpected.name}" was found.`
              );
            }

            const totalWeight = round2(
              activeComponents.reduce(
                (total, component) => total + Number(component.weightPercentage),
                0
              )
            );

            if (totalWeight !== 100) {
              throw new Error(
                `${subjectName}: active component weights total ${totalWeight}%, not 100%.`
              );
            }

            if (mode === "CBT") {
              const objectiveExams = objectiveComponent.exams;

              if (objectiveExams.length === 0) {
                throw new Error(
                  `${subjectName}: CBT Objective mode requires at least one CBT examination linked to the Objective component.`
                );
              }

              for (const exam of objectiveExams) {
                if (
                  exam.classId !== input.classId ||
                  exam.subjectId !== subjectId
                ) {
                  throw new Error(
                    `CBT examination "${exam.title}" does not belong to the configured class and subject.`
                  );
                }

                if (exam.status !== "CLOSED") {
                  throw new Error(
                    `CBT examination "${exam.title}" must be closed before term results can be calculated.`
                  );
                }

                if (
                  exam.questions.length === 0 ||
                  !exam.questions.every(
                    (question) => question.questionType === "OBJECTIVE"
                  )
                ) {
                  throw new Error(
                    `CBT examination "${exam.title}" contains non-objective or missing questions.`
                  );
                }

                const examMaximum = Number(exam.totalMarks);

                if (!Number.isFinite(examMaximum) || examMaximum <= 0) {
                  throw new Error(
                    `CBT examination "${exam.title}" has an invalid mark allocation.`
                  );
                }
              }
            }
          }

          componentsBySubject.set(
            subjectId,
            activeComponents
          )
        }

        const activeComponentIds = Array.from(
          componentsBySubject.values()
        ).flatMap((items) =>
          items.map((component) => component.id)
        )

        const componentById = new Map(
          allComponents.map((component) => [
            component.id,
            component,
          ])
        )

        const learnerScores =
          await tx.learnerAssessmentScore.findMany({
            where: {
              schoolId,
              classId: input.classId,
              sessionId: input.sessionId,
              termId: input.termId,
              subjectId: { in: subjectIds },
              studentId: {
                in: students.map((student) => student.id),
              },
              assessmentComponentId: {
                in: activeComponentIds,
              },
            },
            select: {
              studentId: true,
              subjectId: true,
              assessmentComponentId: true,
              score: true,
            },
          })

        const scoreByStudentAndComponent = new Map<
          string,
          number
        >()

        for (const score of learnerScores) {
          const component = componentById.get(
            score.assessmentComponentId
          )

          if (
            !component ||
            component.subjectId !== score.subjectId ||
            component.classId !== input.classId ||
            component.sessionId !== input.sessionId ||
            component.termId !== input.termId ||
            component.schoolId !== schoolId
          ) {
            throw new Error(
              "A learner assessment score is linked to an inconsistent class, subject, session or term. Resolve the affected score records before calculating results."
            )
          }

          const key =
            `${score.studentId}:${score.assessmentComponentId}`

          if (scoreByStudentAndComponent.has(key)) {
            throw new Error(
              "Duplicate learner assessment score records were found. Resolve the duplicate records before calculating results."
            )
          }

          scoreByStudentAndComponent.set(
            key,
            Number(score.score)
          )
        }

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

        // Validate every learner's required scores before result calculation.
        // This gives administrators one completion report instead of stopping
        // at the first missing component. No result records are written here.
        const scoreCompletionIssues: string[] = []

        for (const subjectId of subjectIds) {
          const subjectComponents =
            componentsBySubject.get(subjectId) ?? []

          const subjectName =
            classSubjects.find(
              (item) => item.subjectId === subjectId
            )?.subject.name ?? `Subject ${subjectId}`

          const mode = objectiveModeBySubject.get(subjectId)!
          const usesCbtObjective =
            configurationBySubject.get(subjectId)?.usesCbtObjective ?? false

          for (const student of students) {
            const learnerName =
              `${student.firstName} ${student.lastName}`

            for (const component of subjectComponents) {
              const code = component.templateComponent?.code
              const isCbtObjective =
                code === "Obj" &&
                (mode === "CBT" ||
                  (mode === "CUSTOM" && usesCbtObjective))

              if (isCbtObjective) {
                for (const exam of component.exams) {
                  const attempt = exam.attempts
                    .filter(
                      (item) =>
                        item.studentId === student.id &&
                        item.submittedAt !== null &&
                        (item.status === "SUBMITTED" || item.status === "GRADED") &&
                        item.result !== null
                    )
                    .sort((a, b) => b.attemptNumber - a.attemptNumber)[0]

                  if (
                    !attempt ||
                    !attempt.submittedAt ||
                    (attempt.status !== "SUBMITTED" &&
                      attempt.status !== "GRADED") ||
                    !attempt.result
                  ) {
                    scoreCompletionIssues.push(
                      `${learnerName} — ${subjectName} — CBT Objective: no valid submitted result for "${exam.title}".`
                    )
                    continue
                  }

                  const examScore = Number(attempt.result.score)
                  const examMaximum = Number(exam.totalMarks)

                  if (
                    !Number.isFinite(examScore) ||
                    !Number.isFinite(examMaximum) ||
                    examMaximum <= 0 ||
                    examScore < 0 ||
                    examScore > examMaximum
                  ) {
                    scoreCompletionIssues.push(
                      `${learnerName} — ${subjectName} — CBT Objective: invalid score for "${exam.title}" (expected 0 to ${examMaximum}).`
                    )
                  }
                }

                continue
              }

              const savedScore = scoreByStudentAndComponent.get(
                `${student.id}:${component.id}`
              )
              const maximum = Number(component.maxScore)

              if (savedScore === undefined) {
                scoreCompletionIssues.push(
                  `${learnerName} — ${subjectName} — ${component.name}: score not entered (maximum ${maximum}).`
                )
              } else if (
                !Number.isFinite(savedScore) ||
                savedScore < 0 ||
                savedScore > maximum
              ) {
                scoreCompletionIssues.push(
                  `${learnerName} — ${subjectName} — ${component.name}: invalid score ${savedScore} (allowed 0 to ${maximum}).`
                )
              }
            }
          }
        }

        if (scoreCompletionIssues.length > 0) {
          const displayedIssues = scoreCompletionIssues.slice(0, 30)
          const remainingCount =
            scoreCompletionIssues.length - displayedIssues.length

          throw new Error(
            `Results were not calculated. ${scoreCompletionIssues.length} required score issue(s) need attention:\n\n` +
            displayedIssues.map((issue, index) => `${index + 1}. ${issue}`).join("\n") +
            (remainingCount > 0
              ? `\n\n…and ${remainingCount} more issue(s).`
              : "") +
            "\n\nComplete the listed scores in Learner Score Entry, then calculate again."
          )
        }

        const existingResults = await tx.termResult.findMany({
          where: {
            schoolId,
            studentId: {
              in: students.map((student) => student.id),
            },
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

        for (const subjectId of subjectIds) {
          const subjectComponents =
            componentsBySubject.get(subjectId)!

          const subjectName =
            subjectComponents[0].subject.name

          const mode = objectiveModeBySubject.get(subjectId)!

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
              const code =
                component.templateComponent?.code

              const maxScore = Number(component.maxScore)
              const weightPercentage = Number(
                component.weightPercentage
              )

              let earnedMarks = 0

              // CBT Objective scores come only from submitted CBT results.
              // Normalize the combined raw CBT score to the configured
              // Objective maximum (20 or 60 marks).
              if (code === "Obj" && (mode === "CBT" || (mode === "CUSTOM" && configurationBySubject.get(subjectId)?.usesCbtObjective))) {
                let rawEarnedMarks = 0
                let rawMaximumMarks = 0

                for (const exam of component.exams) {
                  const attempt = exam.attempts
                    .filter(
                      (item) =>
                        item.studentId === student.id &&
                        item.submittedAt !== null &&
                        (item.status === "SUBMITTED" || item.status === "GRADED") &&
                        item.result !== null
                    )
                    .sort((a, b) => b.attemptNumber - a.attemptNumber)[0]

                  if (
                    !attempt ||
                    !attempt.submittedAt ||
                    (attempt.status !== "SUBMITTED" &&
                      attempt.status !== "GRADED") ||
                    !attempt.result
                  ) {
                    throw new Error(
                      `${student.firstName} ${student.lastName} has no valid submitted CBT Objective result for "${exam.title}" in ${subjectName}.`
                    )
                  }

                  const examScore = Number(attempt.result.score)
                  const examMaximum = Number(exam.totalMarks)

                  if (
                    !Number.isFinite(examScore) ||
                    !Number.isFinite(examMaximum) ||
                    examMaximum <= 0 ||
                    examScore < 0 ||
                    examScore > examMaximum
                  ) {
                    throw new Error(
                      `${student.firstName} ${student.lastName} has an invalid CBT score for "${exam.title}".`
                    )
                  }

                  rawEarnedMarks += examScore
                  rawMaximumMarks += examMaximum
                }

                if (rawMaximumMarks <= 0) {
                  throw new Error(
                    `${subjectName}: no valid CBT Objective examination maximum was found.`
                  )
                }

                earnedMarks = round2(
                  (rawEarnedMarks / rawMaximumMarks) * maxScore
                )
              } else {
                // MANUAL Objective, Theory and the four fixed components
                // use the new LearnerAssessmentScore workflow.
                const key =
                  `${student.id}:${component.id}`

                const savedScore =
                  scoreByStudentAndComponent.get(key)

                if (savedScore === undefined) {
                  throw new Error(
                    `${student.firstName} ${student.lastName} is missing a saved "${component.name}" score for ${subjectName}. Enter the score through the learner score-entry workflow before calculating results.`
                  )
                }

                if (
                  !Number.isFinite(savedScore) ||
                  savedScore < 0 ||
                  savedScore > maxScore
                ) {
                  throw new Error(
                    `${student.firstName} ${student.lastName} has an invalid "${component.name}" score for ${subjectName}. The score must be between 0 and ${maxScore}.`
                  )
                }

                earnedMarks = savedScore
              }

              const allocatedMarks = maxScore
              const normalizedScore = round2(earnedMarks)

              // Keep full precision while summing component contributions.
              // Round only the displayed/stored component value and final subject
              // percentage, avoiding cumulative rounding drift across custom components.
              const weightedContribution =
                (earnedMarks / maxScore) * weightPercentage
              const weightedScore = round2(weightedContribution)

              subjectPercentage += weightedContribution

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
              scores.reduce(
                (total, score) => total + score,
                0
              ) / scores.length
            ),
          })
        }

        const overallScores = students.map((student) => {
          const percentages = Array.from(
            subjectData.values()
          ).map(
            (subject) =>
              subject.studentScores.get(student.id)!.percentage
          )

          const totalScore = round2(
            percentages.reduce(
              (total, score) => total + score,
              0
            )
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

          await tx.termSubjectResult.deleteMany({
            where: { termResultId: termResult.id },
          })

          for (const [subjectId, data] of subjectData) {
            const studentSubject =
              data.studentScores.get(overall.studentId)!

            const statistics =
              subjectStatistics.get(subjectId)!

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
            actorName:
              session.user.name ?? "School Administrator",
            actorRole: "SCHOOL_ADMIN",
            action: "CREATE",
            entity: "TERM_RESULT",
            entityId:
              `${input.classId}-${input.sessionId}-${input.termId}`,
            description:
              `Calculated draft term results for ${schoolClass.name}, ` +
              `${academicSession.name}, ${academicTerm.name}.`,
            metadata: {
              classId: input.classId,
              sessionId: input.sessionId,
              termId: input.termId,
              studentCount: students.length,
              subjectCount: subjectIds.length,
              componentCount: activeComponentIds.length,
            },
          },
        })

        return {
          studentCount: students.length,
          subjectCount: subjectIds.length,
          componentCount: activeComponentIds.length,
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 15000,
        timeout: 30000,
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
