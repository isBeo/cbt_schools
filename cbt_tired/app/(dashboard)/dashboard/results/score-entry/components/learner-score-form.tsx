
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { saveLearnerAssessmentScores } from "@/app/actions/learner-assessment"

type ScoreComponent = {
  id: number
  name: string
  code: string
  maxScore: number
  weightPercentage: number
  score: number | null
  source: "MANUAL" | "CBT" | "CBT_PENDING" | "MANUAL_LOCKED"
  manualObjectiveApproved?: boolean
}

type GradingScale = {
  grade: string
  minPercentage: number
  maxPercentage: number
  remark: string
}

type Props = {
  learnerId: number
  learnerName: string
  subjectName: string
  components: ScoreComponent[]
  gradingScales: GradingScale[]
}

function isValidScore(value: number | null | undefined, maximum: number) {
  return (
    value !== null &&
    value !== undefined &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= maximum
  )
}

export default function LearnerScoreForm({
  learnerId,
  learnerName,
  subjectName,
  components,
  gradingScales,
}: Props) {
  const router = useRouter()

  const [scores, setScores] = useState<Record<number, string>>(
    () =>
      Object.fromEntries(
        components.map((component) => [
          component.id,
          component.score === null ? "" : String(component.score),
        ])
      )
  )

  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState(false)

  const totalMaximum = components.reduce(
    (total, component) => total + component.maxScore,
    0
  )

  const totalWeight = components.reduce(
    (total, component) => total + component.weightPercentage,
    0
  )

  function getManualValue(component: ScoreComponent): number | null {
    const rawValue = scores[component.id]?.trim() ?? ""

    if (rawValue === "") return null

    const value = Number(rawValue)

    return isValidScore(value, component.maxScore) ? value : null
  }

  const invalidComponents = components.filter((component) => {
    if (component.source !== "MANUAL") return false

    const rawValue = scores[component.id]?.trim() ?? ""

    if (rawValue === "") return false

    return !isValidScore(Number(rawValue), component.maxScore)
  })

  const availableTotal = components.reduce((total, component) => {
    let value: number | null = null

    if (
      component.source === "CBT" ||
      component.source === "MANUAL_LOCKED"
    ) {
      value = isValidScore(component.score, component.maxScore)
        ? component.score
        : null
    } else if (component.source === "MANUAL") {
      value = getManualValue(component)
    }

    return total + (value ?? 0)
  }, 0)

  // Each component contributes according to its configured percentage weight.
  const weightedPercentage = components.reduce((total, component) => {
    let value: number | null = null

    if (
      component.source === "CBT" ||
      component.source === "MANUAL_LOCKED"
    ) {
      value = isValidScore(component.score, component.maxScore)
        ? component.score
        : null
    } else if (component.source === "MANUAL") {
      value = getManualValue(component)
    }

    if (value === null || component.maxScore <= 0) {
      return total
    }

    return (
      total +
      (value / component.maxScore) * component.weightPercentage
    )
  }, 0)

  const savedCount = components.filter(
    (component) => component.score !== null
  ).length

  const allComplete =
    components.length > 0 &&
    invalidComponents.length === 0 &&
    components.every((component) => {
      if (component.source === "CBT_PENDING") return false

      if (
        component.source === "CBT" ||
        component.source === "MANUAL_LOCKED"
      ) {
        return isValidScore(component.score, component.maxScore)
      }

      return getManualValue(component) !== null
    })

  const percentage = weightedPercentage

  const grade = allComplete
    ? gradingScales.find(
        (item) =>
          percentage >= item.minPercentage &&
          percentage <= item.maxPercentage
      )
    : null

  const changedComponents = components.filter((component) => {
    if (component.source !== "MANUAL") return false

    const currentValue = scores[component.id]?.trim() ?? ""
    const originalValue =
      component.score === null ? "" : String(component.score)

    return currentValue !== originalValue
  })

  async function handleSaveAll() {
    if (isSaving || changedComponents.length === 0) return

    if (invalidComponents.length > 0) {
      const component = invalidComponents[0]

      setError(true)
      setMessage(
        `${component.name}: the score must be between 0 and ${component.maxScore}.`
      )
      return
    }

    const confirmed = window.confirm(
      `Save ${changedComponents.length} changed assessment component(s) for ${learnerName}?`
    )

    if (!confirmed) return

    setIsSaving(true)
    setMessage("")
    setError(false)

    try {
      const result = await saveLearnerAssessmentScores({
        studentId: learnerId,
        scores: changedComponents.map((component) => {
          const rawValue = scores[component.id]?.trim() ?? ""

          return {
            assessmentComponentId: component.id,
            score: rawValue === "" ? null : Number(rawValue),
          }
        }),
      })

      if (!result.success) {
        setError(true)
        setMessage(result.message)
        return
      }

      setMessage(result.message)
      router.refresh()
    } catch {
      setError(true)
      setMessage("Unable to save the assessment scores. Please try again.")
    } finally {
      setIsSaving(false)
    }
  }

  if (components.length === 0) {
    return (
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
        No active assessment components are configured for this subject
        in the current academic period.
      </div>
    )
  }

  return (
    <section className="space-y-5 rounded-xl border bg-card p-4 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">Assessment Scores</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {learnerName} · {subjectName}
        </p>
      </div>

      {message && (
        <div
          aria-live="polite"
          className={`rounded-lg border p-3 text-sm ${
            error
              ? "border-destructive/40 bg-destructive/5"
              : "border-green-600/30 bg-green-600/5"
          }`}
        >
          {message}
        </div>
      )}

      <div className="space-y-3">
        {components.map((component) => {
          const isCbt = component.source === "CBT"
          const isLocked = component.source === "MANUAL_LOCKED"
          const isPending = component.source === "CBT_PENDING"
          const rawValue = scores[component.id]?.trim() ?? ""

          const hasInvalidValue =
            component.source === "MANUAL" &&
            rawValue !== "" &&
            !isValidScore(Number(rawValue), component.maxScore)

          return (
            <div
              key={component.id}
              className="rounded-lg border p-3 sm:p-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-medium">{component.name}</p>

                  <p className="text-xs text-muted-foreground">
                    Maximum score: {component.maxScore}
                  </p>

                  <p className="text-xs text-muted-foreground">
                    Weight: {component.weightPercentage}%
                  </p>

                  {isCbt && (
                    <p className="mt-1 text-xs font-medium text-green-700">
                      Automatically retrieved from CBT
                    </p>
                  )}

                  {isPending && (
                    <p className="mt-1 text-xs text-amber-700">
                      Awaiting submitted CBT result. Manual entry is disabled.
                    </p>
                  )}

                  {isLocked && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Manual entry is disabled
                    </p>
                  )}
                </div>

                <div className="sm:w-64">
                  <input
                    type="number"
                    min="0"
                    max={component.maxScore}
                    step="0.01"
                    inputMode="decimal"
                    aria-invalid={hasInvalidValue}
                    disabled={isCbt || isLocked || isPending || isSaving}
                    value={
                      isCbt || isLocked
                        ? component.score ?? ""
                        : scores[component.id] ?? ""
                    }
                    onChange={(event) => {
                      setScores((previous) => ({
                        ...previous,
                        [component.id]: event.target.value,
                      }))
                      setMessage("")
                      setError(false)
                    }}
                    placeholder={
                      isCbt
                        ? "CBT score"
                        : isPending
                          ? "Awaiting CBT"
                          : "Enter score"
                    }
                    className={`h-11 w-full min-w-0 rounded-md border bg-background px-3 text-sm disabled:bg-muted ${
                      hasInvalidValue
                        ? "border-destructive focus-visible:ring-destructive"
                        : "border-input"
                    }`}
                  />

                  {hasInvalidValue && (
                    <p className="mt-1 text-xs text-destructive">
                      Enter a value from 0 to {component.maxScore}.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="rounded-xl bg-muted/50 p-4">
        <h3 className="font-semibold">Subject Summary</h3>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">Available marks</p>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {availableTotal.toFixed(2)} / {totalMaximum}
            </p>
          </div>

          <div>
            <p className="text-xs text-muted-foreground">Weighted total</p>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {weightedPercentage.toFixed(2)} / 100
            </p>
          </div>

          <div>
            <p className="text-xs text-muted-foreground">Scores saved</p>
            <p className="mt-1 text-xl font-bold tabular-nums">
              {savedCount} / {components.length}
            </p>
          </div>

          <div>
            <p className="text-xs text-muted-foreground">Grade</p>
            <p className="mt-1 text-xl font-bold">
              {grade?.grade ?? "Pending"}
            </p>
          </div>
        </div>

        {Math.abs(totalWeight - 100) > 0.01 && (
          <p className="mt-3 text-sm text-destructive">
            The active assessment component weights total {totalWeight.toFixed(2)}%.
            They must total 100%.
          </p>
        )}

        {invalidComponents.length > 0 && (
          <p className="mt-3 text-sm text-destructive">
            Correct the highlighted scores before saving.
          </p>
        )}

        {allComplete && !grade && (
          <p className="mt-2 text-sm text-amber-700">
            No grading scale matches this percentage.
          </p>
        )}

        {grade && (
          <p className="mt-2 text-sm text-muted-foreground">
            {grade.remark}
          </p>
        )}

        {!allComplete && (
          <p className="mt-3 text-xs text-muted-foreground">
            The grade will be calculated when all required assessment
            scores have been entered or retrieved from CBT.
          </p>
        )}
      </div>

      <div className="border-t pt-4">
        <button
          type="button"
          onClick={handleSaveAll}
          disabled={
            isSaving ||
            changedComponents.length === 0 ||
            invalidComponents.length > 0
          }
          className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {isSaving ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
              Saving all scores...
            </>
          ) : (
            "Save All Scores"
          )}
        </button>

        {!isSaving && changedComponents.length > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            {changedComponents.length} changed component(s) ready to save.
          </p>
        )}
      </div>
    </section>
  )
}
