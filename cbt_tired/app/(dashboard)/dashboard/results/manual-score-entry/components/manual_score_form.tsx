
"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  saveManualExamScores,
  finalizeManualExam,
} from "@/app/actions/manual-exam"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

type Student = {
  id: number
  firstName: string
  lastName: string
  admissionNo: string | null
  score: number | null
  hasCbtScore: boolean
}

type Props = {
  exam: {
    id: number
    title: string
    totalMarks: number
    status: "DRAFT" | "FINALIZED"
    className: string
    subjectName: string
  }
  students: Student[]
}

export default function ManualScoreForm({ exam, students }: Props) {
  const router = useRouter()

  const [scores, setScores] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      students.map((student) => [
        student.id,
        student.score === null ? "" : String(student.score),
      ])
    )
  )

  const [isSaving, setIsSaving] = useState(false)
  const [isFinalizing, setIsFinalizing] = useState(false)
  const [message, setMessage] = useState("")
  const [isSuccess, setIsSuccess] = useState(false)
  const [isFinalized, setIsFinalized] = useState(
    exam.status === "FINALIZED"
  )

  const requiredStudents = students.filter(
    (student) => !student.hasCbtScore
  )

  const enteredCount = requiredStudents.filter(
    (student) => scores[student.id] !== ""
  ).length

  function handleScoreChange(studentId: number, value: string) {
    const student = students.find(
      (item) => item.id === studentId
    )

    if (
      isFinalized ||
      isFinalizing ||
      student?.hasCbtScore
    ) {
      return
    }

    if (value !== "" && !/^\d+$/.test(value)) return

    const numericValue = Number(value)

    if (value !== "" && numericValue > exam.totalMarks) return

    setScores((previous) => ({
      ...previous,
      [studentId]: value,
    }))
  }

  async function handleSave() {
    setIsSaving(true)
    setMessage("")
    setIsSuccess(false)

    try {
      const submittedScores = students.map((student) => ({
        studentId: student.id,
        score:
          student.hasCbtScore || scores[student.id] === ""
            ? null
            : Number(scores[student.id]),
      }))

      const result = await saveManualExamScores(
        exam.id,
        submittedScores
      )

      setMessage(result.message)
      setIsSuccess(result.success)

      if (result.success) {
        router.refresh()
      }
    } catch {
      setMessage("Unable to save scores. Please try again.")
    } finally {
      setIsSaving(false)
    }
  }

  async function handleFinalize() {
    const missingCount = requiredStudents.filter(
      (student) => scores[student.id] === ""
    ).length

    if (missingCount > 0) {
      setMessage(
        `${missingCount} learner(s) still have no manual Objective score. Enter and save the required scores before finalizing.`
      )
      setIsSuccess(false)
      return
    }

    const confirmed = window.confirm(
      "Are you sure you want to finalize this examination? Once finalized, scores cannot be edited."
    )

    if (!confirmed) return

    setIsFinalizing(true)
    setMessage("")
    setIsSuccess(false)

    try {
      const result = await finalizeManualExam(exam.id)

      setMessage(result.message)
      setIsSuccess(result.success)

      if (result.success) {
        setIsFinalized(true)
        router.refresh()
      }
    } catch {
      setMessage(
        "Unable to finalize this examination. Please try again."
      )
    } finally {
      setIsFinalizing(false)
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Student Scores</h2>

        <p className="text-sm text-muted-foreground">
          {enteredCount} of {requiredStudents.length} required manual
          scores entered.
          Maximum mark: {exam.totalMarks}.
        </p>

        {students.some((student) => student.hasCbtScore) && (
          <p className="mt-1 text-sm text-muted-foreground">
            Learners with recorded CBT Objective results will use
            their CBT scores instead of manual scores.
          </p>
        )}
      </div>

      {isFinalized && (
        <div className="rounded-lg border bg-muted p-4 text-sm">
          This examination has been finalized. Scores are read-only.
        </div>
      )}

      {message && (
        <div
          className={`rounded-lg border p-3 text-sm ${
            isSuccess
              ? "border-green-500 text-green-700"
              : "border-destructive text-destructive"
          }`}
        >
          {message}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="px-4 py-3 text-left">
                Admission Number
              </th>
              <th className="px-4 py-3 text-left">
                Student Name
              </th>
              <th className="px-4 py-3 text-left">
                Score / {exam.totalMarks}
              </th>
            </tr>
          </thead>

          <tbody>
            {students.map((student) => (
              <tr key={student.id} className="border-t">
                <td className="px-4 py-3">
                  {student.admissionNo ?? "—"}
                </td>

                <td className="px-4 py-3 font-medium">
                  {student.firstName} {student.lastName}
                </td>

                <td className="px-4 py-3">
                  {student.hasCbtScore ? (
                    <span className="text-sm text-muted-foreground">
                      CBT score recorded — manual entry disabled
                    </span>
                  ) : (
                    <Input
                      type="number"
                      min="0"
                      max={exam.totalMarks}
                      step="1"
                      value={scores[student.id] ?? ""}
                      disabled={
                        isFinalized ||
                        isSaving ||
                        isFinalizing
                      }
                      placeholder="Enter score"
                      onChange={(event) =>
                        handleScoreChange(
                          student.id,
                          event.target.value
                        )
                      }
                      className="max-w-32"
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!isFinalized && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button
            onClick={handleSave}
            disabled={
              isSaving ||
              isFinalizing ||
              students.length === 0
            }
          >
            {isSaving ? "Saving scores..." : "Save Scores"}
          </Button>

          <Button
            onClick={handleFinalize}
            disabled={
              isSaving ||
              isFinalizing ||
              students.length === 0 ||
              enteredCount !== requiredStudents.length
            }
            variant="default"
          >
            {isFinalizing
              ? "Finalizing..."
              : "Finalize Examination"}
          </Button>
        </div>
      )}

      {!isFinalized && (
        <p className="text-sm text-muted-foreground">
          Save all required manual scores before finalizing.
          Learners with CBT results do not need manual Objective
          scores. Finalization permanently locks score editing.
        </p>
      )}
    </section>
  )
}
