"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  updateSubjectObjectiveConfiguration,
  type ObjectiveExamMode,
} from "@/app/actions/subject-assessment-configuration"

type ComponentSetting = {
  id: number
  name: string
  code: string | null
  isActive: boolean
  maxScore: number
  weightPercentage: number
}

type Props = {
  classId: number
  subjectId: number
  sessionId: number
  termId: number
  objectiveExamMode: ObjectiveExamMode
  usesCbtObjective: boolean
  components: ComponentSetting[]
}

const MODE_OPTIONS: {
  value: ObjectiveExamMode
  label: string
  description: string
}[] = [
  {
    value: "CBT",
    label: "CBT Objective",
    description: "Objective scores come from submitted CBT results.",
  },
  {
    value: "MANUAL",
    label: "Manual Objective",
    description: "Objective scores are entered manually.",
  },
  {
    value: "NONE",
    label: "No Objective",
    description: "Objective is excluded and Theory uses 60 marks / 60%.",
  },
  {
    value: "CUSTOM",
    label: "Custom Examination",
    description: "Configure the existing assessment components.",
  },
]

export default function SubjectAssessmentConfiguration({
  classId,
  subjectId,
  sessionId,
  termId,
  objectiveExamMode,
  usesCbtObjective,
  components,
}: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [mode, setMode] = useState<ObjectiveExamMode>(objectiveExamMode)
  const [useCbt, setUseCbt] = useState(usesCbtObjective)
  const [settings, setSettings] = useState<ComponentSetting[]>(components)
  const [message, setMessage] = useState("")
  const [success, setSuccess] = useState(false)

  const activeWeight = useMemo(
    () =>
      settings
        .filter((component) => component.isActive)
        .reduce((total, component) => total + component.weightPercentage, 0),
    [settings]
  )

  const objective = settings.find((component) => component.code === "Obj")

  const updateComponent = (
    id: number,
    changes: Partial<ComponentSetting>
  ) => {
    setSettings((current) =>
      current.map((component) =>
        component.id === id ? { ...component, ...changes } : component
      )
    )
  }

  const handleModeChange = (nextMode: ObjectiveExamMode) => {
    setMode(nextMode)
    setMessage("")
    setSuccess(false)

    if (nextMode === "CBT") setUseCbt(true)
    else if (nextMode === "MANUAL" || nextMode === "NONE") setUseCbt(false)
  }

  const handleSave = () => {
    setMessage("")
    setSuccess(false)

    if (mode === "CUSTOM") {
      const activeComponents = settings.filter(
        (component) => component.isActive
      )

      if (activeComponents.length === 0) {
        setMessage("Activate at least one assessment component.")
        return
      }

      if (
        activeComponents.some(
          (component) =>
            component.maxScore <= 0 || component.weightPercentage <= 0
        )
      ) {
        setMessage(
          "Every active component must have a maximum mark and a positive weight."
        )
        return
      }

      if (Math.abs(activeWeight - 100) > 0.000001) {
        setMessage(
          `Active component weights must total 100%. Current total: ${activeWeight.toFixed(2)}%.`
        )
        return
      }

      if (
        useCbt &&
        !settings.some(
          (component) => component.code === "Obj" && component.isActive
        )
      ) {
        setMessage(
          "Activate the Objective component before selecting CBT Objective."
        )
        return
      }
    }

    const selectedLabel =
      MODE_OPTIONS.find((option) => option.value === mode)?.label ?? mode

    const confirmed = window.confirm(
      `Change this subject's assessment configuration to "${selectedLabel}"?\n\n` +
        "The system will check existing scores, CBT examinations and finalized results. " +
        "Conflicting records will be protected; no scores or CBT records will be deleted."
    )

    if (!confirmed) return

    startTransition(async () => {
      const result = await updateSubjectObjectiveConfiguration({
        classId,
        subjectId,
        sessionId,
        termId,
        objectiveExamMode: mode,
        usesCbtObjective: mode === "CBT" ? true : mode === "CUSTOM" ? useCbt : false,
        // Theory remains part of the assessment. There is no Theory Yes/No setting.
        hasTheory: true,
        ...(mode === "CUSTOM"
          ? {
              components: settings.map((component) => ({
                id: component.id,
                isActive: component.isActive,
                maxScore: component.maxScore,
                weightPercentage: component.weightPercentage,
              })),
            }
          : {}),
        confirmChange: true,
      })

      setMessage(result.message)
      setSuccess(result.success)

      if (result.success) {
        router.refresh()
      }
    })
  }

  return (
    <section className="space-y-5 rounded-xl border bg-card p-4 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">
          Assessment Configuration
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Select how this subject should be assessed for the current term.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="space-y-1.5">
          <label
            htmlFor="objectiveExamMode"
            className="text-sm font-medium"
          >
            Examination mode
          </label>

          <select
            id="objectiveExamMode"
            value={mode}
            onChange={(event) =>
              handleModeChange(event.target.value as ObjectiveExamMode)
            }
            disabled={isPending}
            className="h-11 w-full rounded-md border bg-background px-3 text-sm"
          >
            {MODE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={isPending}
          className="h-11 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Saving configuration..." : "Save configuration"}
        </button>
      </div>

      <p className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
        {MODE_OPTIONS.find((option) => option.value === mode)?.description}
      </p>

      {mode === "CBT" && (
        <div className="rounded-lg border p-3 text-sm">
          <p className="font-medium">CBT Objective is enabled.</p>
          <p className="mt-1 text-muted-foreground">
            Submitted CBT results take priority. Manual Objective entry remains
            available only as the existing fallback when a learner has no
            submitted CBT result.
          </p>
        </div>
      )}

      {mode === "MANUAL" && (
        <div className="rounded-lg border p-3 text-sm">
          <p className="font-medium">Manual Objective is enabled.</p>
          <p className="mt-1 text-muted-foreground">
            Objective scores are entered through the learner score-entry
            workflow.
          </p>
        </div>
      )}

      {mode === "NONE" && (
        <div className="rounded-lg border p-3 text-sm">
          <p className="font-medium">Objective is excluded.</p>
          <p className="mt-1 text-muted-foreground">
            Theory remains active at 60 marks and 60%. The other four standard
            component allocations remain unchanged.
          </p>
        </div>
      )}

      {mode === "CUSTOM" && (
        <div className="space-y-4">
          <div>
            <h3 className="font-medium">Custom assessment components</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Activate the components to use and set their maximum marks and
              percentage weights. Active weights must total 100%.
            </p>
          </div>

          <div className="space-y-3">
            {settings.map((component) => (
              <div
                key={component.id}
                className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_110px_110px] sm:items-end"
              >
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={component.isActive}
                      disabled={isPending}
                      onChange={(event) =>
                        updateComponent(component.id, {
                          isActive: event.target.checked,
                        })
                      }
                      className="size-4 accent-primary"
                    />
                    {component.name}
                  </label>

                  <p className="text-xs text-muted-foreground">
                    {component.code
                      ? `Component code: ${component.code}`
                      : "Existing assessment component"}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={`max-${component.id}`}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Maximum marks
                  </label>
                  <input
                    id={`max-${component.id}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={component.maxScore}
                    disabled={isPending || !component.isActive}
                    onChange={(event) =>
                      updateComponent(component.id, {
                        maxScore: Number(event.target.value),
                      })
                    }
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm disabled:opacity-50"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={`weight-${component.id}`}
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Weight (%)
                  </label>
                  <input
                    id={`weight-${component.id}`}
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={component.weightPercentage}
                    disabled={isPending || !component.isActive}
                    onChange={(event) =>
                      updateComponent(component.id, {
                        weightPercentage: Number(event.target.value),
                      })
                    }
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm disabled:opacity-50"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
            <div>
              <p className="text-sm font-medium">Active weight total</p>
              <p className="text-xs text-muted-foreground">
                Must equal 100% before saving.
              </p>
            </div>

            <p
              className={`text-lg font-semibold tabular-nums ${
                Math.abs(activeWeight - 100) < 0.000001
                  ? "text-emerald-600"
                  : "text-amber-600"
              }`}
            >
              {activeWeight.toFixed(2)}%
            </p>
          </div>

          {objective?.isActive && (
            <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
              <input
                type="checkbox"
                checked={useCbt}
                disabled={isPending}
                onChange={(event) => setUseCbt(event.target.checked)}
                className="mt-0.5 size-4 accent-primary"
              />
              <span>
                <span className="font-medium">Use CBT for Objective</span>
                <span className="mt-1 block text-muted-foreground">
                  Submitted CBT Objective results take priority over manual
                  fallback scores.
                </span>
              </span>
            </label>
          )}

          <p className="text-xs text-muted-foreground">
            Custom mode changes the existing components only. It does not
            create new component types.
          </p>
        </div>
      )}

      {message && (
        <p
          role="status"
          className={`rounded-lg border p-3 text-sm ${
            success
              ? "border-emerald-500/40 bg-emerald-500/10"
              : "border-destructive/40 bg-destructive/10"
          }`}
        >
          {message}
        </p>
      )}
    </section>
  )
}