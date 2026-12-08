
"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { restoreStudent } from "@/app/actions/student"

export default function RestoreStudent({
  studentId,
  studentName,
}: {
  studentId: number
  studentName: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState("")

  function handleRestore() {
    const confirmed = window.confirm(
      `Restore ${studentName}?\n\nThe student will return to the active student list and their login access will be re-enabled.`
    )

    if (!confirmed) return

    setMessage("")

    startTransition(async () => {
      const result = await restoreStudent(studentId)

      setMessage(result.message)

      if (result.success) {
        router.refresh()
      }
    })
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={handleRestore}
        disabled={isPending}
        className="rounded-md border px-3 py-1.5 text-xs font-medium transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? "Restoring..." : "Restore"}
      </button>

      {message && (
        <p className="max-w-52 text-xs text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  )
}
