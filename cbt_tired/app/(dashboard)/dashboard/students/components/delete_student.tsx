
"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { archiveStudent } from "@/app/actions/student"

export default function ArchiveStudent({
  studentId,
  studentName,
}: {
  studentId: number
  studentName: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState("")

  function handleArchive() {
    const confirmed = window.confirm(
      `Archive ${studentName}?\n\nThe student will disappear from active student lists and will no longer be able to log in. Academic records and parent links will be preserved.`
    )

    if (!confirmed) return

    const reason =
      window.prompt("Optional: Enter a reason for archiving this student.") ?? ""

    setMessage("")

    startTransition(async () => {
      const result = await archiveStudent(studentId, reason)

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
        onClick={handleArchive}
        disabled={isPending}
        className="rounded-md border px-3 py-1.5 text-xs font-medium transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? "Archiving..." : "Archive"}
      </button>

      {message && (
        <p className="max-w-52 text-xs text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  )
}
