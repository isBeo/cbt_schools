"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  updateSubjectObjectiveConfiguration,
  type ObjectiveExamMode,
} from "@/app/actions/subject-assessment-configuration"

type ConfigurationComponent = {
  id: number
  name: string
  maxScore: number
  weightPercentage: number
  sortOrder: number
  isActive: boolean
  code: string
}

type ObjectiveConfigurationControlProps = {
  classId: number
  subjectId: number
  sessionId: number
  termId: number
  objectiveExamMode: ObjectiveExamMode
  usesCbtObjective: boolean
  hasTheory: boolean
  components: ConfigurationComponent[]
}

export default function ObjectiveConfigurationControl({
  classId,
  subjectId,
  sessionId,
  termId,
  objectiveExamMode: initialMode,
  usesCbtObjective: initialUsesCbtObjective,
  hasTheory: initialHasTheory,
  components,
}: ObjectiveConfigurationControlProps) {
  const router = useRouter()

  const [objectiveExamMode, setObjectiveExamMode] =
    useState<ObjectiveExamMode>(initialMode)

  const [hasTheory, setHasTheory] = useState(initialHasTheory)
  const [customComponents, setCustomComponents] = useState(() =>
    components.map((component) => ({ ...component }))
  )
  const [customUsesCbtObjective, setCustomUsesCbtObjective] = useState(
    initialUsesCbtObjective
  )

  const [message, setMessage] = useState("")
  const [messageType, setMessageType] = useState<"success" | "error" | "">("")

  const [isPending, startTransition] = useTransition()

  const objective = components.find((component) => component.code === "Obj")

  const theory = components.find((component) => component.code === "Theory")

  const objectiveEnabled = objectiveExamMode !== "NONE"

  const objectiveMaximum = !objectiveEnabled ? 0 : hasTheory ? 20 : 60

  const theoryMaximum = !hasTheory ? 0 : objectiveEnabled ? 40 : 60

  const usesCbtObjective =
    objectiveExamMode === "CUSTOM"
      ? customUsesCbtObjective
      : objectiveExamMode === "CBT"

  function handleSave() {
    setMessage("")
    setMessageType("")

    if (objectiveExamMode !== "CUSTOM" && (!objective || !theory)) {
      setMessage(
        "Objective and Theory components could not be found. Refresh the page and try again."
      )
      setMessageType("error")
      return
    }

    if (
      objectiveExamMode !== "CUSTOM" &&
      !hasTheory &&
      objectiveExamMode === "NONE"
    ) {
      setMessage(
        "You cannot disable both Objective and Theory examinations. Select CBT or paper-and-pencil Objective."
      )
      setMessageType("error")
      return
    }

    const confirmed = window.confirm(
      "Are you sure you want to update the assessment configuration for this class and subject?"
    )

    if (!confirmed) return

    const customSettings =
      objectiveExamMode === "CUSTOM"
        ? customComponents.map((component) => ({
            id: component.id,
            isActive: component.isActive,
            maxScore: component.isActive ? component.maxScore : 0,
            weightPercentage: component.isActive
              ? component.weightPercentage
              : 0,
          }))
        : undefined

    startTransition(async () => {
      try {
        const result = await updateSubjectObjectiveConfiguration({
          classId,
          subjectId,
          sessionId,
          termId,
          objectiveExamMode,
          usesCbtObjective:
            objectiveExamMode === "CUSTOM"
              ? customUsesCbtObjective
              : usesCbtObjective,
          hasTheory,
          components: customSettings,
          confirmChange: true,
        })

        if (!result?.success) {
          setMessage(
            result?.message ??
              "The assessment configuration could not be saved."
          )
          setMessageType("error")
          return
        }

        setMessage(
          result.message ?? "Assessment configuration saved successfully."
        )
        setMessageType("success")

        router.refresh()
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "An unexpected error occurred while saving."
        )
        setMessageType("error")
      }
    })
  }

  return (
    <section className="space-y-5 rounded-xl border bg-card p-4 sm:p-5">
      <div>
        <h2 className="text-base font-semibold">Assessment Configuration</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure the Objective and Theory examinations for this entire class
          and subject.
        </p>
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">1. Objective examination</p>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
            <input
              type="radio"
              name="objectiveExamMode"
              value="CBT"
              checked={objectiveExamMode === "CBT"}
              onChange={() => setObjectiveExamMode("CBT")}
              disabled={isPending}
              className="mt-1"
            />
            <span>
              <span className="block text-sm font-medium">CBT Objective</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                Retrieve Objective scores from submitted CBT results.
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
            <input
              type="radio"
              name="objectiveExamMode"
              value="MANUAL"
              checked={objectiveExamMode === "MANUAL"}
              onChange={() => setObjectiveExamMode("MANUAL")}
              disabled={isPending}
              className="mt-1"
            />
            <span>
              <span className="block text-sm font-medium">
                Paper-and-pencil Objective
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                Enter Objective scores manually.
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
            <input
              type="radio"
              name="objectiveExamMode"
              value="CUSTOM"
              checked={objectiveExamMode === "CUSTOM"}
              onChange={() => setObjectiveExamMode("CUSTOM")}
              disabled={isPending}
              className="mt-1"
            />
            <span>
              <span className="block text-sm font-medium">
                Custom assessment
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                Choose components and set their marks and weights to total 100%.
              </span>
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
            <input
              type="radio"
              name="objectiveExamMode"
              value="NONE"
              checked={objectiveExamMode === "NONE"}
              onChange={() => setObjectiveExamMode("NONE")}
              disabled={isPending}
              className="mt-1"
            />
            <span>
              <span className="block text-sm font-medium">
                No Objective examination
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                Objective is excluded and its marks move to Theory.
              </span>
            </span>
          </label>
        </div>

        {objectiveExamMode === "CUSTOM" && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
            This subject currently has a custom assessment configuration.
            Selecting one of the standard Objective options will replace that
            configuration.
          </p>
        )}
      </div>

      {objectiveExamMode === "CUSTOM" && (
        <div className="space-y-3 rounded-lg border p-4">
          <div>
            <h3 className="font-semibold">Custom component settings</h3>
            <p className="text-sm text-muted-foreground">
              Activate the components you use. Set each maximum mark and
              percentage weight. Active weights must add up to exactly 100%.
            </p>
          </div>

          <div className="space-y-3">
            {customComponents.map((component) => (
              <div
                key={component.id}
                className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_100px_120px] sm:items-center"
              >
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={component.isActive}
                    disabled={isPending}
                    onChange={(event) =>
                      setCustomComponents((current) =>
                        current.map((item) =>
                          item.id === component.id
                            ? { ...item, isActive: event.target.checked }
                            : item
                        )
                      )
                    }
                  />
                  {component.name}
                </label>
                <label className="text-xs text-muted-foreground">
                  Maximum marks
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={component.isActive ? component.maxScore : 0}
                    disabled={!component.isActive || isPending}
                    onChange={(event) =>
                      setCustomComponents((current) =>
                        current.map((item) =>
                          item.id === component.id
                            ? { ...item, maxScore: Number(event.target.value) }
                            : item
                        )
                      )
                    }
                    className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm"
                  />
                </label>
                <label className="text-xs text-muted-foreground">
                  Weight (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={component.isActive ? component.weightPercentage : 0}
                    disabled={!component.isActive || isPending}
                    onChange={(event) =>
                      setCustomComponents((current) =>
                        current.map((item) =>
                          item.id === component.id
                            ? {
                                ...item,
                                weightPercentage: Number(event.target.value),
                              }
                            : item
                        )
                      )
                    }
                    className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm"
                  />
                </label>
              </div>
            ))}
          </div>

          {customComponents.some(
            (component) => component.code === "Obj" && component.isActive
          ) && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={customUsesCbtObjective}
                disabled={isPending}
                onChange={(event) =>
                  setCustomUsesCbtObjective(event.target.checked)
                }
              />
              Retrieve Objective scores from submitted CBT results
            </label>
          )}

          <div className="rounded-md bg-muted p-3 text-sm">
            Active weight total:{" "}
            <strong>
              {customComponents
                .filter((component) => component.isActive)
                .reduce((sum, component) => sum + component.weightPercentage, 0)
                .toFixed(2)}
              %
            </strong>
            {Math.abs(
              customComponents
                .filter((component) => component.isActive)
                .reduce(
                  (sum, component) => sum + component.weightPercentage,
                  0
                ) - 100
            ) > 0.000001 && (
              <span className="ml-2 text-destructive">Must total 100%.</span>
            )}
          </div>
        </div>
      )}

      {objectiveExamMode !== "CUSTOM" && (
        <div className="space-y-3">
          <p className="text-sm font-medium">2. Theory examination</p>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
            <input
              type="checkbox"
              checked={hasTheory}
              onChange={(event) => setHasTheory(event.target.checked)}
              disabled={isPending}
              className="mt-1"
            />
            <span>
              <span className="block text-sm font-medium">
                This examination includes a Theory paper
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                Untick this only when there is no Theory examination.
              </span>
            </span>
          </label>
        </div>
      )}

      {objectiveExamMode !== "CUSTOM" && (
        <div className="rounded-lg bg-muted/50 p-4">
          <p className="text-sm font-semibold">Assessment allocation</p>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="rounded-lg border bg-background p-3">
              <p className="text-xs text-muted-foreground">Objective</p>
              <p className="mt-1 text-xl font-semibold">
                {objectiveMaximum} marks
              </p>
              <p className="text-xs text-muted-foreground">
                {objectiveMaximum}% weight
              </p>
              <p className="mt-1 text-xs">
                {!objectiveEnabled
                  ? "Not applicable"
                  : objectiveExamMode === "CBT"
                    ? "CBT scores"
                    : "Manual entry"}
              </p>
            </div>

            <div className="rounded-lg border bg-background p-3">
              <p className="text-xs text-muted-foreground">Theory</p>
              <p className="mt-1 text-xl font-semibold">
                {theoryMaximum} marks
              </p>
              <p className="text-xs text-muted-foreground">
                {theoryMaximum}% weight
              </p>
              <p className="mt-1 text-xs">
                {hasTheory ? "Enabled" : "Not applicable"}
              </p>
            </div>
          </div>

          <p className="mt-3 text-xs text-muted-foreground">
            First Test (10), Second Test (15), Assignment (5), and Class
            Activities (10) retain their existing allocations.
          </p>
        </div>
      )}

      {message && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-lg border p-3 text-sm ${
            messageType === "success"
              ? "border-green-600/30 bg-green-600/5 text-green-700 dark:text-green-400"
              : "border-destructive/30 bg-destructive/5 text-destructive"
          }`}
        >
          {message}
        </div>
      )}

      <button
        type="button"
        onClick={handleSave}
        disabled={isPending}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
      >
        {isPending && (
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent"
            aria-hidden="true"
          />
        )}
        {isPending ? "Saving configuration..." : "Save Configuration"}
      </button>
    </section>
  )
}
