import {
  type ReportRow,
  describeReason,
  densityForLoad,
  formatMark,
  ordinal,
  uniformMax,
} from "@/lib/results/term-report"

export type TermReportSheetProps = {
  school: {
    name: string
    address: string | null
    code: string | null
    logoUrl: string | null
    reportAccentColor: string
  }
  student: {
    name: string
    admissionNo: string | null
    photoUrl: string | null
  }
  className: string
  sessionName: string
  termName: string
  rows: ReportRow[]
  overallAverage: unknown
  overallPosition: number | null
  classPopulation: number
  isFinalized: boolean
  finalizedOn: string | null
  gradingScale: Array<{
    grade: string
    minPercentage: unknown
    maxPercentage: unknown
    remark: string
  }>
}

type Note = { marker: "†" | "!"; subject: string; text: string }

function buildNotes(rows: ReportRow[]): Note[] {
  const notes: Note[] = []

  for (const row of rows) {
    const byReason = new Map<string, string[]>()

    for (const item of row.report.unplaced) {
      const text = describeReason(item.reason)
      const list = byReason.get(text) ?? []

      list.push(
        `${item.name} (${formatMark(item.earned)}/${formatMark(item.outOf)})`
      )
      byReason.set(text, list)
    }

    for (const [text, items] of byReason) {
      notes.push({
        marker: "†",
        subject: row.subjectName,
        text: `${items.join(", ")} — not included in CA or Exam: ${text}. Counted in the Average.`,
      })
    }

    if (row.report.mismatch) {
      notes.push({
        marker: "!",
        subject: row.subjectName,
        text: "saved components do not add up to the saved Average. Recalculate results before issuing.",
      })
    }
  }

  return notes
}

