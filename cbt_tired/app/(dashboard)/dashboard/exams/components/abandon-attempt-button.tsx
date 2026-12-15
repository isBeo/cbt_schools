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
  const [error, setError] = useState("")

  function handleAbandon() {
    const confirmed = window.confirm(
      "Abandon this empty attempt? The student will be allowed to start a new attempt. This cannot be undone."
    )

    if (!confirmed) return

    setError("")
    startTransition(async () => {
      try {
        await abandonExamAttempt(attemptId)
        router.refresh()
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "Unable to abandon this attempt."
        )
      }
    })
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleAbandon}
        disabled={isPending}
        className="rounded-md border border-destructive px-3 py-2 text-sm font-medium text-destructive disabled:opacity-50"
      >
        {isPending ? "Processing..." : "Abandon and allow retake"}
      </button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}
