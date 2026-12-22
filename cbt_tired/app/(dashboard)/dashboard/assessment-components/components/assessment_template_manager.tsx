
"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  applyAssessmentTemplate,
  createDefaultAssessmentTemplate,
} from "../actions"
import { Button } from "@/components/ui/button"

type TemplateComponent = {
  id: number
  code: string
  name: string
  maxScore: number
  weightPercentage: number
  sortOrder: number
}

type Pair = {
  classId: number
  subjectId: number
  className: string
  subjectName: string
  existingComponentCount: number
}

type Props = {
  template: {
    id: number
    name: string
    version: number
    components: TemplateComponent[]
  } | null
  pairs: Pair[]
  hasCurrentSession: boolean
}

export default function AssessmentTemplateManager({
  template,
  pairs,
  hasCurrentSession,
}: Props) {
  const router = useRouter()

  const [message, setMessage] = useState("")
  const [isPending, startTransition] = useTransition()

  const readyPairs = pairs.filter(
    (pair) => pair.existingComponentCount === 0
  )

  const skippedPairs = pairs.length - readyPairs.length

  function handleCreateTemplate() {
    setMessage("")

    startTransition(async () => {
      try {
        const result = await createDefaultAssessmentTemplate()

        setMessage(result.message)

        if (result.success) {
          router.refresh()
        }
      } catch (error) {
        console.error("Create assessment template:", error)
        setMessage("Unable to create the assessment template.")
      }
    })
  }

  function handleApplyTemplate() {
    if (readyPairs.length === 0) {
      setMessage("There are no unconfigured class-subject pairs to apply.")
      return
    }

    const confirmed = window.confirm(
      `Apply this assessment template to ${readyPairs.length} unconfigured class-subject pair(s)? Existing configurations will be preserved.`
    )

    if (!confirmed) return

    setMessage("Applying assessment template...")

    startTransition(async () => {
      try {
        const result = await applyAssessmentTemplate()

        setMessage(result.message)

        if (result.success) {
          router.refresh()
        }
      } catch (error) {
        console.error("Apply assessment template:", error)
        setMessage("Unable to apply the assessment template.")
      }
    })
  }

  return (
    <section className="space-y-5 rounded-xl border p-5">
      <div>
        <h2 className="text-lg font-semibold">Assessment Template</h2>

        <p className="mt-1 text-sm text-muted-foreground">
          Configure the school's standard assessment structure once, then
          apply it to eligible class-subject combinations.
        </p>
      </div>

      {!template ? (
        <div className="space-y-3">
          <p className="text-sm">
            No active assessment template has been created for this school.
          </p>

          <Button
            type="button"
            disabled={isPending}
            onClick={handleCreateTemplate}
          >
            {isPending
              ? "Creating..."
              : "Create Default Assessment Template"}
          </Button>
        </div>
      ) : (
        <>
          <div>
            <p className="font-medium">
              {template.name} — Version {template.version}
            </p>

            <div className="mt-3 overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="p-3 text-left">Component</th>
                    <th className="p-3 text-left">Maximum Score</th>
                    <th className="p-3 text-left">Weight</th>
                  </tr>
                </thead>

                <tbody>
                  {template.components.map((component) => (
                    <tr key={component.id} className="border-t">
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

            <p className="mt-2 text-sm font-medium">
              Total weight:{" "}
              {template.components.reduce(
                (total, item) => total + item.weightPercentage,
                0
              )}
              %
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-medium">
              Class-subject application preview
            </h3>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3">
                <p className="text-2xl font-semibold">{pairs.length}</p>
                <p className="text-xs text-muted-foreground">
                  Assigned pairs found
                </p>
              </div>

              <div className="rounded-lg border p-3">
                <p className="text-2xl font-semibold">
                  {readyPairs.length}
                </p>
                <p className="text-xs text-muted-foreground">
                  Eligible for application
                </p>
              </div>

              <div className="rounded-lg border p-3">
                <p className="text-2xl font-semibold">
                  {skippedPairs}
                </p>
                <p className="text-xs text-muted-foreground">
                  Existing configurations to preserve
                </p>
              </div>
            </div>

            {pairs.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No class-subject teacher assignments were found. Assign
                teachers to classes and subjects before applying this template.
              </p>
            ) : (
              <div className="max-h-80 overflow-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      <th className="p-3 text-left">Class</th>
                      <th className="p-3 text-left">Subject</th>
                      <th className="p-3 text-left">Status</th>
                    </tr>
                  </thead>

                  <tbody>
                    {pairs.map((pair) => (
                      <tr
                        key={`${pair.classId}-${pair.subjectId}`}
                        className="border-t"
                      >
                        <td className="p-3">{pair.className}</td>
                        <td className="p-3">{pair.subjectName}</td>
                        <td className="p-3">
                          {pair.existingComponentCount === 0 ? (
                            <span className="font-medium text-green-600">
                              Ready
                            </span>
                          ) : (
                            <span className="text-amber-600">
                              Preserve ({pair.existingComponentCount} existing)
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Button
              type="button"
              disabled={
                isPending ||
                !hasCurrentSession ||
                readyPairs.length === 0
              }
              onClick={handleApplyTemplate}
            >
              {isPending
                ? "Applying..."
                : `Apply Template to ${readyPairs.length} Eligible Pair(s)`}
            </Button>

            {!hasCurrentSession && (
              <p className="text-sm text-amber-600">
                Configure the current academic session and term before
                applying the template.
              </p>
            )}
          </div>
        </>
      )}

      {message && (
        <p
          aria-live="polite"
          role="status"
          className="rounded-lg border bg-muted/40 p-3 text-sm font-medium"
        >
          {message}
        </p>
      )}
    </section>
  )
}
