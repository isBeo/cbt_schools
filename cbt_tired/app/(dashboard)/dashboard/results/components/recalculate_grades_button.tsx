
"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { recalculateExistingGrades } from "../actions"

export default function RecalculateGradesButton() {
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState("")

  function handleRecalculate() {
    const confirmed = window.confirm(
      "Recalculate all existing examination grades for your school using the current grading scale? Scores and percentages will not be changed."
    )

    if (!confirmed) return

    setMessage("")

    startTransition(async () => {
      const result = await recalculateExistingGrades()
      setMessage(result.message)
    })
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        onClick={handleRecalculate}
        disabled={isPending}
      >
        {isPending ? "Recalculating grades..." : "Recalculate Existing Grades"}
      </Button>

      {message && (
        <p className="text-sm text-muted-foreground" role="status">
          {message}
        </p>
      )}
    </div>
  )
}