export default function TermReportSheet({
  school,
  student,
  className,
  sessionName,
  termName,
  rows,
  overallAverage,
  overallPosition,
  classPopulation,
  isFinalized,
  finalizedOn,
  gradingScale,
}: TermReportSheetProps) {
  // When every subject shares the same maximum it is shown once in the column
  // heading; otherwise each cell carries its own "/ max".
  const caMax = uniformMax(rows.map((row) => row.report.ca?.outOf))
  const examMax = uniformMax(rows.map((row) => row.report.exam?.outOf))

  const notes = buildNotes(rows)
  const density = densityForLoad({
    subjects: rows.length,
    notes: notes.length,
    gradeCount: gradingScale.length,
  })

  return (
    <article
      className="tr-document"
      data-density={density}
      style={{ "--school-report-accent": school.reportAccentColor } as React.CSSProperties}
    >
      <section className="tr-paper">
        {/* A. SCHOOL HEADER */}
        <header className="tr-header">
          <div className="tr-logo">
            {school.logoUrl ? (
              <img src={school.logoUrl} alt={`${school.name} logo`} />
            ) : (
              <div className="tr-logo-empty" aria-hidden="true" />
            )}
          </div>

          <div className="tr-school">
            <h2>{school.name}</h2>
            {school.address && <p>{school.address}</p>}
            {school.code && <p>School Code: {school.code}</p>}
          </div>
        </header>

        <div className="tr-title">
          <h1>STUDENT TERM REPORT</h1>
          <p>
            {termName} · {sessionName} Session
          </p>
        </div>

        {/* B. STUDENT INFORMATION */}
        <section className="tr-student" aria-label="Student information">
          <dl className="tr-student-grid">
            <div className="tr-student-name">
              <dt>Student Name</dt>
              <dd>{student.name}</dd>
            </div>

            <div>
              <dt>Admission No.</dt>
              <dd>{student.admissionNo ?? "—"}</dd>
            </div>

            <div>
              <dt>Class</dt>
              <dd>{className}</dd>
            </div>

            <div>
              <dt>Session</dt>
              <dd>{sessionName}</dd>
            </div>

            <div>
              <dt>Term</dt>
              <dd>{termName}</dd>
            </div>
          </dl>

          {/* Passport slot is always reserved so the layout never shifts. */}
          <div className="tr-passport">
            {student.photoUrl ? (
              <img
                src={student.photoUrl}
                alt={`${student.name} passport photograph`}
              />
            ) : (
              <span>
                Passport
                <br />
                Photo
              </span>
            )}
          </div>
        </section>

        {/* C. ACADEMIC PERFORMANCE */}
        <section className="tr-performance" aria-label="Academic performance">
          <table className="tr-table">
            <thead>
              <tr>
                <th scope="col" className="tr-col-subject">
                  Subject
                </th>
                <th scope="col" className="tr-num">
                  CA
                  {caMax !== null && <small>/{formatMark(caMax)}</small>}
                </th>
                <th scope="col" className="tr-num">
                  Exam Score
                  {examMax !== null && <small>/{formatMark(examMax)}</small>}
                </th>
                <th scope="col" className="tr-num">
                  Average
                  <small>%</small>
                </th>
                <th scope="col" className="tr-center">
                  Grade
                </th>
                <th scope="col" className="tr-num">
                  Position
                </th>
              </tr>
            </thead>

            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="tr-empty">
                    No subject results have been saved for this term.
                  </td>
                </tr>
              )}

              {rows.map((row) => {
                const hasUnplaced = row.report.unplaced.length > 0

                return (
                  <tr key={row.id}>
                    <th scope="row" className="tr-subject">
                      {row.subjectName}
                      {hasUnplaced && <sup className="tr-flag">†</sup>}
                      {row.report.mismatch && (
                        <sup className="tr-flag">!</sup>
                      )}
                    </th>

                    <td className="tr-num">
                      {row.report.ca ? (
                        <>
                          {formatMark(row.report.ca.earned)}
                          {caMax === null && (
                            <small>/{formatMark(row.report.ca.outOf)}</small>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>

                    <td className="tr-num">
                      {row.report.exam ? (
                        <>
                          {formatMark(row.report.exam.earned)}
                          {examMax === null && (
                            <small>/{formatMark(row.report.exam.outOf)}</small>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>

                    <td className="tr-num tr-average">
                      {formatMark(row.percentage)}
                    </td>

                    <td className="tr-center">
                      <span className="tr-grade">{row.grade}</span>
                    </td>

                    <td className="tr-num">{ordinal(row.position)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>

        {notes.length > 0 && (
          <ul className="tr-notes" aria-label="Notes on this report">
            {notes.map((note, index) => (
              <li key={index}>
                <strong>{note.marker}</strong> <strong>{note.subject}:</strong>{" "}
                {note.text}
              </li>
            ))}
          </ul>
        )}

        {/* D. PERFORMANCE SUMMARY */}
        <section className="tr-summary" aria-label="Performance summary">
          <div className="tr-summary-primary">
            <span>Overall Average</span>
            <strong>{formatMark(overallAverage)}%</strong>
          </div>

          <div>
            <span>Overall Position</span>
            <strong>{ordinal(overallPosition)}</strong>
          </div>

          <div>
            <span>Class Population</span>
            <strong>{classPopulation}</strong>
          </div>

          <div>
            <span>Subjects</span>
            <strong>{rows.length}</strong>
          </div>
        </section>

        {/* Grading key (saved school grading scale) */}
        {gradingScale.length > 0 && (
          <ul className="tr-key" aria-label="Grading key">
            {gradingScale.map((item) => (
              <li key={item.grade}>
                <strong>{item.grade}</strong>{" "}
                {formatMark(item.minPercentage)}–
                {formatMark(item.maxPercentage)}% {item.remark}
              </li>
            ))}
          </ul>
        )}

        {/* E. COMMENTS AND SIGNATURES */}
        <section className="tr-comments">
          <div className="tr-comment">
            <h3>Class Teacher&apos;s Remark</h3>
            <div className="tr-comment-space" />
            <div className="tr-signature">
              <span>Signature</span>
              <span>Date</span>
            </div>
          </div>

          <div className="tr-comment">
            <h3>Head Teacher&apos;s Remark</h3>
            <div className="tr-comment-space" />
            <div className="tr-signature">
              <span>Signature</span>
              <span>Date</span>
            </div>
          </div>
        </section>

        <footer className="tr-footer">
          {!isFinalized && (
            <strong className="tr-draft">DRAFT — NOT AN OFFICIAL RESULT</strong>
          )}
          <span>
            {school.name} · {termName} · {sessionName}
            {finalizedOn && ` · Finalized ${finalizedOn}`}
          </span>
        </footer>
      </section>
    </article>
  )
}
