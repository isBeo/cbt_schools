"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { saveSubjectAssessmentScores } from "@/app/actions/learner-assessment"

type Component = {
  id: number
  name: string
  maxScore: number
  weightPercentage: number
  source: "MANUAL" | "CBT" | "CBT_PENDING"
}

type LearnerRow = {
  id: number
  name: string
  admissionNo: string | null
  scores: Record<number, number | null>
}

export default function SubjectScoreGrid({
  className,
  subjectName,
  components,
  learners,
}: {
  className: string
  subjectName: string
  components: Component[]
  learners: LearnerRow[]
}) {
  const router = useRouter()
  const initial = useMemo(() => Object.fromEntries(
    learners.map((learner) => [
      learner.id,
      Object.fromEntries(components.map((component) => [
        component.id,
        learner.scores[component.id] == null ? "" : String(learner.scores[component.id]),
      ])),
    ])
  ), [learners, components])
  const [values, setValues] = useState<Record<number, Record<number, string>>>(initial)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")
  const [isError, setIsError] = useState(false)

  const changed = useMemo(() => {
    const cells: { studentId: number; assessmentComponentId: number; score: number | null }[] = []
    for (const learner of learners) {
      for (const component of components) {
        if (component.source !== "MANUAL") continue
        const value = values[learner.id]?.[component.id] ?? ""
        const original = learner.scores[component.id] == null
          ? ""
          : String(learner.scores[component.id])
        if (value === original) continue
        cells.push({
          studentId: learner.id,
          assessmentComponentId: component.id,
          score: value.trim() === "" ? null : Number(value),
        })
      }
    }
    return cells
  }, [values, learners, components])

  const invalid = changed.find((cell) => {
    if (cell.score === null) return false
    const component = components.find((item) => item.id === cell.assessmentComponentId)
    return !component || !Number.isFinite(cell.score) || cell.score < 0 || cell.score > component.maxScore
  })

  async function save() {
    if (saving || changed.length === 0 || invalid) return
    setSaving(true)
    setMessage("")
    setIsError(false)
    try {
      const result = await saveSubjectAssessmentScores({
        classId: Number(new URLSearchParams(window.location.search).get("classId")),
        subjectId: Number(new URLSearchParams(window.location.search).get("subjectId")),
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

  const completed = learners.reduce((count, learner) =>
    count + components.filter((component) => {
      if (component.source === "CBT_PENDING") return false
      const value = component.source === "CBT"
        ? learner.scores[component.id]
        : (values[learner.id]?.[component.id] ?? "").trim() === ""
          ? null
          : Number(values[learner.id]?.[component.id])
      return value !== null && value !== undefined && Number.isFinite(value) && value >= 0 && value <= component.maxScore
    }).length, 0)
  const totalCells = learners.length * components.length

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{className} — {subjectName}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Enter scores across the class. CBT Objective cells are read-only.
          </p>
        </div>
        <div className="rounded-lg bg-muted px-3 py-2 text-sm">
          <span className="font-semibold tabular-nums">{completed}/{totalCells}</span>
          <span className="ml-1 text-muted-foreground">cells complete</span>
        </div>
      </div>

      {message && (
        <p role="status" className={`rounded-lg border p-3 text-sm ${isError ? "border-destructive/40 text-destructive" : "border-green-600/30 text-green-700"}`}>
          {message}
        </p>
      )}

      {invalid && (
        <p className="text-sm text-destructive">
          One or more entries exceed their component maximum or contain an invalid number.
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <table className="min-w-full border-collapse text-left text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="sticky left-0 z-10 min-w-48 border-b bg-muted px-3 py-3">Learner</th>
              {components.map((component) => (
                <th key={component.id} className="min-w-32 border-b px-3 py-3">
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
                  const value = values[learner.id]?.[component.id] ?? ""
                  const number = value.trim() === "" ? null : Number(value)
                  const hasError = component.source === "MANUAL" &&
                    number !== null &&
                    (!Number.isFinite(number) || number < 0 || number > component.maxScore)
                  return (
                    <td key={component.id} className="px-2 py-2">
                      {component.source === "MANUAL" ? (
                        <input
                          aria-label={`${learner.name} — ${component.name}`}
                          type="number"
                          min="0"
                          max={component.maxScore}
                          step="0.01"
                          inputMode="decimal"
                          value={value}
                          aria-invalid={hasError}
                          onChange={(event) => setValues((current) => ({
                            ...current,
                            [learner.id]: {
                              ...current[learner.id],
                              [component.id]: event.target.value,
                            },
                          }))}
                          className={`h-10 w-28 rounded-md border bg-background px-2 tabular-nums outline-none focus:border-primary ${hasError ? "border-destructive" : "border-input"}`}
                          placeholder="—"
                        />
                      ) : (
                        <div className="min-w-28 rounded-md bg-muted/60 px-2 py-2 tabular-nums">
                          {component.source === "CBT"
                            ? learner.scores[component.id] ?? <span className="text-xs text-amber-700">Awaiting CBT</span>
                            : <span className="text-xs text-amber-700">Awaiting CBT</span>}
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
          {changed.length} unsaved change{changed.length === 1 ? "" : "s"}. Leave a cell blank to clear its saved manual score.
        </p>
        <button
          type="button"
          onClick={save}
          disabled={saving || changed.length === 0 || Boolean(invalid)}
          className="h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "Saving…" : `Save ${changed.length} change${changed.length === 1 ? "" : "s"}`}
        </button>
      </div>
    </section>
  )
}
