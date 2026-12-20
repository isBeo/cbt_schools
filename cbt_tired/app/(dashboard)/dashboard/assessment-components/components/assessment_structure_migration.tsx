
type Props = {
  sessionName: string | null
  termName: string | null
}

export default function AssessmentStructureMigration({
  sessionName,
  termName,
}: Props) {
  return (
    <section className="space-y-5 rounded-xl border p-5">
      <div>
        <h2 className="text-lg font-semibold">
          Legacy Assessment Migration Disabled
        </h2>

        <p className="mt-1 text-sm text-muted-foreground">
          This historical migration is no longer available. Results
          Compilation V1 now manages assessment configurations for each
          class, subject, academic session and term.
        </p>
      </div>

      <div className="rounded-lg bg-muted/50 p-4">
        <p className="text-sm font-medium">Academic period</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {sessionName && termName
            ? `${sessionName} · ${termName}`
            : "No current academic period is available."}
        </p>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">
          Current assessment configuration
        </h3>

        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>CBT Objective: 20 marks, 20%.</li>
          <li>Manual Objective: 20 marks, 20%.</li>
          <li>No Objective: excluded; Theory becomes 60 marks, 60%.</li>
          <li>First Test: 10 marks, 10%.</li>
          <li>Second Test: 15 marks, 15%.</li>
          <li>Assignment: 5 marks, 5%.</li>
          <li>Class Activities: 10 marks, 10%.</li>
        </ul>
      </div>

      <div className="rounded-lg border p-4">
        <p className="text-sm font-medium">
          No database operation is available here.
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Existing assessment components, learner scores, CBT examinations,
          questions, attempts, submitted answers, CBT results and compiled
          term results are not modified by this page.
        </p>
      </div>
    </section>
  )
}
