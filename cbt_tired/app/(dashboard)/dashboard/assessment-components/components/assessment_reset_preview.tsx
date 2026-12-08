"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { resetCurrentTermAssessments } from "../actions"

type PairPreview = {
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
}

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
  pairs: PairPreview[]
}

const CONFIRMATION_PHRASE = "RESET CURRENT TERM RESULTS"

export default function AssessmentResetPreview({
  sessionName,
  termName,
  templateReady,
  templateComponents,
  counts,
  pairs,
}: Props) {
  const [confirmation, setConfirmation] = useState("")
  const [message, setMessage] = useState("")
  const [isPending, startTransition] = useTransition()

  const overLimitPairs = pairs.filter(
    (pair) => pair.exceedsExaminationLimit
  )

  const pairsWithoutAssignments = pairs.filter(
    (pair) => !pair.hasAssignment && pair.cbtExamCount > 0
  )

  const totalWeight = templateComponents.reduce(
    (total, component) => total + component.weightPercentage,
    0
  )

  const displayedExamTotal = pairs.reduce(
    (total, pair) => total + pair.cbtExamCount,
    0
  )

  const displayedReconnectableTotal = pairs.reduce(
    (total, pair) => total + pair.reconnectableCbtExamCount,
    0
  )

  const totalsReconcile =
    displayedExamTotal === counts.cbtExams &&
    displayedReconnectableTotal === counts.reconnectableCbtExams &&
    counts.reconnectableCbtExams + counts.cbtExamsRequiringReview ===
      counts.cbtExams

  const hasReviewIssues =
    counts.cbtExamsRequiringReview > 0 ||
    counts.examsLinkedOutsideCurrentComponents > 0 ||
    overLimitPairs.length > 0

  const canReset =
    Boolean(sessionName) &&
    Boolean(termName) &&
    templateReady &&
    pairs.length > 0 &&
    totalsReconcile &&
    !hasReviewIssues &&
    confirmation.trim() === CONFIRMATION_PHRASE && 
    !isPending

  function handleReset() {
    if (!canReset) return

    const confirmed = window.confirm(
      "This will permanently delete the current-term assessment components, manual examinations, manual scores and compiled term reports. Existing CBT examinations and their saved results will be preserved. Continue?"
    )

    if (!confirmed) return

    setMessage("")

    const expectedSnapshot = {
      counts: {
        ...counts,
      },
      pairCount: pairs.length,
      newComponentCount: pairs.length * 5,
      pairs: pairs.map((pair) => ({
        classId: pair.classId,
        subjectId: pair.subjectId,
        existingComponentCount: pair.existingComponentCount,
        hasAssignment: pair.hasAssignment,
        cbtExamCount: pair.cbtExamCount,
        cbtAllocatedMarks: pair.cbtAllocatedMarks,
        reconnectableCbtExamCount:
          pair.reconnectableCbtExamCount,
        externallyLinkedCbtExamCount:
          pair.externallyLinkedCbtExamCount,
        exceedsExaminationLimit: pair.exceedsExaminationLimit,
      })),
    }

    startTransition(async () => {
      const result = await resetCurrentTermAssessments(
  CONFIRMATION_PHRASE,
  expectedSnapshot
)

      setMessage(result.message)

      if (result.success) {
        window.location.reload()
      }
    })
  }

  return (
    <section className="space-y-5 rounded-xl border border-amber-300 p-5">
      <div>
        <h2 className="text-lg font-semibold">Results Reset Preview</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Review the current-term records and the proposed replacement
          before confirming the reset.
        </p>
        <p className="mt-2 text-sm font-medium">
          Session: {sessionName ?? "Not configured"} · Term:{" "}
          {termName ?? "Not configured"}
        </p>
      </div>

      {!sessionName || !termName ? (
        <p className="text-sm text-amber-700">
          Configure the current academic session and term before reviewing
          a reset.
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Existing assessment components", counts.assessmentComponents],
              ["Manual examinations to delete", counts.manualExams],
              ["Manual scores to delete", counts.manualScores],
              ["Compiled reports to delete", counts.compiledReports],
              ["CBT examinations to preserve", counts.cbtExams],
              [
                "CBT examinations safe to reconnect",
                counts.reconnectableCbtExams,
              ],
              [
                "CBT examinations requiring review",
                counts.cbtExamsRequiringReview,
              ],
              ["Distinct class-subject pairs", pairs.length],
              ["New components to create", pairs.length * 5],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border p-3">
                <p className="text-2xl font-semibold">{value}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>

          <div className="space-y-2 rounded-lg border p-4">
            <h3 className="font-medium">CBT preservation checks</h3>

            <p className="text-sm">
              CBT examinations linked outside the current term configuration:{" "}
              <strong>{counts.examsLinkedOutsideCurrentComponents}</strong>
            </p>

            <p className="text-sm">
              CBT examinations in pairs without teacher assignments:{" "}
              <strong>{counts.unassignedCbtExams}</strong>
            </p>

            <p className="text-sm">
              Class-subject pairs exceeding the 60-mark Examination allocation:{" "}
              <strong>{overLimitPairs.length}</strong>
            </p>

            <div className="rounded-lg border p-3 text-sm">
              <p>
                CBT examinations in allocation table:{" "}
                <strong>
                  {displayedExamTotal} / {counts.cbtExams}
                </strong>
              </p>

              <p>
                Safe reconnections in table:{" "}
                <strong>
                  {displayedReconnectableTotal} /{" "}
                  {counts.reconnectableCbtExams}
                </strong>
              </p>

              {totalsReconcile ? (
                <p className="mt-2 font-medium text-green-700">
                  All CBT examination counts reconcile.
                </p>
              ) : (
                <p className="mt-2 font-medium text-red-700">
                  CBT counts do not reconcile. Do not proceed.
                </p>
              )}
            </div>

            {pairsWithoutAssignments.length > 0 && (
              <p className="text-sm text-muted-foreground">
                CBT-only pairs are included in the new template application.
                A teacher assignment is not required for safe CBT reconnection.
              </p>
            )}

            {hasReviewIssues && (
              <p className="text-sm font-medium text-amber-700">
                Reset is blocked until every CBT allocation and external
                component link requiring review has been resolved.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="font-medium">New assessment template</h3>

            {!templateReady ? (
              <p className="text-sm text-amber-700">
                The active template does not match the approved
                five-component structure.
              </p>
            ) : (
              <p className="text-sm text-green-700">
                The active template matches the approved five-component
                structure and totals 100%.
              </p>
            )}

            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="p-3 text-left">Component</th>
                    <th className="p-3 text-left">Maximum</th>
                    <th className="p-3 text-left">Weight</th>
                  </tr>
                </thead>

                <tbody>
                  {templateComponents.map((component) => (
                    <tr key={component.name} className="border-t">
                      <td className="p-3">{component.name}</td>
                      <td className="p-3">{component.maxScore}</td>
                      <td className="p-3">
                        {component.weightPercentage}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-sm font-medium">
              Total weight: {totalWeight}%
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-medium">
              Class-subject CBT allocation review
            </h3>

            <div className="max-h-96 overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted">
                  <tr>
                    <th className="p-3 text-left">Class</th>
                    <th className="p-3 text-left">Subject</th>
                    <th className="p-3 text-left">Existing components</th>
                    <th className="p-3 text-left">CBT exams</th>
                    <th className="p-3 text-left">Allocation</th>
                    <th className="p-3 text-left">Safe to reconnect</th>
                    <th className="p-3 text-left">Outside links</th>
                    <th className="p-3 text-left">Status</th>
                  </tr>
                </thead>

                <tbody>
                  {pairs.map((pair) => {
                    const requiresReview =
                      pair.exceedsExaminationLimit ||
                      pair.externallyLinkedCbtExamCount > 0

                    const status = requiresReview
                      ? "Requires review"
                      : pair.hasAssignment
                        ? "Ready"
                        : "CBT-only pair — included"

                    return (
                      <tr
                        key={`${pair.classId}-${pair.subjectId}`}
                        className="border-t"
                      >
                        <td className="p-3">{pair.className}</td>
                        <td className="p-3">{pair.subjectName}</td>
                        <td className="p-3">
                          {pair.existingComponentCount}
                        </td>
                        <td className="p-3">{pair.cbtExamCount}</td>
                        <td className="p-3">
                          {pair.cbtAllocatedMarks} / 60
                        </td>
                        <td className="p-3">
                          {pair.reconnectableCbtExamCount}
                        </td>
                        <td className="p-3">
                          {pair.externallyLinkedCbtExamCount}
                        </td>
                        <td className="p-3">
                          <span
                            className={
                              requiresReview
                                ? "font-medium text-amber-700"
                                : "font-medium text-green-700"
                            }
                          >
                            {status}
                          </span>
                        </td>
                      </tr>
                    )
                  })}

                  {pairs.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="p-4 text-center text-muted-foreground"
                      >
                        No class-subject combinations found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-amber-300 p-4">
            <div className="text-sm">
              <strong>Important: this operation is destructive.</strong>

              <p className="mt-1">
                It deletes the current-term assessment components, manual
                examinations, manual scores and compiled term reports.
                It preserves CBT examinations, questions, learner attempts,
                answers and saved CBT scores.
              </p>

              <p className="mt-2">
                It creates five new assessment components for every distinct
                teacher-assigned or CBT class-subject pair and reconnects
                eligible CBT examinations to the new Examination component.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="reset-confirmation"
                className="text-sm font-medium"
              >
                Type exactly: {CONFIRMATION_PHRASE}
              </label>

              <Input
                id="reset-confirmation"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                placeholder={CONFIRMATION_PHRASE}
                disabled={isPending}
              />
            </div>

            <Button
              type="button"
              variant="destructive"
              disabled={!canReset}
              onClick={handleReset}
            >
              {isPending
                ? "Resetting..."
                : "Confirm and Reset Current Term"}
            </Button>

            {message && (
              <p aria-live="polite" className="text-sm font-medium">
                {message}
              </p>
            )}

            <p className="text-xs text-muted-foreground">
              The server rechecks the current session, template, CBT links,
              allocations and the exact preview snapshot before making
              database changes.
            </p>
          </div>
        </>
      )}
    </section>
  )
}