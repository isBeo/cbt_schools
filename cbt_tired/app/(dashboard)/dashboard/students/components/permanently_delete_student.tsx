
"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { permanentlyDeleteStudent } from "@/app/actions/student"

export default function PermanentlyDeleteStudent({
  studentId,
  studentName,
  admissionNo,
}: {
  studentId: number
  studentName: string
  admissionNo: string | null
}) {
  const router = useRouter()

  const [isPending, startTransition] = useTransition()
  const [isOpen, setIsOpen] = useState(false)
  const [confirmation, setConfirmation] = useState("")
  const [message, setMessage] = useState("")

  function handleDelete() {
    if (!admissionNo || confirmation !== admissionNo) {
      setMessage("The admission number does not match.")
      return
    }

    const confirmed = window.confirm(
      `FINAL WARNING\n\nPermanently delete ${studentName}?\n\nThis action cannot be undone. The student's academic records will also be deleted.`
    )

    if (!confirmed) return

    setMessage("")

    startTransition(async () => {
      const result = await permanentlyDeleteStudent(
        studentId,
        confirmation
      )

      setMessage(result.message)

      if (result.success) {
        setIsOpen(false)
        setConfirmation("")
        router.refresh()
      }
    })
  }

  if (!admissionNo) {
    return (
      <p className="text-xs text-muted-foreground">
        Cannot delete without an admission number.
      </p>
    )
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => {
          setMessage("")
          setConfirmation("")
          setIsOpen((current) => !current)
        }}
        disabled={isPending}
        className="rounded-md border border-destructive px-3 py-1.5 text-xs font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
      >
        Permanently Delete
      </button>

      {isOpen && (
        <div className="min-w-64 max-w-80 space-y-3 rounded-lg border border-destructive/40 p-3">
          <div>
            <p className="text-sm font-semibold">
              Permanent deletion
            </p>

            <p className="mt-1 text-xs text-muted-foreground">
              This permanently removes {studentName} and their
              academic records. Parent accounts and school
              examination definitions will be preserved.
            </p>
          </div>

          <div className="space-y-1">
            <label
              htmlFor={`confirm-admission-${studentId}`}
              className="text-xs font-medium"
            >
              Type the admission number:
            </label>

            <p className="break-all text-xs font-semibold">
              {admissionNo}
            </p>

            <input
              id={`confirm-admission-${studentId}`}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              placeholder="Enter admission number"
              disabled={isPending}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-destructive/30"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDelete}
              disabled={
                isPending || confirmation !== admissionNo
              }
              className="rounded-md bg-destructive px-3 py-2 text-xs font-medium text-destructive-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending ? "Deleting..." : "Confirm Permanent Deletion"}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsOpen(false)
                setConfirmation("")
                setMessage("")
              }}
              disabled={isPending}
              className="rounded-md border px-3 py-2 text-xs font-medium hover:bg-muted"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {message && (
        <p className="max-w-80 text-xs text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  )
}
