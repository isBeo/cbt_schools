"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { confirmExamReplacement } from "@/app/actions/exam"

type Props = {
  oldExamId: number
  replacementExamId: number
}

export function ConfirmExamReplacementButton({
  oldExamId,
  replacementExamId,
}: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState("")

  function handleConfirm() {
    const confirmed = window.confirm(
      "Confirm this examination as the replacement? This records an administrative relationship only. Existing attempts, answers and results will not be moved or deleted."
    )

    if (!confirmed) return

    setError("")
    startTransition(async () => {
      try {
        await confirmExamReplacement(oldExamId, replacementExamId)
        router.refresh()
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to confirm this examination replacement."
        )
      }
    })
  }

  return (
    <div className="space-y-2 pl-3 pt-2">
      <button
        type="button"
        onClick={handleConfirm}
        disabled={isPending}
        className="rounded-md border border-primary px-3 py-2 text-sm font-medium disabled:opacity-50"
      >
        {isPending ? "Confirming..." : "Confirm as replacement"}
      </button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  )
}
