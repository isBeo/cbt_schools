
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import ResultTable from "./components/result_table"
import RecalculateGradesButton from "./components/recalculate_grades_button"
import CalculateTermResultsButton from "./components/calculate_term_results_button"

type ResultsPageProps = {
  searchParams: Promise<{
    classId?: string
    subjectId?: string
    examId?: string
  }>
}

export default async function ResultsPage({
  searchParams,
}: ResultsPageProps) {
  const { classId, subjectId, examId } = await searchParams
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
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold">
            Examination Results
          </h1>
          <p className="text-muted-foreground">
            View examination performance and student results.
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

      <ResultTable
        selectedClassId={classId}
        selectedSubjectId={subjectId}
        selectedExamId={examId}
      />
    </div>
  )
}
