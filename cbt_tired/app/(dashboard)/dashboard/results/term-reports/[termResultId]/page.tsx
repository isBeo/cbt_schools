
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { notFound, redirect } from "next/navigation"
import PrintReportButton from "../../components/print_report_button"

type PageProps = {
  params: Promise<{
    termResultId: string
  }>
}

const formatScore = (value: unknown) => {
  const number = Number(value ?? 0)

  return Number.isFinite(number)
    ? number.toFixed(1).replace(/\.0$/, "")
    : "0"
}

const ordinal = (position: number | null) => {
  if (!position) return "—"

  const remainder = position % 100

  if (remainder >= 11 && remainder <= 13) {
    return `${position}th`
  }

  switch (position % 10) {
    case 1:
      return `${position}st`
    case 2:
      return `${position}nd`
    case 3:
      return `${position}rd`
    default:
      return `${position}th`
  }
}

export default async function TermReportPage({
  params,
}: PageProps) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    redirect("/dashboard")
  }

  const { termResultId: rawId } = await params
  const termResultId = Number(rawId)
  const schoolId = Number(session.user.schoolId)

  if (
    !Number.isInteger(termResultId) ||
    termResultId <= 0
  ) {
    notFound()
  }

  const result = await prisma.termResult.findFirst({
    where: {
      id: termResultId,
      schoolId,
    },
    include: {
      school: {
        select: {
          name: true,
          address: true,
          code: true,
          logoUrl: true,
        },
      },
      student: {
  select: {
    firstName: true,
    lastName: true,
    admissionNo: true,
    gender: true,
    photoUrl: true,
  },
},
      class: {
        select: {
          name: true,
          level: true,
        },
      },
      session: {
        select: {
          name: true,
        },
      },
      term: {
        select: {
          name: true,
        },
      },
      subjectResults: {
        include: {
          subject: {
            select: {
              id: true,
              name: true,
            },
          },
          componentResults: {
            include: {
              assessmentComponent: {
                select: {
                  sortOrder: true,
                },
              },
            },
          },
        },
      },
    },
  })

  if (!result) {
    notFound()
  }

  const classResults = await prisma.termResult.findMany({
    where: {
      schoolId,
      classId: result.classId,
      sessionId: result.sessionId,
      termId: result.termId,
    },
    select: {
      averagePercentage: true,
    },
  })

  const classAverage =
    classResults.length > 0
      ? classResults.reduce(
          (total, item) =>
            total + Number(item.averagePercentage),
          0
        ) / classResults.length
      : 0

  const subjects = [...result.subjectResults].sort(
    (a, b) => a.subject.name.localeCompare(b.subject.name)
  )

  // Build assessment columns from saved component records.
  const componentMap = new Map<
    string,
    {
      name: string
      maxScore: number
      weight: number
      sortOrder: number
    }
  >()

  for (const subject of subjects) {
    for (const component of subject.componentResults) {
      const existing = componentMap.get(component.componentName)

      if (!existing) {
        componentMap.set(component.componentName, {
          name: component.componentName,
          maxScore: Number(component.maxScore),
          weight: Number(component.weightPercentage),
          sortOrder:
            component.assessmentComponent?.sortOrder ?? 999,
        })
      }
    }
  }

  const components = [...componentMap.values()].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      a.name.localeCompare(b.name)
  )

  const totalObtained = Number(result.totalScore)
  const totalObtainable = Number(result.totalPossible)

  return (
    <main className="mx-auto max-w-6xl space-y-6 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold">
            Student Term Report
          </h1>

          <p className="text-sm text-muted-foreground">
            {result.student.firstName} {result.student.lastName}
          </p>
        </div>

        <PrintReportButton />
      </div>

      <article className="report-sheet space-y-6 rounded-lg border bg-white p-6 text-black shadow-sm sm:p-10">
        {/* School heading and logo */}
      
{/* School heading, logo and student passport */}
<header className="border-b-2 border-black pb-5 text-center">
  <div className="grid grid-cols-[80px_1fr_80px] items-center gap-3">
    {/* School logo — left */}
    <div className="flex items-center justify-center">
      {result.school.logoUrl ? (
        <img
          src={result.school.logoUrl}
          alt={`${result.school.name} logo`}
          className="h-20 w-20 object-contain"
        />
      ) : (
        <div className="h-20 w-20" />
      )}
    </div>

    {/* School details — centre */}
    <div>
      <h1 className="text-2xl font-bold uppercase tracking-wide">
        {result.school.name}
      </h1>

      {result.school.address && (
        <p className="mt-1 text-sm">
          {result.school.address}
        </p>
      )}

      {result.school.code && (
        <p className="mt-1 text-xs">
          School Code: {result.school.code}
        </p>
      )}
    </div>

    {/* Student passport — right */}
    <div className="flex items-center justify-center">
      {result.student.photoUrl ? (
        <img
          src={result.student.photoUrl}
          alt={`${result.student.firstName} ${result.student.lastName}`}
          className="h-20 w-20 rounded border border-gray-400 object-cover"
        />
      ) : (
        <div className="flex h-20 w-20 items-center justify-center border border-dashed border-gray-400 text-center text-[10px] text-gray-500">
          No Photo
        </div>
      )}
    </div>
  </div>

  <h2 className="mt-5 text-lg font-bold uppercase">
    Student Academic Record for the Term
  </h2>
</header>


        {/* Student information */}
        {/* Student information and passport photograph */}
<section className="grid grid-cols-1 gap-5 sm:grid-cols-[1fr_120px]">
  <div className="grid grid-cols-1 gap-x-10 gap-y-3 text-sm sm:grid-cols-2">
    <p>
      <strong>Name of Student:</strong>{" "}
      {result.student.firstName} {result.student.lastName}
    </p>

    <p>
      <strong>Admission Number:</strong>{" "}
      {result.student.admissionNo ?? "—"}
    </p>

    <p>
      <strong>Academic Session:</strong>{" "}
      {result.session.name}
    </p>

    <p>
      <strong>Term:</strong> {result.term.name}
    </p>

    <p>
      <strong>Class:</strong> {result.class.name}
    </p>

    <p>
      <strong>Gender:</strong>{" "}
      {result.student.gender ?? "—"}
    </p>

    <p>
      <strong>Position in Class:</strong>{" "}
      {ordinal(result.position)}
    </p>

    <p>
      <strong>Population in Class:</strong>{" "}
      {result.classPopulation}
    </p>

    <p>
      <strong>Total Marks Obtained:</strong>{" "}
      {formatScore(totalObtained)}
    </p>

    <p>
      <strong>Total Marks Obtainable:</strong>{" "}
      {formatScore(totalObtainable)}
    </p>

    <p>
      <strong>Child Average:</strong>{" "}
      {formatScore(result.averagePercentage)}%
    </p>

    <p>
      <strong>Class Average:</strong>{" "}
      {formatScore(classAverage)}%
    </p>
  </div>

  <div className="flex justify-center sm:justify-end">
    {result.student.photoUrl ? (
      <img
        src={result.student.photoUrl}
        alt={`${result.student.firstName} ${result.student.lastName}`}
        className="h-32 w-28 rounded border border-gray-400 object-cover"
      />
    ) : (
      <div className="flex h-32 w-28 items-center justify-center border border-dashed border-gray-400 text-center text-xs text-gray-500">
        No Passport Photo
      </div>
    )}
  </div>
</section>

        {/* Subject performance */}
        <section>
          <h3 className="mb-3 text-base font-bold uppercase">
            Academic Performance
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-black p-2 text-left">
                    Subject
                  </th>

                  {components.map((component) => (
                    <th
                      key={component.name}
                      className="border border-black p-2 text-center"
                    >
                      <div>{component.name}</div>
                      <div className="mt-1 font-normal">
                        ({formatScore(component.weight)}%)
                      </div>
                    </th>
                  ))}

                  <th className="border border-black p-2">
                    Total
                  </th>

                  <th className="border border-black p-2">
                    Grade
                  </th>

                  <th className="border border-black p-2">
                    Position
                  </th>

                  <th className="border border-black p-2">
                    Highest
                  </th>

                  <th className="border border-black p-2">
                    Lowest
                  </th>

                  <th className="border border-black p-2">
                    Average
                  </th>
                </tr>
              </thead>

              <tbody>
                {subjects.map((subject) => (
                  <tr key={subject.id}>
                    <td className="border border-black p-2 font-medium">
                      {subject.subject.name}
                    </td>

                    {components.map((component) => {
                      const score = subject.componentResults.find(
                        (item) =>
                          item.componentName === component.name
                      )

                      return (
                        <td
                          key={component.name}
                          className="border border-black p-2 text-center"
                        >
                          {score
                            ? formatScore(score.earnedMarks)
                            : "—"}
                        </td>
                      )
                    })}

                    <td className="border border-black p-2 text-center font-semibold">
                      {formatScore(subject.totalScore)}
                    </td>

                    <td className="border border-black p-2 text-center font-bold">
                      {subject.grade}
                    </td>

                    <td className="border border-black p-2 text-center">
                      {ordinal(subject.position)}
                    </td>

                    <td className="border border-black p-2 text-center">
                      {formatScore(subject.highestScore)}
                    </td>

                    <td className="border border-black p-2 text-center">
                      {formatScore(subject.lowestScore)}
                    </td>

                    <td className="border border-black p-2 text-center">
                      {formatScore(subject.classAverage)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-2 text-xs text-gray-600">
            Assessment columns display earned marks. Their weight
            percentages are shown in the column headings.
          </p>
        </section>

        {/* Result status */}
        <section className="flex flex-wrap items-center justify-between gap-3 border-y border-black py-3 text-sm">
          <p>
            <strong>Result Status:</strong>{" "}
            {result.status === "FINALIZED"
              ? "FINALIZED"
              : "DRAFT — NOT AN OFFICIAL RESULT"}
          </p>

          {result.finalizedAt && (
            <p>
              <strong>Finalized:</strong>{" "}
              {result.finalizedAt.toLocaleDateString()}
            </p>
          )}
        </section>

        {/* Grading legend */}
        <section>
          <h3 className="mb-2 text-sm font-bold uppercase">
            Grading Guide
          </h3>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <p className="text-xs text-gray-600">
              Grades and remarks are based on the school's configured
              grading scale.
            </p>

            <p className="text-xs text-gray-600">
              Subject grades are displayed directly from the
              calculated term results.
            </p>
          </div>
        </section>

        <footer className="border-t border-black pt-3 text-center text-xs text-gray-600">
          {result.school.name} · {result.session.name} ·{" "}
          {result.term.name}
        </footer>
      </article>
    </main>
  )
}
