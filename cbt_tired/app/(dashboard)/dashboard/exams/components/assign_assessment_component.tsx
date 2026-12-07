
"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { assignExamAssessmentComponent } from "@/app/actions/assign-exam-component"

type AssessmentComponentOption = {
  id: number
  name: string
  maxScore: number
  sessionName: string
  termName: string
}

type Props = {
  examId: number
  currentComponentId: number | null
  currentComponentName: string | null
  components: AssessmentComponentOption[]
}

export default function AssignAssessmentComponent({
  examId,
  currentComponentId,
  currentComponentName,
  components,
}: Props) {
  const [componentId, setComponentId] = useState("")
  const [message, setMessage] = useState("")
  const [isPending, startTransition] = useTransition()

  function handleAssign() {
    const selectedId = Number(componentId)

    if (!Number.isInteger(selectedId) || selectedId <= 0) {
      setMessage("Select an assessment component first.")
      return
    }

    const confirmed = window.confirm(
      "Assign this examination to the selected assessment component? Existing student scores and attempts will not be changed."
    )

    if (!confirmed) return

    startTransition(async () => {
      const result = await assignExamAssessmentComponent(
        examId,
        selectedId
      )

      setMessage(result.message)

      if (result.success) {
        setComponentId("")
      }
    })
  }

  if (currentComponentId !== null) {
    return (
      <span className="text-sm font-medium">
        {currentComponentName ?? "Already assigned"}
      </span>
    )
  }

  if (components.length === 0) {
    return (
      <span className="text-xs text-muted-foreground">
        No matching components
      </span>
    )
  }

  return (
    <div className="min-w-[220px] space-y-2">
      <select
        value={componentId}
        onChange={(event) => {
          setComponentId(event.target.value)
          setMessage("")
        }}
        disabled={isPending}
        className="h-9 w-full rounded-md border bg-background px-2 text-sm"
      >
        <option value="">Select component</option>

        {components.map((component) => (
          <option key={component.id} value={component.id}>
            {component.name} ({component.maxScore} marks)
          </option>
        ))}
      </select>

      <Button
        size="sm"
        onClick={handleAssign}
        disabled={isPending || !componentId}
      >
        {isPending ? "Assigning..." : "Assign Component"}
      </Button>

      {message && (
        <p className="text-xs text-muted-foreground">{message}</p>
      )}
    </div>
  )
}
