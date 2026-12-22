
import Link from "next/link"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import { getCbtResults } from "@/lib/results/cbt-results"
import SubjectScoreGrid from "../subject-score-grid"
import SubjectAssessmentConfiguration from "./subject-assessment-configuration"
import type { ObjectiveExamMode } from "@/app/actions/subject-assessment-configuration"

type Source = "MANUAL" | "CBT" | "CBT_PENDING"

type ConfigurationPanelData = {
  objectiveExamMode: ObjectiveExamMode
  usesCbtObjective: boolean
  components: {
    id: number
    name: string
    code: string | null
    isActive: boolean
    maxScore: number
    weightPercentage: number
  }[]
}

type Props = {
  searchParams: Promise<{ classId?: string; subjectId?: string }>
}

type GridData = {
  components: {
    id: number
    name: string
    maxScore: number
    weightPercentage: number
    source: Source
  }[]
  learners: {
    id: number
    name: string
    admissionNo: string | null
    scores: Record<number, number | null>
    sources: Record<number, Source>
  }[]
}

export default async function SubjectScoreEntryPage({
  searchParams,
}: Props) {
  const params = await searchParams
  const session = await auth()
  const role = session?.user?.role
  const schoolId = Number(session?.user?.schoolId)
  const userId = Number(session?.user?.id)

  if (
    !session?.user ||
    !["SCHOOL_ADMIN", "TEACHER"].includes(role ?? "") ||
    !Number.isInteger(schoolId) ||
    schoolId <= 0
  ) {
    redirect("/dashboard")
  }

  const [currentSession, currentTerm] = await Promise.all([
    prisma.academicSession.findFirst({
      where: { schoolId, isCurrent: true },
      select: { id: true, name: true },
    }),
    prisma.academicTerm.findFirst({
      where: {
        schoolId,
        isCurrent: true,
        session: { isCurrent: true },
      },
      select: { id: true, name: true, sessionId: true },
    }),
  ])

  const classes =
    role === "SCHOOL_ADMIN"
      ? await prisma.class.findMany({
          where: { schoolId },
          select: { id: true, name: true, level: true },
          orderBy: [{ level: "asc" }, { name: "asc" }],
        })
      : await prisma.teacherAssignment
          .findMany({
            where: {
              teacherId: userId,
              class: { schoolId },
              subject: { schoolId },
            },
            select: {
              class: {
                select: { id: true, name: true, level: true },
              },
            },
            distinct: ["classId"],
          })
          .then((items) => items.map((item) => item.class))

  const classId = Number(params.classId)

  const selectedClass =
    Number.isInteger(classId) && classId > 0
      ? (classes.find((item) => item.id === classId) ?? null)
      : null


  const subjects = selectedClass
    ? await prisma.teacherAssignment
        .findMany({
          where: {
            classId: selectedClass.id,
            class: { schoolId },
            subject: { schoolId },
            ...(role === "TEACHER" ? { teacherId: userId } : {}),
          },
          select: {
            subject: {
              select: { id: true, name: true },
            },
          },
          distinct: ["subjectId"],
        })
        .then((items) =>
          items
            .map((item) => item.subject)
            .sort((a, b) => a.name.localeCompare(b.name))
        )
    : []


  const subjectId = Number(params.subjectId)

  const selectedSubject =
    Number.isInteger(subjectId) && subjectId > 0
      ? (subjects.find((item) => item.id === subjectId) ?? null)
      : null

  const academicReady = Boolean(
    currentSession &&
      currentTerm &&
      currentSession.id === currentTerm.sessionId
  )

  let grid: GridData | null = null
  let configurationPanel: ConfigurationPanelData | null = null

  if (
    selectedClass &&
    selectedSubject &&
    currentSession &&
    currentTerm &&
    academicReady
  ) {
    const [learners, configuration, allComponents] = await Promise.all([
      prisma.student.findMany({
        where: {
          schoolId,
          classId: selectedClass.id,
          isArchived: false,
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          admissionNo: true,
        },
        orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
      }),

      prisma.subjectAssessmentConfiguration.findUnique({
        where: {
          schoolId_classId_subjectId_sessionId_termId: {
            schoolId,
            classId: selectedClass.id,
            subjectId: selectedSubject.id,
            sessionId: currentSession.id,
            termId: currentTerm.id,
          },
        },
        select: {
          objectiveExamMode: true,
          usesCbtObjective: true,
        },
      }),

      prisma.assessmentComponent.findMany({
        where: {
          schoolId,
          classId: selectedClass.id,
          subjectId: selectedSubject.id,
          sessionId: currentSession.id,
          termId: currentTerm.id,
        },
        select: {
          id: true,
          name: true,
          maxScore: true,
          weightPercentage: true,
          isActive: true,
          templateComponent: {
            select: { code: true },
          },
        },
        orderBy: { sortOrder: "asc" },
      }),
    ])

    const objectiveMode: ObjectiveExamMode =
      configuration?.objectiveExamMode ?? "MANUAL"

    const objectiveUsesCbt =
      objectiveMode === "CBT" ||
      (objectiveMode === "CUSTOM" &&
        (configuration?.usesCbtObjective ?? false))

    // The configuration panel receives active and inactive components.
    configurationPanel = {
      objectiveExamMode: objectiveMode,
      usesCbtObjective: configuration?.usesCbtObjective ?? false,
      components: allComponents.map((component) => ({
        id: component.id,
        name: component.name,
        code: component.templateComponent?.code ?? null,
        isActive: component.isActive,
        maxScore: Number(component.maxScore),
        weightPercentage: Number(component.weightPercentage),
      })),
    }

    // Only active components participate in score entry.
    const components = allComponents.filter(
      (component) => component.isActive
    )

    const savedScores =
      learners.length > 0 && components.length > 0
        ? await prisma.learnerAssessmentScore.findMany({
            where: {
              schoolId,
              classId: selectedClass.id,
              subjectId: selectedSubject.id,
              sessionId: currentSession.id,
              termId: currentTerm.id,
              studentId: {
                in: learners.map((learner) => learner.id),
              },
              assessmentComponentId: {
                in: components.map((component) => component.id),
              },
            },
            select: {
              studentId: true,
              assessmentComponentId: true,
              score: true,
            },
          })
        : []

    const scoreMap = new Map<string, number>(
      savedScores.map((item) => [
        `${item.studentId}:${item.assessmentComponentId}`,
        Number(item.score),
      ])
    )

    const objective = components.find(
      (item) => item.templateComponent?.code === "Obj"
    )

    const cbtScores = new Map<number, number>()

    if (objectiveUsesCbt && objective && learners.length > 0) {
      const exams = await prisma.exam.findMany({
        where: {
          assessmentComponentId: objective.id,
          classId: selectedClass.id,
          subjectId: selectedSubject.id,
          session: currentSession.name,
          term: currentTerm.name,
          class: { schoolId },
        },
        select: {
          id: true,
          totalMarks: true,
        },
      })


if (exams.length > 0) {
  const results = await getCbtResults({
    attempt: {
      studentId: {
        in: learners.map((learner) => learner.id),
      },
      student: {
        schoolId,
        classId: selectedClass.id,
      },
      exam: {
        classId: selectedClass.id,
        subjectId: selectedSubject.id,
        class: { schoolId },
      },
    },
  })

  // Only submitted CBT results count.
  const submittedResults = results.filter(
    (result) =>
      result.attempt.status === "SUBMITTED" &&
      result.attempt.submittedAt !== null
  )

  // Ignore examinations with no submitted results.
  const resultBearingExamIds = new Set(
    submittedResults.map((result) => result.attempt.exam.id)
  )

  const applicableExams = exams.filter((exam) =>
    resultBearingExamIds.has(exam.id)
  )

  const resultByLearner = new Map<number, Map<number, number>>()

  for (const result of submittedResults) {
    const examId = result.attempt.exam.id

    if (!resultBearingExamIds.has(examId)) continue

    const studentId = result.attempt.student.id

    const perLearner =
      resultByLearner.get(studentId) ?? new Map<number, number>()

    if (!perLearner.has(examId)) {
      perLearner.set(examId, result.score)
    }

    resultByLearner.set(studentId, perLearner)
  }

  for (const learner of learners) {
    if (applicableExams.length === 0) continue

    const learnerResults = resultByLearner.get(learner.id)

    if (
      !learnerResults ||
      applicableExams.some((exam) => !learnerResults.has(exam.id))
    ) {
      continue
    }

    const earned = applicableExams.reduce(
      (sum, exam) => sum + (learnerResults.get(exam.id) ?? 0),
      0
    )

    const possible = applicableExams.reduce(
      (sum, exam) => sum + exam.totalMarks,
      0
    )

    const validScores = applicableExams.every((exam) => {
      const score = learnerResults.get(exam.id)

      return (
        score !== undefined &&
        score >= 0 &&
        score <= exam.totalMarks
      )
    })

    if (
      possible > 0 &&
      validScores &&
      earned >= 0 &&
      earned <= possible
    ) {
      cbtScores.set(
        learner.id,
        Number(
          ((earned / possible) * Number(objective.maxScore)).toFixed(2)
        )
      )
    }
  }
}

    }

    grid = {
      components: components.map((component) => {
        const isObjective = component.templateComponent?.code === "Obj"

        const source: Source =
          isObjective && objectiveUsesCbt ? "CBT_PENDING" : "MANUAL"

        return {
          id: component.id,
          name: component.name,
          maxScore: Number(component.maxScore),
          weightPercentage: Number(component.weightPercentage),
          source,
        }
      }),

      learners: learners.map((learner) => {
        const scores: Record<number, number | null> = {}
        const sources: Record<number, Source> = {}

        for (const component of components) {
          const isObjective = component.templateComponent?.code === "Obj"

          if (isObjective && objectiveUsesCbt) {
            const cbtScore = cbtScores.get(learner.id)

            if (cbtScore !== undefined) {
              // A valid submitted CBT result always takes priority.
              scores[component.id] = cbtScore
              sources[component.id] = "CBT"
            } else {
              // Preserve any previously saved manual fallback score.
              scores[component.id] =
                scoreMap.get(`${learner.id}:${component.id}`) ?? null

              sources[component.id] = "CBT_PENDING"
            }
          } else {
            scores[component.id] =
              scoreMap.get(`${learner.id}:${component.id}`) ?? null

            sources[component.id] = "MANUAL"
          }
        }

        return {
          id: learner.id,
          name: `${learner.firstName} ${learner.lastName}`,
          admissionNo: learner.admissionNo,
          scores,
          sources,
        }
      }),
    }
  }

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6">
      <div>
        <Link
          href="/dashboard/results/score-entry"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Learner-first score entry
        </Link>

        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">
          Subject-by-Subject Score Entry
        </h1>

        <p className="mt-2 text-sm text-muted-foreground">
          Select a class and subject, then enter scores for the whole class in
          one grid.
        </p>
      </div>

      <section className="rounded-xl border bg-card p-4 sm:p-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Current academic period</h2>

          <span className="text-sm text-muted-foreground">
            {currentSession?.name ?? "Session not set"} ·{" "}
            {currentTerm?.name ?? "Term not set"}
          </span>
        </div>

        {!academicReady && (
          <p className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            Configure the current academic session and term before entering
            scores.
          </p>
        )}

        <form
          method="GET"
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        >
          <div className="space-y-1.5">
            <label htmlFor="classId" className="text-sm font-medium">
              Class
            </label>

            <select
              id="classId"
              name="classId"
              defaultValue={selectedClass?.id ?? ""}
              required
              className="h-11 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="" disabled>
                Select class
              </option>

              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} — {item.level}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="subjectId" className="text-sm font-medium">
              Subject
            </label>

            <select
              id="subjectId"
              name="subjectId"
              defaultValue={selectedSubject?.id ?? ""}
              required
              disabled={!selectedClass}
              className="h-11 w-full rounded-md border bg-background px-3 text-sm disabled:opacity-50"
            >
              <option value="" disabled>
                Select subject
              </option>

              {subjects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="h-11 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground"
          >
            Load score grid
          </button>
        </form>

        {selectedClass && subjects.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            No subjects are assigned to this class for your account.
          </p>
        )}
      </section>

      {selectedClass &&
        selectedSubject &&
        currentSession &&
        currentTerm &&
        academicReady &&
        configurationPanel && (
          <SubjectAssessmentConfiguration
            classId={selectedClass.id}
            subjectId={selectedSubject.id}
            sessionId={currentSession.id}
            termId={currentTerm.id}
            objectiveExamMode={configurationPanel.objectiveExamMode}
            usesCbtObjective={configurationPanel.usesCbtObjective}
            components={configurationPanel.components}
          />
        )}

      {selectedClass &&
        selectedSubject &&
        grid &&
        grid.components.length > 0 &&
        grid.learners.length > 0 && (
          <SubjectScoreGrid
            classId={selectedClass.id}
            subjectId={selectedSubject.id}
            className={selectedClass.name}
            subjectName={selectedSubject.name}
            components={grid.components}
            learners={grid.learners}
          />
        )}

      {selectedClass &&
        selectedSubject &&
        grid &&
        grid.components.length === 0 && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
            No active assessment components are configured for this subject and
            term.
          </p>
        )}

      {selectedClass &&
        selectedSubject &&
        grid &&
        grid.learners.length === 0 && (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">
            No active learners are registered in this class.
          </p>
        )}
    </main>
  )
}
