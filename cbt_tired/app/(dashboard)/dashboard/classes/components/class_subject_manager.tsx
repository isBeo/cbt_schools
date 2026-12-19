"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { assignSubjectToClass } from "../action"

type SchoolClass = { id: number; name: string; level: string }
type Subject = { id: number; name: string; code: string }
type Assignment = { classId: number; subjectId: number }

export function ClassSubjectManager({
  classes,
  subjects,
  assignments,
}: {
  classes: SchoolClass[]
  subjects: Subject[]
  assignments: Assignment[]
}) {
  const router = useRouter()
  const [classId, setClassId] = useState("")
  const [subjectId, setSubjectId] = useState("")
  const [message, setMessage] = useState("")
  const [isPending, startTransition] = useTransition()

  const assigned =
    classId && subjectId
      ? assignments.some(
          (item) =>
            item.classId === Number(classId) &&
            item.subjectId === Number(subjectId)
        )
      : false

  function handleAssign() {
    if (!classId || !subjectId) {
      setMessage("Select a class and subject.")
      return
    }

    startTransition(async () => {
      const result = await assignSubjectToClass(
        Number(classId),
        Number(subjectId)
      )
      setMessage(result.message)

      if (result.success) {
        router.refresh()
      }
    })
  }

  return (
    <section className="space-y-4 rounded-lg border p-4">
      <div>
        <h2 className="text-lg font-semibold">Class–Subject Assignment</h2>
        <p className="text-sm text-muted-foreground">
          Assign subjects to the classes where they are taught. Assigned
          subjects become available in learner score entry.
        </p>
      </div>

      {classes.length === 0 || subjects.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Create at least one class and one subject before making an assignment.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="space-y-1 text-sm">
            <span className="font-medium">Class</span>
            <select
              value={classId}
              onChange={(event) => {
                setClassId(event.target.value)
                setMessage("")
              }}
              className="h-10 w-full rounded-md border bg-background px-3"
            >
              <option value="">Select class</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-sm">
            <span className="font-medium">Subject</span>
            <select
              value={subjectId}
              onChange={(event) => {
                setSubjectId(event.target.value)
                setMessage("")
              }}
              className="h-10 w-full rounded-md border bg-background px-3"
            >
              <option value="">Select subject</option>
              {subjects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.code})
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleAssign}
            disabled={isPending || !classId || !subjectId || assigned}
            className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending
              ? "Assigning..."
              : assigned
                ? "Already assigned"
                : "Assign subject"}
          </button>
        </div>
      )}

      {message ? (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {message}
        </p>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Existing class-subject assignments are preserved. This action does not
        assign a teacher or change assessment scores.
      </p>
    </section>
  )
}
