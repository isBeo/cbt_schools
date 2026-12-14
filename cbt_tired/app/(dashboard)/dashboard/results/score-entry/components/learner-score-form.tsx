"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  ClipboardCheck,
  Loader2,
  LockKeyhole,
  Save,
  Sparkles,
} from "lucide-react"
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
  const [scores, setScores] = useState<Record<number, string>>(() =>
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
  const [openComponentId, setOpenComponentId] = useState<number | null>(
    () =>
      components.find(
        (component) => component.source === "MANUAL" && component.score === null
      )?.id ?? null
  )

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
    return rawValue !== "" && !isValidScore(Number(rawValue), component.maxScore)
  })

  const availableTotal = components.reduce((total, component) => {
    let value: number | null = null
    if (component.source === "CBT" || component.source === "MANUAL_LOCKED") {
      value = isValidScore(component.score, component.maxScore)
        ? component.score
        : null
    } else if (component.source === "MANUAL") {
      value = getManualValue(component)
    }
    return total + (value ?? 0)
  }, 0)

  const weightedPercentage = components.reduce((total, component) => {
    let value: number | null = null
    if (component.source === "CBT" || component.source === "MANUAL_LOCKED") {
      value = isValidScore(component.score, component.maxScore)
        ? component.score
        : null
    } else if (component.source === "MANUAL") {
      value = getManualValue(component)
    }
    if (value === null || component.maxScore <= 0) return total
    return total + (value / component.maxScore) * component.weightPercentage
  }, 0)

  const completedCount = components.filter((component) => {
    if (component.source === "CBT_PENDING") return false
    if (component.source === "CBT" || component.source === "MANUAL_LOCKED") {
      return isValidScore(component.score, component.maxScore)
    }
    return getManualValue(component) !== null
  }).length

  const progress = components.length
    ? Math.round((completedCount / components.length) * 100)
    : 0

  const allComplete =
    components.length > 0 &&
    invalidComponents.length === 0 &&
    completedCount === components.length

  const grade = allComplete
    ? gradingScales.find(
        (item) =>
          weightedPercentage >= item.minPercentage &&
          weightedPercentage <= item.maxPercentage
      )
    : null

  const changedComponents = useMemo(
    () =>
      components.filter((component) => {
        if (component.source !== "MANUAL") return false
        const currentValue = scores[component.id]?.trim() ?? ""
        const originalValue =
          component.score === null ? "" : String(component.score)
        return currentValue !== originalValue
      }),
    [components, scores]
  )

  async function handleSaveAll() {
    if (isSaving || changedComponents.length === 0) return

    if (invalidComponents.length > 0) {
      const component = invalidComponents[0]
      setError(true)
      setMessage(
        `${component.name}: enter a score between 0 and ${component.maxScore}.`
      )
      return
    }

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
      setMessage("Unable to save the scores. Please try again.")
    } finally {
      setIsSaving(false)
    }
  }

  if (components.length === 0) {
    return (
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
        No active assessment components are configured for this subject in the
        current academic period.
      </div>
    )
  }

  return (
    <section className="space-y-5 rounded-2xl border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-primary">
            <ClipboardCheck className="size-5" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em]">
              Score workspace
            </span>
          </div>
          <h2 className="mt-2 text-xl font-bold">Assessment Scores</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {learnerName} <span aria-hidden="true">·</span> {subjectName}
          </p>
        </div>
        <div className="rounded-xl bg-primary/5 px-3 py-2 text-sm">
          <p className="text-xs text-muted-foreground">Entry progress</p>
          <p className="mt-0.5 font-semibold tabular-nums">
            {completedCount} of {components.length} complete
          </p>
        </div>
      </div>

      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Assessment score completion"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {message && (
        <div
          aria-live="polite"
          className={`flex items-start gap-2 rounded-xl border p-3 text-sm animate-in fade-in slide-in-from-top-1 duration-200 ${
            error
              ? "border-destructive/40 bg-destructive/5 text-destructive"
              : "border-green-600/30 bg-green-600/5 text-green-700 dark:text-green-400"
          }`}
        >
          {error ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          )}
          <span>{message}</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {components.map((component, index) => {
          const isCbt = component.source === "CBT"
          const isLocked = component.source === "MANUAL_LOCKED"
          const isPending = component.source === "CBT_PENDING"
          const isManual = component.source === "MANUAL"
          const rawValue = scores[component.id]?.trim() ?? ""
          const hasInvalidValue =
            isManual &&
            rawValue !== "" &&
            !isValidScore(Number(rawValue), component.maxScore)
          const complete =
            !isPending &&
            (isCbt || isLocked
              ? isValidScore(component.score, component.maxScore)
              : getManualValue(component) !== null)

          return (
            <div
              key={component.id}
              className={`overflow-hidden rounded-xl border transition-all duration-200 ${
                hasInvalidValue
                  ? "border-destructive/60 bg-destructive/[0.03]"
                  : complete
                    ? "border-green-600/25 bg-green-600/[0.025]"
                    : "bg-card hover:border-primary/40"
              }`}
              style={{ animationDelay: `${index * 45}ms` }}
            >
              <button
                type="button"
                aria-expanded={openComponentId === component.id}
                aria-controls={`score-panel-${component.id}`}
                onClick={() =>
                  setOpenComponentId((current) =>
                    current === component.id ? null : component.id
                  )
                }
                className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-muted/40 sm:p-4"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex size-8 shrink-0 items-center justify-center rounded-full ${
                      hasInvalidValue
                        ? "bg-destructive/10 text-destructive"
                        : complete
                          ? "bg-green-600/10 text-green-700 dark:text-green-400"
                          : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {hasInvalidValue ? (
                      <AlertCircle className="size-4" />
                    ) : complete ? (
                      <Check className="size-4" />
                    ) : (
                      <Circle className="size-3" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      {component.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Max {component.maxScore} marks · {component.weightPercentage}% weight
                      {complete && (
                        <span className="font-medium text-green-700 dark:text-green-400">
                          {" "}· {isCbt ? "CBT score" : "Score entered"}
                        </span>
                      )}
                      {isPending && (
                        <span className="font-medium text-amber-700 dark:text-amber-400">
                          {" "}· Awaiting CBT
                        </span>
                      )}
                    </span>
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums">
                    {isCbt || isLocked
                      ? component.score ?? "—"
                      : rawValue || "—"}
                  </span>
                  <ChevronDown
                    className={`size-4 text-muted-foreground transition-transform duration-200 ${
                      openComponentId === component.id ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>

              <div
                id={`score-panel-${component.id}`}
                hidden={openComponentId !== component.id}
                className="border-t px-3 pb-4 pt-3 sm:px-4"
              >
                {isCbt && (
                  <p className="mb-3 flex items-center gap-1.5 text-xs font-medium text-green-700 dark:text-green-400">
                    <CheckCircle2 className="size-3.5" />
                    Retrieved automatically from CBT
                  </p>
                )}
                {isPending && (
                  <p className="mb-3 flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                    <AlertCircle className="size-3.5" />
                    Awaiting submitted CBT result; manual entry is disabled.
                  </p>
                )}
                {isLocked && (
                  <p className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <LockKeyhole className="size-3.5" />
                    Manual entry is locked
                  </p>
                )}
                <label
                  htmlFor={`score-${component.id}`}
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  {isCbt || isLocked ? "Recorded score" : "Enter score"}
                </label>
                <input
                  id={`score-${component.id}`}
                  type="number"
                  min="0"
                  max={component.maxScore}
                  step="0.01"
                  inputMode="decimal"
                  aria-invalid={hasInvalidValue}
                  disabled={!isManual || isSaving}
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
                  onBlur={() => {
                    if (
                      isManual &&
                      rawValue !== "" &&
                      isValidScore(Number(rawValue), component.maxScore)
                    ) {
                      setOpenComponentId((current) =>
                        current === component.id ? null : current
                      )
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault()
                      if (
                        rawValue !== "" &&
                        isValidScore(Number(rawValue), component.maxScore)
                      ) {
                        setOpenComponentId(null)
                      }
                    }
                  }}
                  placeholder={
                    isCbt
                      ? "CBT score"
                      : isPending
                        ? "Awaiting CBT"
                        : isLocked
                          ? "Locked"
                          : `0 – ${component.maxScore}`
                  }
                  className={`h-12 w-full rounded-lg border bg-background px-3 text-base font-semibold tabular-nums outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:bg-muted/70 ${
                    hasInvalidValue
                      ? "border-destructive focus:border-destructive focus:ring-destructive/15"
                      : "border-input"
                  }`}
                />
                {hasInvalidValue && (
                  <p className="mt-1.5 text-xs text-destructive">
                    Enter a value from 0 to {component.maxScore}.
                  </p>
                )}
                {isManual && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Press Enter or move to the next field to close this panel.
                  </p>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="rounded-2xl bg-muted/45 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary" />
          <h3 className="font-semibold">Live subject summary</h3>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Available marks</p>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {availableTotal.toFixed(2)}
              <span className="text-sm font-medium text-muted-foreground">
                {" "}/ {totalMaximum}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Weighted total</p>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {weightedPercentage.toFixed(2)}
              <span className="text-sm font-medium text-muted-foreground">
                {" "}/ 100
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Saved previously</p>
            <p className="mt-1 text-lg font-bold tabular-nums">
              {components.filter((component) => component.score !== null).length}
              <span className="text-sm font-medium text-muted-foreground">
                {" "}/ {components.length}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Grade preview</p>
            <p className="mt-1 text-lg font-bold">{grade?.grade ?? "Pending"}</p>
          </div>
        </div>

        {Math.abs(totalWeight - 100) > 0.000001 && (
          <p className="mt-4 flex items-start gap-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            Active component weights total {totalWeight.toFixed(2)}%. They must
            total exactly 100%.
          </p>
        )}
        {invalidComponents.length > 0 && (
          <p className="mt-3 text-sm text-destructive">
            Correct the highlighted scores before saving.
          </p>
        )}
        {allComplete && !grade && (
          <p className="mt-3 text-sm text-amber-700">
            No grading scale matches this percentage.
          </p>
        )}
        {grade && (
          <p className="mt-3 text-sm text-muted-foreground">{grade.remark}</p>
        )}
        {!allComplete && (
          <p className="mt-3 text-xs text-muted-foreground">
            The grade preview becomes final when every required score is
            entered or retrieved from CBT.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {changedComponents.length > 0
            ? `${changedComponents.length} unsaved change${changedComponents.length === 1 ? "" : "s"}`
            : "All current entries are saved."}
        </p>
        <button
          type="button"
          onClick={handleSaveAll}
          disabled={
            isSaving ||
            changedComponents.length === 0 ||
            invalidComponents.length > 0
          }
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {isSaving ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Saving scores…
            </>
          ) : (
            <>
              <Save className="size-4" />
              Save {changedComponents.length > 0 ? `${changedComponents.length} changes` : "scores"}
            </>
          )}
        </button>
      </div>
    </section>
  )
}
