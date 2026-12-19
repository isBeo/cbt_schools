import ObjectiveConfigurationControl from "./components/objective-configuration-control"
import Link from "next/link"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getCbtResults } from "@/lib/results/cbt-results"
import LearnerScoreForm from "./components/learner-score-form"
import type { ObjectiveExamMode } from "@/app/actions/subject-assessment-configuration"

type ScoreEntryPageProps = {
  searchParams: Promise<{
    classId?: string
    learnerId?: string
    subjectId?: string
  }>
}

type ScoreSource = "MANUAL" | "CBT" | "CBT_PENDING" | "MANUAL_LOCKED"

export default async function ScoreEntryPage({
  searchParams,
}: ScoreEntryPageProps) {
  const { classId, learnerId, subjectId } = await searchParams
  const session = await auth()

  const role = session?.user?.role
  const schoolId = Number(session?.user?.schoolId)
  const userId = Number(session?.user?.id)

  if (
    !session?.user ||
    !["SCHOOL_ADMIN", "TEACHER"].includes(role ?? "") ||
    !Number.isInteger(schoolId) ||
    schoolId <= 0 ||
    (role === "TEACHER" && (!Number.isInteger(userId) || userId <= 0))
  ) {
    return (
      <div className="rounded-lg border p-6">
        <h1 className="text-lg font-semibold">Access denied</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          You are not authorised to access learner score entry.
        </p>
      </div>
    )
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

  let classes: { id: number; name: string; level: string }[] = []

  if (role === "SCHOOL_ADMIN") {
    classes = await prisma.class.findMany({
      where: { schoolId },
      select: { id: true, name: true, level: true },
      orderBy: [{ level: "asc" }, { name: "asc" }],
    })
  } else {
    const assignments = await prisma.teacherAssignment.findMany({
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
      orderBy: { classId: "asc" },
    })

    classes = assignments
      .map((assignment) => assignment.class)
      .sort(
        (a, b) => a.level.localeCompare(b.level) || a.name.localeCompare(b.name)
      )
  }

  const requestedClassId = Number(classId)

  const selectedClass =
    classId && Number.isInteger(requestedClassId) && requestedClassId > 0
      ? (classes.find((item) => item.id === requestedClassId) ?? null)
      : null

  const learners = selectedClass
    ? await prisma.student.findMany({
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
      })
    : []

  const requestedLearnerId = Number(learnerId)

  const selectedLearner =
    learnerId && Number.isInteger(requestedLearnerId) && requestedLearnerId > 0
      ? (learners.find((learner) => learner.id === requestedLearnerId) ?? null)
      : null

  const academicConfigurationReady =
    Boolean(currentSession) &&
    Boolean(currentTerm) &&
    currentTerm?.sessionId === currentSession?.id

  const subjects =
    selectedClass && academicConfigurationReady
      ? await prisma.subject.findMany({
          where: {
            schoolId,
            classSubjects: {
              some: {
                schoolId,
                classId: selectedClass.id,
              },
            },
            ...(role === "TEACHER"
              ? {
                  teacherAssignments: {
                    some: {
                      teacherId: userId,
                      classId: selectedClass.id,
                    },
                  },
                }
              : {}),
          },
          select: {
            id: true,
            name: true,
          },
          orderBy: { name: "asc" },
        })
      : []

  const requestedSubjectId = Number(subjectId)

  const selectedSubject =
    subjectId && Number.isInteger(requestedSubjectId) && requestedSubjectId > 0
      ? (subjects.find((item) => item.id === requestedSubjectId) ?? null)
      : null

  let objectiveExamMode: ObjectiveExamMode = "MANUAL"
  let usesCbtObjective = false
  let hasTheory = true

  if (selectedClass && selectedSubject && currentSession && currentTerm) {
    const configuration =
      await prisma.subjectAssessmentConfiguration.findUnique({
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
          hasTheory: true,
        },
      })

    objectiveExamMode = configuration?.objectiveExamMode ?? "MANUAL"

    usesCbtObjective = configuration?.usesCbtObjective ?? false
    hasTheory = configuration?.hasTheory ?? true
  }

  const configurationComponents =
    selectedClass && selectedSubject && currentSession && currentTerm
      ? await prisma.assessmentComponent.findMany({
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
            sortOrder: true,
            isActive: true,
            templateComponent: {
              select: { code: true },
            },
          },
          orderBy: { sortOrder: "asc" },
        })
      : []

  let scoreComponents: {
    id: number
    name: string
    code: string
    maxScore: number
    weightPercentage: number
    score: number | null
    source: ScoreSource
  }[] = []

  let gradingScales: {
    grade: string
    minPercentage: number
    maxPercentage: number
    remark: string
  }[] = []

  let visibleCbtResults: Awaited<ReturnType<typeof getCbtResults>> = []

  // Only the selected latest submitted Objective examination is eligible.
  let eligibleObjectiveExamIds = new Set<number>()

  if (
    selectedClass &&
    selectedLearner &&
    selectedSubject &&
    currentSession &&
    currentTerm
  ) {
    const components = await prisma.assessmentComponent.findMany({
      where: {
        schoolId,
        classId: selectedClass.id,
        subjectId: selectedSubject.id,
        sessionId: currentSession.id,
        termId: currentTerm.id,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        maxScore: true,
        weightPercentage: true,
        sortOrder: true,
        templateComponent: {
          select: { code: true },
        },
      },
      orderBy: { sortOrder: "asc" },
    })

    const savedScores = await prisma.learnerAssessmentScore.findMany({
      where: {
        schoolId,
        studentId: selectedLearner.id,
        classId: selectedClass.id,
        subjectId: selectedSubject.id,
        sessionId: currentSession.id,
        termId: currentTerm.id,
        assessmentComponentId: {
          in: components.map((component) => component.id),
        },
      },
      select: {
        assessmentComponentId: true,
        score: true,
      },
    })

    const savedScoreMap = new Map(
      savedScores.map((item) => [
        item.assessmentComponentId,
        Number(item.score),
      ])
    )

    const objectiveComponent = components.find(
      (component) => component.templateComponent?.code === "Obj"
    )

    let objectiveCbtScore: number | null = null
    let objectiveSource: "CBT" | "CBT_PENDING" = "CBT_PENDING"

    const objectiveUsesCbt =
      objectiveExamMode === "CBT" ||
      (objectiveExamMode === "CUSTOM" && usesCbtObjective)

    // Retrieve all visible CBT results for this learner and subject.
    // Objective eligibility is determined separately below.
    visibleCbtResults = await getCbtResults({
      attempt: {
        studentId: selectedLearner.id,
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

    if (objectiveUsesCbt && objectiveComponent) {
      const objectiveExams = await prisma.exam.findMany({
        where: {
          assessmentComponentId: objectiveComponent.id,
          classId: selectedClass.id,
          subjectId: selectedSubject.id,
          term: currentTerm.name,
          session: currentSession.name,
          class: { schoolId },
        },
        select: {
          id: true,
          totalMarks: true,
        },
      })

      const objectiveExamIds = new Set(objectiveExams.map((exam) => exam.id))

      // Keep only results belonging to the exact configured Objective
      // component and selected academic period.
      const applicableResults = visibleCbtResults.filter((result) => {
        const attempt = result.attempt
        const exam = attempt.exam

        return (
          objectiveExamIds.has(exam.id) &&
          exam.assessmentComponentId === objectiveComponent.id &&
          exam.session === currentSession.name &&
          exam.term === currentTerm.name &&
          attempt.submittedAt !== null &&
          (attempt.status === "SUBMITTED" || attempt.status === "GRADED")
        )
      })

      // The latest submitted result takes priority. Do not aggregate
      // multiple Objective examinations or fall back to an older result.
      const selectedResult = [...applicableResults].sort((a, b) => {
        const submittedDifference =
          new Date(b.attempt.submittedAt!).getTime() -
          new Date(a.attempt.submittedAt!).getTime()

        return (
          submittedDifference ||
          new Date(b.generatedAt).getTime() -
            new Date(a.generatedAt).getTime() ||
          b.attempt.exam.id - a.attempt.exam.id
        )
      })[0]

      if (selectedResult) {
        const earnedMarks = Number(selectedResult.score)
        const possibleMarks = Number(selectedResult.attempt.exam.totalMarks)

        if (
          !Number.isFinite(earnedMarks) ||
          !Number.isFinite(possibleMarks) ||
          possibleMarks <= 0 ||
          earnedMarks < 0 ||
          earnedMarks > possibleMarks
        ) {
          throw new Error(
            "The latest Objective CBT result contains invalid marks. Please review the examination score."
          )
        }

        objectiveCbtScore = Number(
          (
            (earnedMarks / possibleMarks) *
            Number(objectiveComponent.maxScore)
          ).toFixed(2)
        )

        objectiveSource = "CBT"

        eligibleObjectiveExamIds = new Set([selectedResult.attempt.exam.id])
      }
    }

    scoreComponents = components.map((component) => {
      const code = component.templateComponent?.code ?? ""
      const isObjective = code === "Obj"

      let score = savedScoreMap.get(component.id) ?? null
      let source: ScoreSource = "MANUAL"

      if (isObjective && objectiveUsesCbt) {
        // CBT takes priority. If there is no submitted CBT result,
        // retain the saved manual fallback score for this learner.
        score = objectiveCbtScore ?? savedScoreMap.get(component.id) ?? null

        source = objectiveSource
      }

      return {
        id: component.id,
        name: component.name,
        code,
        maxScore: Number(component.maxScore),
        weightPercentage: Number(component.weightPercentage),
        score,
        source,
      }
    })

    gradingScales = await prisma.gradingScale
      .findMany({
        where: { schoolId },
        select: {
          grade: true,
          minPercentage: true,
          maxPercentage: true,
          remark: true,
        },
        orderBy: { sortOrder: "asc" },
      })
      .then((items) =>
        items.map((item) => ({
          ...item,
          minPercentage: Number(item.minPercentage),
          maxPercentage: Number(item.maxPercentage),
        }))
      )
  }

  const componentConfigurationKey = configurationComponents
    .map(
      (component) =>
        `${component.id}:${component.isActive}:${Number(component.maxScore)}:${Number(component.weightPercentage)}`
    )
    .join("|")

  const baseUrl = `/dashboard/results/score-entry?classId=${selectedClass?.id ?? ""}`

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <div>
        <Link
          href="/dashboard/results"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to Results Management
        </Link>

        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">
          Learner Score Entry
        </h1>

        <p className="mt-2 text-sm text-muted-foreground">
          Select a class, learner and subject to manage assessment scores.
        </p>

        <Link
          href="/dashboard/results/score-entry/subject"
          className="mt-3 inline-flex min-h-10 items-center rounded-lg border px-3 py-2 text-sm font-medium transition hover:bg-muted"
        >
          Enter scores subject by subject →
        </Link>
      </div>

      <section className="rounded-xl border bg-card p-4 sm:p-6">
        <h2 className="font-semibold">Academic Period</h2>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg bg-muted/50 p-3">
            <p className="text-xs text-muted-foreground">Academic Session</p>
            <p className="mt-1 font-medium">
              {currentSession?.name ?? "Not configured"}
            </p>
          </div>

          <div className="rounded-lg bg-muted/50 p-3">
            <p className="text-xs text-muted-foreground">Current Term</p>
            <p className="mt-1 font-medium">
              {currentTerm?.name ?? "Not configured"}
            </p>
          </div>
        </div>

        {!academicConfigurationReady && (
          <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            Configure the current academic session and term before entering
            scores.
          </p>
        )}
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-6">
        <h2 className="mb-4 font-semibold">Select Class</h2>

        {classes.length === 0 ? (
          <p className="rounded-lg bg-muted/50 p-4 text-sm text-muted-foreground">
            No classes are currently available to your account.
          </p>
        ) : (
          <form
            method="GET"
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="w-full space-y-2">
              <label htmlFor="classId" className="text-sm font-medium">
                Class
              </label>

              <select
                id="classId"
                name="classId"
                defaultValue={selectedClass?.id.toString() ?? ""}
                required
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="" disabled>
                  Select a class
                </option>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} — {item.level}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="h-11 w-full rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground sm:w-auto"
            >
              Load Learners
            </button>
          </form>
        )}
      </section>

      {classId && !selectedClass && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
          The selected class is invalid or you are not authorised to access it.
        </p>
      )}

      {selectedClass && (
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{selectedClass.name}</h2>
            <p className="text-sm text-muted-foreground">
              {selectedClass.level} · {learners.length} learners
            </p>
          </div>

          {learners.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-center">
              <p className="font-medium">No active learners found</p>
            </div>
          ) : (
            <details className="group rounded-xl border bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
                <span>
                  <span className="block font-semibold">Choose a learner</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {selectedLearner
                      ? `${selectedLearner.firstName} ${selectedLearner.lastName}`
                      : `${learners.length} learners available`}
                  </span>
                </span>
                <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-primary">
                  {selectedLearner ? "Change learner" : "View learners"}
                </span>
              </summary>

              <div className="grid gap-2 border-t p-3 sm:grid-cols-2">
                {learners.map((learner) => {
                  const isSelected = selectedLearner?.id === learner.id

                  return (
                    <Link
                      key={learner.id}
                      href={`${baseUrl}&learnerId=${learner.id}`}
                      className={`flex min-h-16 items-center justify-between gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/60 ${
                        isSelected
                          ? "border-primary bg-primary/5"
                          : "bg-background"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {learner.firstName} {learner.lastName}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {learner.admissionNo ?? "No admission number"}
                        </p>
                      </div>

                      <span className="shrink-0 text-xs font-medium text-primary">
                        {isSelected ? "Selected" : "Select"}
                      </span>
                    </Link>
                  )
                })}
              </div>
            </details>
          )}
        </section>
      )}

      {selectedLearner && selectedClass && (
        <section className="space-y-4">
          <div className="rounded-lg border border-primary/40 bg-primary/5 p-4">
            <p className="text-xs font-medium text-muted-foreground">
              SELECTED LEARNER
            </p>
            <p className="mt-1 font-semibold">
              {selectedLearner.firstName} {selectedLearner.lastName}
            </p>
            <p className="text-sm text-muted-foreground">
              Admission No: {selectedLearner.admissionNo ?? "Not available"}
            </p>
          </div>

          <section className="rounded-xl border bg-card p-4 sm:p-6">
            <h2 className="mb-4 font-semibold">Select Subject</h2>

            {subjects.length === 0 ? (
              <p className="rounded-lg bg-muted/50 p-4 text-sm text-muted-foreground">
                No configured subjects are available for this class and academic
                period.
              </p>
            ) : (
              <form method="GET" className="space-y-3">
                <input type="hidden" name="classId" value={selectedClass.id} />
                <input
                  type="hidden"
                  name="learnerId"
                  value={selectedLearner.id}
                />

                <label htmlFor="subjectId" className="text-sm font-medium">
                  Subject
                </label>

                <select
                  id="subjectId"
                  name="subjectId"
                  defaultValue={selectedSubject?.id.toString() ?? ""}
                  required
                  className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="" disabled>
                    Select a subject
                  </option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </select>

                <button
                  type="submit"
                  className="h-11 w-full rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground sm:w-auto"
                >
                  Load Assessment Scores
                </button>
              </form>
            )}
          </section>

          {subjectId && !selectedSubject && (
            <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
              The selected subject is invalid or unavailable for this class.
            </p>
          )}

          {selectedSubject &&
            currentSession &&
            currentTerm &&
            configurationComponents.some((component) => component.isActive) && (
              <details className="group rounded-xl border bg-card">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-semibold [&::-webkit-details-marker]:hidden">
                  <span>
                    Assessment Configuration
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">
                      {objectiveExamMode} Objective mode ·{" "}
                      {hasTheory ? "Theory included" : "No Theory"}
                    </span>
                  </span>
                  <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium transition-colors group-open:bg-primary/10 group-open:text-primary">
                    Edit configuration
                  </span>
                </summary>

                <div className="border-t p-3 sm:p-4">
                  <ObjectiveConfigurationControl
                    key={`${selectedClass.id}-${selectedSubject.id}-${objectiveExamMode}-${usesCbtObjective}-${hasTheory}-${componentConfigurationKey}`}
                    classId={selectedClass.id}
                    subjectId={selectedSubject.id}
                    sessionId={currentSession.id}
                    termId={currentTerm.id}
                    objectiveExamMode={objectiveExamMode}
                    usesCbtObjective={usesCbtObjective}
                    hasTheory={hasTheory}
                    components={configurationComponents.map((component) => ({
                      id: component.id,
                      name: component.name,
                      maxScore: Number(component.maxScore),
                      weightPercentage: Number(component.weightPercentage),
                      sortOrder: component.sortOrder,
                      isActive: component.isActive,
                      code: component.templateComponent?.code ?? "",
                    }))}
                  />
                </div>
              </details>
            )}

          {selectedSubject &&
            !configurationComponents.some(
              (component) => component.isActive
            ) && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
                <p className="font-medium">
                  Assessment components not configured
                </p>
                <p className="mt-1 text-muted-foreground">
                  {selectedSubject.name} is assigned to this class, but it has
                  no active assessment components for the current term. Apply
                  the school assessment template to this class-subject pair
                  before entering scores.
                </p>
                <Link
                  href="/dashboard/assessment-components"
                  className="mt-3 inline-flex font-medium text-primary underline underline-offset-4"
                >
                  Open Assessment Components
                </Link>
              </div>
            )}

          {selectedSubject &&
            configurationComponents.some((component) => component.isActive) && (
              <>
                <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
                  <div>
                    <h2 className="font-semibold">CBT Examination Results</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Saved results for this learner and subject, retrieved from
                      the same source as Examination Results.
                    </p>
                  </div>

                  {visibleCbtResults.length === 0 ? (
                    <p className="rounded-lg bg-muted/50 p-4 text-sm text-muted-foreground">
                      No saved CBT results were found for this learner and
                      subject.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {visibleCbtResults.map((result) => {
                        const exam = result.attempt.exam
                        const belongsToObjective = eligibleObjectiveExamIds.has(
                          exam.id
                        )

                        const componentMatches = scoreComponents.some(
                          (component) =>
                            component.code === "Obj" &&
                            component.id === exam.assessmentComponentId
                        )

                        const periodMatches =
                          exam.session === currentSession?.name &&
                          exam.term === currentTerm?.name

                        let eligibilityMessage =
                          "Not linked to the configured Objective component."

                        if (belongsToObjective) {
                          eligibilityMessage =
                            "Included in Objective calculation."
                        } else if (componentMatches && !periodMatches) {
                          eligibilityMessage =
                            "Different academic session or term."
                        } else if (exam.assessmentComponentId === null) {
                          eligibilityMessage =
                            "No assessment component is linked to this examination."
                        } else if (componentMatches) {
                          eligibilityMessage =
                            "Not selected as the latest submitted Objective result."
                        }

                        return (
                          <div
                            key={result.id}
                            className="rounded-lg border p-3 sm:p-4"
                          >
                            <div className="flex flex-col justify-between gap-2 sm:flex-row">
                              <div>
                                <p className="font-medium">{exam.title}</p>
                                <p className="text-sm text-muted-foreground">
                                  {exam.session} · {exam.term}
                                </p>
                              </div>

                              <div className="sm:text-right">
                                <p className="font-semibold tabular-nums">
                                  {result.score} / {exam.totalMarks}
                                </p>
                                <p className="text-sm text-muted-foreground">
                                  {result.percentage.toFixed(2)}% · Grade{" "}
                                  {result.grade}
                                </p>
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                              <span className="text-xs text-muted-foreground">
                                {eligibilityMessage}
                              </span>
                              <span
                                className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                                  belongsToObjective
                                    ? "bg-green-500/10 text-green-700 dark:text-green-400"
                                    : "bg-muted text-muted-foreground"
                                }`}
                              >
                                {belongsToObjective
                                  ? "Objective eligible"
                                  : "Visible only"}
                              </span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>

                <LearnerScoreForm
                  key={`${selectedLearner.id}-${selectedSubject.id}-${objectiveExamMode}-${usesCbtObjective}-${hasTheory}-${componentConfigurationKey}`}
                  learnerId={selectedLearner.id}
                  learnerName={`${selectedLearner.firstName} ${selectedLearner.lastName}`}
                  subjectName={selectedSubject.name}
                  components={scoreComponents}
                  gradingScales={gradingScales}
                />
              </>
            )}
        </section>
      )}
    </div>
  )
}
