
"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { calculateTermResults } from "../actions"
import { finalizeTermResults } from "../finalize-actions"

type SchoolClass = {
  id: number
  name: string
}

type Props = {
  classes: SchoolClass[]
  sessionId: number | null
  sessionName: string | null
  termId: number | null
  termName: string | null
}

export default function CalculateTermResultsButton({
  classes,
  sessionId,
  sessionName,
  termId,
  termName,
}: Props) {
  const [classId, setClassId] = useState("")
  const [message, setMessage] = useState("")
  const [success, setSuccess] = useState(false)
  const [isPending, startTransition] = useTransition()

  const academicPeriodAvailable =
    sessionId !== null && termId !== null

  function handleCalculate() {
    if (!classId) {
      setMessage("Please select a class.")
      setSuccess(false)
      return
    }

    if (!academicPeriodAvailable) {
      setMessage(
        "Your school must configure a current academic session and term first."
      )
      setSuccess(false)
      return
    }

    const selectedClass = classes.find(
      (item) => item.id === Number(classId)
    )

    const confirmed = window.confirm(
      `Calculate draft term results for ${selectedClass?.name}?\n\nAcademic session: ${sessionName}\nTerm: ${termName}\n\nExisting finalized results will not be changed.`
    )

    if (!confirmed) return

    setMessage("")
    setSuccess(false)

    startTransition(async () => {
      try {
        const result = await calculateTermResults({
          classId: Number(classId),
          sessionId,
          termId,
        })

        setMessage(result.message)
        setSuccess(result.success)
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "Unable to calculate term results."
        )
        setSuccess(false)
      }
    })
  }

  function handleFinalize() {
    if (!classId) {
      setMessage("Please select a class.")
      setSuccess(false)
      return
    }

    if (!academicPeriodAvailable) {
      setMessage(
        "Your school must configure a current academic session and term first."
      )
      setSuccess(false)
      return
    }

    const selectedClass = classes.find(
      (item) => item.id === Number(classId)
    )

    const confirmed = window.confirm(
      `FINALIZE TERM RESULTS?\n\nClass: ${selectedClass?.name}\nAcademic session: ${sessionName}\nTerm: ${termName}\n\nThis will finalize the calculated results for all students in this class. Finalized results cannot be recalculated using the normal draft calculation workflow.\n\nContinue?`
    )

    if (!confirmed) return

    setMessage("")
    setSuccess(false)

    startTransition(async () => {
      try {
        const result = await finalizeTermResults({
          classId: Number(classId),
          sessionId,
          termId,
        })

        setMessage(result.message)
        setSuccess(result.success)
      } catch (error) {
        setMessage(
          error instanceof Error
            ? error.message
            : "Unable to finalize term results."
        )
        setSuccess(false)
      }
    })
  }

  return (
    <div className="w-full space-y-2 sm:w-80">
      <label
        htmlFor="term-result-class"
        className="text-sm font-medium"
      >
        Term Results Management
      </label>

      {academicPeriodAvailable ? (
        <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
          <p>
            <span className="font-medium">Session:</span>{" "}
            {sessionName}
          </p>
          <p>
            <span className="font-medium">Term:</span>{" "}
            {termName}
          </p>
        </div>
      ) : (
        <p className="text-sm text-destructive">
          No current academic session or term is configured.
        </p>
      )}

      <select
        id="term-result-class"
        value={classId}
        onChange={(event) => {
          setClassId(event.target.value)
          setMessage("")
        }}
        disabled={
          isPending ||
          classes.length === 0 ||
          !academicPeriodAvailable
        }
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
      >
        <option value="">Select a class</option>

        {classes.map((schoolClass) => (
          <option
            key={schoolClass.id}
            value={schoolClass.id}
          >
            {schoolClass.name}
          </option>
        ))}
      </select>

      <Button
        type="button"
        onClick={handleCalculate}
        disabled={
          isPending ||
          !classId ||
          classes.length === 0 ||
          !academicPeriodAvailable
        }
        className="w-full"
      >
        {isPending
          ? "Processing..."
          : "Calculate Draft Term Results"}
      </Button>

      <Button
        type="button"
        onClick={handleFinalize}
        disabled={
          isPending ||
          !classId ||
          classes.length === 0 ||
          !academicPeriodAvailable
        }
        variant="outline"
        className="w-full"
      >
        {isPending
          ? "Processing..."
          : "Finalize Term Results"}
      </Button>

      {classes.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No classes are registered for this school.
        </p>
      )}

      {message && (
        <p
          role="status"
          className={`text-sm ${
            success ? "text-green-600" : "text-destructive"
          }`}
        >
          {message}
        </p>
      )}
    </div>
  )
}
