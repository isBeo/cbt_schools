"use client"

import type { ReactNode } from "react"

type Props = {
  sessionName: string | null
  termName: string | null
  templateReady: boolean
  templateComponents: {
    name: string
    maxScore: number
    weightPercentage: number
  }[]
  counts: {
    assessmentComponents: number
    manualExams: number
    manualScores: number
    compiledReports: number
    cbtExams: number
    reconnectableCbtExams: number
    cbtExamsRequiringReview: number
    examsLinkedOutsideCurrentComponents: number
    unassignedCbtExams: number
  }
  pairs: {
    classId: number
    subjectId: number
    className: string
    subjectName: string
    existingComponentCount: number
    hasAssignment: boolean
    cbtExamCount: number
    cbtAllocatedMarks: number
    reconnectableCbtExamCount: number
    externallyLinkedCbtExamCount: number
    exceedsExaminationLimit: boolean
  }[]
}

export default function AssessmentResetPreview({
  sessionName,
  termName,
}: Props): ReactNode {
  return (
    <section className="space-y-4 rounded-xl border border-amber-300 p-5">
      <div>
        <h2 className="text-lg font-semibold">Legacy Results Reset Disabled</h2>

        <p className="mt-1 text-sm text-muted-foreground">
          The previous reset operation uses an obsolete five-component
          assessment structure and is incompatible with Results Compilation V1.
        </p>
      </div>

      <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">
          Assessment reset is temporarily unavailable.
        </p>

        <p className="mt-2">
          No assessment components, learner scores, CBT examinations, attempts,
          answers, submitted results or compiled term results will be deleted or
          recreated by this operation.
        </p>
      </div>

      <div className="space-y-1 text-sm">
        <p>
          <strong>Current session:</strong> {sessionName ?? "Not configured"}
        </p>

        <p>
          <strong>Current term:</strong> {termName ?? "Not configured"}
        </p>
      </div>

      <p className="text-sm text-muted-foreground">
        Results V1 uses subject-specific assessment configurations, Objective
        modes, Theory allocations and saved learner assessment scores. Any
        future reset or cleanup operation must respect those records and protect
        finalized results.
      </p>
    </section>
  )
}
