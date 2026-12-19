"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { abandonExamAttempt } from "@/app/actions/exam"

type Props = {
  attemptId: number
}

export function AbandonAttemptButton({ attemptId }: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")

  function handleAbandon() {
    const normalizedReason = reason.trim()
    if (normalizedReason.length < 5) {
      setError("Enter a reason of at least 5 characters.")
      return
    }

    const confirmed = window.confirm(
      "Abandon this empty attempt? The student will be allowed to start a new attempt. This cannot be undone."
    )

    if (!confirmed) return

    setError("")
    startTransition(async () => {
      try {
        await abandonExamAttempt(attemptId, normalizedReason)
        router.refresh()
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to abandon this attempt."
        )
      }
    })
  }

  return (
    <div className="max-w-xl space-y-2 rounded-md border border-destructive/30 p-3">
      <p className="text-sm font-medium">
        Administrative status change: IN PROGRESS → ABANDONED
      </p>
      <label htmlFor={`abandon-reason-${attemptId}`} className="block text-sm">
        Reason for abandoning this empty attempt
      </label>
      <textarea
        id={`abandon-reason-${attemptId}`}
        value={reason}
        onChange={(event) => setReason(event.target.value.slice(0, 500))}
        maxLength={500}
        rows={2}
        placeholder="e.g. Learner started the wrong examination; no answers were saved."
        className="w-full rounded-md border bg-background px-3 py-2 text-sm"
      />
      <p className="text-xs text-muted-foreground">
        {reason.trim().length}/500 characters · Minimum 5
      </p>
      <button
        type="button"
        onClick={handleAbandon}
        disabled={isPending || reason.trim().length < 5}
        className="rounded-md border border-destructive px-3 py-2 text-sm font-medium text-destructive disabled:opacity-50"
      >
        {isPending ? "Processing..." : "Abandon and allow retake"}
      </button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}
