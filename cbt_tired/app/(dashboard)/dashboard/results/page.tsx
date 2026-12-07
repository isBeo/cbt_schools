
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import ResultTable from "./components/result_table"
import TermResultsTable from "./components/term_results_table"
import RecalculateGradesButton from "./components/recalculate_grades_button"
import CalculateTermResultsButton from "./components/calculate_term_results_button"

type ResultsPageProps = {
  searchParams: Promise<{
    classId?: string
    subjectId?: string
    examId?: string
    termSubjectId?: string
  }>
}

export default async function ResultsPage({
  searchParams,
}: ResultsPageProps) {
  const {
    classId,
    subjectId,
    examId,
    termSubjectId,
  } = await searchParams

  const session = await auth()

  const isSchoolAdmin =
    session?.user?.role === "SCHOOL_ADMIN" &&
    Boolean(session.user.schoolId)

  let classes: { id: number; name: string }[] = []

  let currentSession: {
    id: number
    name: string
    terms: { id: number; name: string }[]
  } | null = null

  if (isSchoolAdmin && session?.user?.schoolId) {
    const schoolId = session.user.schoolId

    const [schoolClasses, academicSession] = await Promise.all([
      prisma.class.findMany({
        where: { schoolId },
        select: {
          id: true,
          name: true,
        },
        orderBy: {
          name: "asc",
        },
      }),

      prisma.academicSession.findFirst({
        where: {
          schoolId,
          isCurrent: true,
        },
        select: {
          id: true,
          name: true,
          terms: {
            where: {
              isCurrent: true,
            },
            select: {
              id: true,
              name: true,
            },
            take: 1,
          },
        },
      }),
    ])

    classes = schoolClasses
    currentSession = academicSession
  }

  const currentTerm = currentSession?.terms[0] ?? null

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold">
            Results Management
          </h1>

          <p className="text-muted-foreground">
            Review examination performance and calculated student term results.
          </p>
        </div>

        {isSchoolAdmin && (
          <div className="flex w-full flex-col gap-4 sm:w-auto">
            <RecalculateGradesButton />

            <CalculateTermResultsButton
              classes={classes}
              sessionId={currentSession?.id ?? null}
              sessionName={currentSession?.name ?? null}
              termId={currentTerm?.id ?? null}
              termName={currentTerm?.name ?? null}
            />
          </div>
        )}
      </div>

      {isSchoolAdmin && (
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-semibold">
              Draft Term Results
            </h2>

            <p className="text-sm text-muted-foreground">
              Review calculated subject scores, assessment components,
              grades and class positions before finalization.
            </p>

            <p className="mt-1 text-sm font-medium">
              Session: {currentSession?.name ?? "Not configured"} ·
              Term: {currentTerm?.name ?? "Not configured"}
            </p>
          </div>

          <form
            method="GET"
            className="flex flex-wrap items-end gap-3"
          >
            <div className="flex flex-col gap-1">
              <label
                htmlFor="classId"
                className="text-sm font-medium"
              >
                Select class
              </label>

              <select
                id="classId"
                name="classId"
                defaultValue={classId ?? ""}
                className="h-10 min-w-48 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">All classes</option>

                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Load term results
            </button>
          </form>

          <TermResultsTable
            selectedClassId={classId}
            selectedSubjectId={termSubjectId}
            sessionId={currentSession?.id ?? null}
            termId={currentTerm?.id ?? null}
          />
        </section>
      )}

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">
            Examination Results
          </h2>

          <p className="text-sm text-muted-foreground">
            Individual student results from CBT examinations.
          </p>
        </div>

        <ResultTable
          selectedClassId={classId}
          selectedSubjectId={subjectId}
          selectedExamId={examId}
        />
      </section>
    </div>
  )
}
