"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { saveSubjectAssessmentScores } from "@/app/actions/learner-assessment"

type Source = "MANUAL" | "CBT" | "CBT_PENDING"

type Component = {
  id: number
  name: string
  maxScore: number
  weightPercentage: number
  source: Source
}

type LearnerRow = {
  id: number
  name: string
  admissionNo: string | null
  scores: Record<number, number | null>
  sources: Record<number, Source>
}

type ScoreCell = {
  studentId: number
  assessmentComponentId: number
  score: number | null
  manualObjectiveFallback?: boolean
}

export default function SubjectScoreGrid({
  classId,
  subjectId,
  className,
  subjectName,
  components,
  learners,
}: {
  classId: number
  subjectId: number
  className: string
  subjectName: string
  components: Component[]
  learners: LearnerRow[]
}) {
  const router = useRouter()

  const initial = useMemo(
    () =>
      Object.fromEntries(
        learners.map((learner) => [
          learner.id,
          Object.fromEntries(
            components.map((component) => [
              component.id,
              learner.scores[component.id] == null
                ? ""
                : String(learner.scores[component.id]),
            ])
          ),
        ])
      ),
    [learners, components]
  )

  const initialFallbacks = useMemo(
    () =>
      Object.fromEntries(
        learners.map((learner) => [
          learner.id,
          Object.fromEntries(
            components.map((component) => [
              component.id,
              learner.sources[component.id] === "CBT_PENDING" &&
                learner.scores[component.id] != null,
            ])
          ),
        ])
      ),
    [learners, components]
  )

  const [values, setValues] =
    useState<Record<number, Record<number, string>>>(initial)
  const [fallbacks, setFallbacks] =
    useState<Record<number, Record<number, boolean>>>(initialFallbacks)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")
  const [isError, setIsError] = useState(false)

  const changed = useMemo(() => {
    const cells: ScoreCell[] = []

    for (const learner of learners) {
      for (const component of components) {
        const source = learner.sources[component.id] ?? component.source
        const isFallback = source === "CBT_PENDING"

        if (source === "CBT") continue
        if (isFallback && !fallbacks[learner.id]?.[component.id]) continue

        const value = values[learner.id]?.[component.id] ?? ""
        const original =
          learner.scores[component.id] == null
            ? ""
            : String(learner.scores[component.id])

        if (value === original) continue

        cells.push({
          studentId: learner.id,
          assessmentComponentId: component.id,
          score: value.trim() === "" ? null : Number(value),
          ...(isFallback ? { manualObjectiveFallback: true } : {}),
        })
      }
    }

    return cells
  }, [values, fallbacks, learners, components])

  const invalid = changed.find((cell) => {
    if (cell.score === null) return false

    const component = components.find(
      (item) => item.id === cell.assessmentComponentId
    )

    return (
      !component ||
      !Number.isFinite(cell.score) ||
      cell.score < 0 ||
      cell.score > component.maxScore
    )
  })

  async function save() {
    if (saving || changed.length === 0 || invalid) return

    setSaving(true)
    setMessage("")
    setIsError(false)

    try {
      const result = await saveSubjectAssessmentScores({
        classId,
        subjectId,
        scores: changed,
      })

      setMessage(result.message)
      setIsError(!result.success)

      if (result.success) router.refresh()
    } catch {
      setMessage("Unable to save these scores. Please try again.")
      setIsError(true)
    } finally {
      setSaving(false)
    }
  }

  const completed = learners.reduce((count, learner) => {
    return (
      count +
      components.filter((component) => {
        const source = learner.sources[component.id] ?? component.source

        if (
          source === "CBT_PENDING" &&
          !fallbacks[learner.id]?.[component.id]
        ) {
          return false
        }

        const value =
          source === "CBT"
            ? learner.scores[component.id]
            : (values[learner.id]?.[component.id] ?? "").trim() === ""
              ? null
              : Number(values[learner.id]?.[component.id])

        return (
          value !== null &&
          value !== undefined &&
          Number.isFinite(value) &&
          value >= 0 &&
          value <= component.maxScore
        )
      }).length
    )
  }, 0)

  const totalCells = learners.length * components.length

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            {className} — {subjectName}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Enter scores across the class. Submitted CBT Objective scores remain
            read-only. You can enable manual input for learners awaiting CBT.
          </p>
        </div>

        <div className="rounded-lg bg-muted px-3 py-2 text-sm">
          <span className="font-semibold tabular-nums">
            {completed}/{totalCells}
          </span>
          <span className="ml-1 text-muted-foreground">cells complete</span>
        </div>
      </div>

      {message && (
        <p
          role="status"
          className={`rounded-lg border p-3 text-sm ${
            isError
              ? "border-destructive/40 text-destructive"
              : "border-green-600/30 text-green-700"
          }`}
        >
          {message}
        </p>
      )}

      {invalid && (
        <p className="text-sm text-destructive">
          One or more entries exceed their component maximum or contain an
          invalid number.
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <table className="min-w-full border-collapse text-left text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="sticky left-0 z-10 min-w-48 border-b bg-muted px-3 py-3">
                Learner
              </th>

              {components.map((component) => (
                <th key={component.id} className="min-w-36 border-b px-3 py-3">
                  <span className="block font-semibold">{component.name}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    Max {component.maxScore} · {component.weightPercentage}%
                  </span>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {learners.map((learner) => (
              <tr key={learner.id} className="border-b last:border-0">
                <th className="sticky left-0 z-10 bg-card px-3 py-3 font-medium">
                  <span className="block">{learner.name}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {learner.admissionNo ?? "No admission number"}
                  </span>
                </th>

                {components.map((component) => {
                  const source =
                    learner.sources[component.id] ?? component.source

                  const value = values[learner.id]?.[component.id] ?? ""

                  const number = value.trim() === "" ? null : Number(value)

                  const fallbackEnabled =
                    fallbacks[learner.id]?.[component.id] ?? false

                  const editable =
                    source === "MANUAL" ||
                    (source === "CBT_PENDING" && fallbackEnabled)

                  const hasError =
                    editable &&
                    number !== null &&
                    (!Number.isFinite(number) ||
                      number < 0 ||
                      number > component.maxScore)

                  return (
                    <td key={component.id} className="px-2 py-2">
                      {source === "CBT" ? (
                        <div className="min-w-28 rounded-md bg-muted/60 px-2 py-2 font-medium tabular-nums">
                          {learner.scores[component.id] ?? "—"}
                          <span className="mt-1 block text-xs font-normal text-muted-foreground">
                            Submitted CBT
                          </span>
                        </div>
                      ) : source === "CBT_PENDING" && !fallbackEnabled ? (
                        <div className="min-w-32 space-y-2">
                          <span className="block text-xs text-amber-700">
                            Awaiting CBT
                          </span>
                          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                            <input
                              type="checkbox"
                              checked={false}
                              onChange={() =>
                                setFallbacks((current) => ({
                                  ...current,
                                  [learner.id]: {
                                    ...current[learner.id],
                                    [component.id]: true,
                                  },
                                }))
                              }
                              className="h-4 w-4 accent-primary"
                            />
                            Manual Input
                          </label>
                        </div>
                      ) : (
                        <div className="min-w-32 space-y-2">
                          {source === "CBT_PENDING" && (
                            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-primary">
                              <input
                                type="checkbox"
                                checked={fallbackEnabled}
                                onChange={(event) =>
                                  setFallbacks((current) => ({
                                    ...current,
                                    [learner.id]: {
                                      ...current[learner.id],
                                      [component.id]: event.target.checked,
                                    },
                                  }))
                                }
                                className="h-4 w-4 accent-primary"
                              />
                              Manual Input
                            </label>
                          )}

                          <input
                            aria-label={`${learner.name} — ${component.name}`}
                            type="number"
                            min="0"
                            max={component.maxScore}
                            step="0.01"
                            inputMode="decimal"
                            value={value}
                            aria-invalid={hasError}
                            onChange={(event) =>
                              setValues((current) => ({
                                ...current,
                                [learner.id]: {
                                  ...current[learner.id],
                                  [component.id]: event.target.value,
                                },
                              }))
                            }
                            className={`h-10 w-28 rounded-md border bg-background px-2 tabular-nums outline-none focus:border-primary ${
                              hasError ? "border-destructive" : "border-input"
                            }`}
                            placeholder="—"
                          />
                        </div>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {changed.length} unsaved change{changed.length === 1 ? "" : "s"}.
          Leave an enabled manual-input cell blank to clear its saved score.
        </p>

        <button
          type="button"
          onClick={save}
          disabled={saving || changed.length === 0 || Boolean(invalid)}
          className="h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving
            ? "Saving…"
            : `Save ${changed.length} change${changed.length === 1 ? "" : "s"}`}
        </button>
      </div>
    </section>
  )
}
