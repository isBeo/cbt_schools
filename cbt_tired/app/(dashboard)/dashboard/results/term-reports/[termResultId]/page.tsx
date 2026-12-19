import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { notFound, redirect } from "next/navigation"
import PrintReportButton from "../../components/print_report_button"

type PageProps = {
  params: Promise<{
    termResultId: string
  }>
}

type ReportColumn = {
  key: string
  label: string
  sortOrder: number
  weight: number | null
}

const formatScore = (value: unknown) => {
  const number = Number(value ?? 0)

  return Number.isFinite(number) ? number.toFixed(1).replace(/\.0$/, "") : "0"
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

const getColumnKey = (code: string | null, name: string) => {
  if (code === "Obj" || code === "Theory") {
    return "EXAM"
  }

  switch (code) {
    case "FIRST_TEST":
    case "SECOND_TEST":
    case "ASSIGNMENT":
    case "CLASS_ACTIVITIES":
      return code
    default:
      return `CUSTOM:${name.trim().toLowerCase()}`
  }
}

const getColumnLabel = (key: string, fallbackName: string) => {
  switch (key) {
    case "FIRST_TEST":
      return "Test 1"
    case "SECOND_TEST":
      return "Test 2"
    case "ASSIGNMENT":
      return "Assignment"
    case "CLASS_ACTIVITIES":
      return "Class Activities"
    case "EXAM":
      return "Exam"
    default:
      return fallbackName
  }
}

const standardColumnOrder: Record<string, number> = {
  FIRST_TEST: 1,
  SECOND_TEST: 2,
  ASSIGNMENT: 3,
  CLASS_ACTIVITIES: 4,
  EXAM: 5,
}

export default async function TermReportPage({ params }: PageProps) {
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

  if (!Number.isInteger(termResultId) || termResultId <= 0) {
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
          componentResults: true,
        },
      },
    },
  })

  if (!result) {
    notFound()
  }

  const subjectIds = result.subjectResults.map((item) => item.subject.id)

  const [activeComponents, gradingScale, classResults] = await Promise.all([
    prisma.assessmentComponent.findMany({
      where: {
        schoolId,
        classId: result.classId,
        sessionId: result.sessionId,
        termId: result.termId,
        subjectId: {
          in: subjectIds,
        },
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        subjectId: true,
        sortOrder: true,
        maxScore: true,
        weightPercentage: true,
        templateComponent: {
          select: {
            code: true,
          },
        },
      },
      orderBy: {
        sortOrder: "asc",
      },
    }),

    prisma.gradingScale.findMany({
      where: {
        schoolId,
      },
      orderBy: {
        sortOrder: "asc",
      },
      select: {
        grade: true,
        minPercentage: true,
        maxPercentage: true,
        remark: true,
      },
    }),

    prisma.termResult.findMany({
      where: {
        schoolId,
        classId: result.classId,
        sessionId: result.sessionId,
        termId: result.termId,
      },
      select: {
        averagePercentage: true,
      },
    }),
  ])

  const learnerName =
    `${result.student.firstName} ${result.student.lastName}`.trim()

  const subjects = [...result.subjectResults].sort((a, b) =>
    a.subject.name.localeCompare(b.subject.name)
  )

  const activeComponentById = new Map(
    activeComponents.map((component) => [component.id, component])
  )

  // Build report columns from active components only.
  const columnMap = new Map<
    string,
    {
      key: string
      label: string
      sortOrder: number
      weights: number[]
    }
  >()

  for (const component of activeComponents) {
    const code = component.templateComponent?.code ?? null
    const key = getColumnKey(code, component.name)

    const existing = columnMap.get(key)

    if (existing) {
      existing.weights.push(Number(component.weightPercentage))
    } else {
      columnMap.set(key, {
        key,
        label: getColumnLabel(key, component.name),
        sortOrder: standardColumnOrder[key] ?? 100 + component.sortOrder,
        weights: [Number(component.weightPercentage)],
      })
    }
  }

  const columns: ReportColumn[] = [...columnMap.values()]
    .map((column) => {
      const distinctWeights = new Set(
        column.weights.map((weight) => Number(weight.toFixed(2)))
      )

      return {
        key: column.key,
        label: column.label,
        sortOrder: column.sortOrder,
        weight: distinctWeights.size === 1 ? [...distinctWeights][0] : null,
      }
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label))

  const classAverage =
    classResults.length > 0
      ? classResults.reduce(
          (total, item) => total + Number(item.averagePercentage),
          0
        ) / classResults.length
      : 0

  const totalObtained = Number(result.totalScore)
  const totalObtainable = Number(result.totalPossible)

  return (
    <main className="report-page mx-auto max-w-7xl space-y-5 py-6">
      <div className="report-toolbar flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold">Learner Term Report</h1>
          <p className="text-sm text-muted-foreground">{learnerName}</p>
        </div>

        <PrintReportButton />
      </div>

      <article className="report-document">
        {/* PAGE ONE: ACADEMIC REPORT */}
        <section className="report-paper report-page-one">
          <header className="report-header">
            <div className="report-header-grid">
              <div className="report-logo">
                {result.school.logoUrl ? (
                  <img
                    src={result.school.logoUrl}
                    alt={`${result.school.name} logo`}
                  />
                ) : (
                  <div className="report-logo-empty" />
                )}
              </div>

              <div className="report-school-identity">
                <h1>{result.school.name}</h1>

                {result.school.address && <p>{result.school.address}</p>}

                {result.school.code && <p>School Code: {result.school.code}</p>}

                <div className="report-title">LEARNER ACADEMIC REPORT</div>
              </div>

              <div className="report-passport">
                {result.student.photoUrl ? (
                  <img
                    src={result.student.photoUrl}
                    alt={`${learnerName} passport photograph`}
                  />
                ) : (
                  <div className="report-passport-empty">
                    PASSPORT
                    <br />
                    PHOTOGRAPH
                  </div>
                )}
              </div>
            </div>
          </header>

          <section className="report-learner-panel">
            <div className="report-panel-heading">LEARNER INFORMATION</div>

            <div className="report-information-grid">
              <p>
                <span>Name of Learner</span>
                <strong>{learnerName}</strong>
              </p>

              <p>
                <span>Admission Number</span>
                <strong>{result.student.admissionNo ?? "—"}</strong>
              </p>

              <p>
                <span>Academic Session</span>
                <strong>{result.session.name}</strong>
              </p>

              <p>
                <span>Term</span>
                <strong>{result.term.name}</strong>
              </p>

              <p>
                <span>Class</span>
                <strong>{result.class.name}</strong>
              </p>

              <p>
                <span>Gender</span>
                <strong>{result.student.gender ?? "—"}</strong>
              </p>

              <p>
                <span>Position in Class</span>
                <strong>{ordinal(result.position)}</strong>
              </p>

              <p>
                <span>Learner Population</span>
                <strong>{result.classPopulation}</strong>
              </p>
            </div>
          </section>

          <section className="report-stat-grid">
            <div className="report-stat report-stat-primary">
              <span>LEARNER AVERAGE</span>
              <strong>{formatScore(result.averagePercentage)}%</strong>
            </div>

            <div className="report-stat">
              <span>CLASS POSITION</span>
              <strong>{ordinal(result.position)}</strong>
            </div>

            <div className="report-stat">
              <span>CLASS AVERAGE</span>
              <strong>{formatScore(classAverage)}%</strong>
            </div>

            <div className="report-stat">
              <span>TOTAL MARKS</span>
              <strong>
                {formatScore(totalObtained)} / {formatScore(totalObtainable)}
              </strong>
            </div>
          </section>

          <section className="report-performance">
            <div className="report-section-heading">ACADEMIC PERFORMANCE</div>

            <table className="report-table">
              <thead>
                <tr>
                  <th className="report-subject-heading">SUBJECT</th>

                  {columns.map((column) => (
                    <th key={column.key}>
                      {column.label}
                      {column.weight !== null && (
                        <small>{formatScore(column.weight)}%</small>
                      )}
                    </th>
                  ))}

                  <th>Total</th>
                  <th>Grade</th>
                  <th>Position</th>
                  <th>Highest</th>
                  <th>Lowest</th>
                  <th>Average</th>
                </tr>
              </thead>

              <tbody>
                {subjects.map((subject) => {
                  const validComponentResults = subject.componentResults.filter(
                    (item) =>
                      item.assessmentComponentId !== null &&
                      activeComponentById.has(item.assessmentComponentId)
                  )

                  return (
                    <tr key={subject.id}>
                      <td className="report-subject-name">
                        {subject.subject.name}
                      </td>

                      {columns.map((column) => {
                        const matchingResults = validComponentResults.filter(
                          (item) => {
                            const component = activeComponentById.get(
                              item.assessmentComponentId!
                            )

                            if (!component) return false

                            return (
                              getColumnKey(
                                component.templateComponent?.code ?? null,
                                component.name
                              ) === column.key
                            )
                          }
                        )

                        const earnedMarks = matchingResults.reduce(
                          (total, item) => total + Number(item.earnedMarks),
                          0
                        )

                        return (
                          <td key={column.key}>
                            {matchingResults.length > 0
                              ? formatScore(earnedMarks)
                              : "—"}
                          </td>
                        )
                      })}

                      <td className="report-total-cell">
                        {formatScore(subject.totalScore)}
                      </td>

                      <td className="report-grade-cell">{subject.grade}</td>

                      <td>{ordinal(subject.position)}</td>
                      <td>{formatScore(subject.highestScore)}</td>
                      <td>{formatScore(subject.lowestScore)}</td>
                      <td>{formatScore(subject.classAverage)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>

            <p className="report-table-note">
              Assessment columns show earned marks. Objective and Theory are
              combined under Exam. Inactive components are not displayed.
            </p>
          </section>

          <div className="report-result-status">
            <span>
              <strong>Result Status:</strong>{" "}
              {result.status === "FINALIZED"
                ? "FINALIZED"
                : "DRAFT — NOT AN OFFICIAL RESULT"}
            </span>

            {result.finalizedAt && (
              <span>
                <strong>Finalized:</strong>{" "}
                {result.finalizedAt.toLocaleDateString()}
              </span>
            )}
          </div>

          <footer className="report-footer">
            {result.school.name} · {result.session.name} · {result.term.name}
          </footer>
        </section>

        {/* PAGE TWO: GRADING, COMMENTS AND SIGNATURES */}
        <section className="report-paper report-page-two">
          <header className="report-second-page-header">
            <div>
              <h2>LEARNER DEVELOPMENT REPORT</h2>
              <p>
                {learnerName} · {result.class.name} · {result.term.name},{" "}
                {result.session.name}
              </p>
            </div>
          </header>

          <section className="report-grading-section">
            <div className="report-section-heading">SCHOOL GRADING SCALE</div>

            {gradingScale.length > 0 ? (
              <table className="report-grading-table">
                <thead>
                  <tr>
                    <th>Grade</th>
                    <th>Minimum Score</th>
                    <th>Maximum Score</th>
                    <th>Remark</th>
                  </tr>
                </thead>

                <tbody>
                  {gradingScale.map((item) => (
                    <tr key={item.grade}>
                      <td>{item.grade}</td>
                      <td>{formatScore(item.minPercentage)}%</td>
                      <td>{formatScore(item.maxPercentage)}%</td>
                      <td>{item.remark}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="report-empty-note">
                No grading scale has been configured.
              </p>
            )}
          </section>

          <section className="report-comment-section">
            <div className="report-section-heading">
              CLASS TEACHER'S COMMENT
            </div>
            <div className="report-comment-space" />
          </section>

          <section className="report-comment-section">
            <div className="report-section-heading">HEADTEACHER'S COMMENT</div>
            <div className="report-comment-space" />
          </section>

          <section className="report-signature-grid">
            <div>
              <div className="report-signature-line" />
              <strong>Class Teacher's Signature</strong>
              <span>Date: __________________</span>
            </div>

            <div>
              <div className="report-signature-line" />
              <strong>Headteacher's Signature</strong>
              <span>Date: __________________</span>
            </div>
          </section>

          <footer className="report-footer">
            {result.school.name} · {result.session.name} · {result.term.name}
          </footer>
        </section>
      </article>
    </main>
  )
}
