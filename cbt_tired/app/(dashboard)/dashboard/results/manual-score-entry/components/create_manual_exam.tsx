"use client"

import { createManualExam } from "@/app/actions/manual-exam"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useState } from "react"

type Props = {
  classes: { id: number; name: string }[]
  subjects: { id: number; name: string }[]
  assignments: { classId: number; subjectId: number }[]
  role: "SCHOOL_ADMIN" | "TEACHER"
  assessmentComponents: {
    id: number
    name: string
    classId: number
    subjectId: number
    maxScore: number
    weightPercentage: number
  }[]
}

export default function CreateManualExam({
  classes,
  subjects,
  assignments,
  role,
  assessmentComponents,
}: Props) {
  const [classId, setClassId] = useState("")
  const [subjectId, setSubjectId] = useState("")
  const [assessmentComponentId, setAssessmentComponentId] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState("")
  const [success, setSuccess] = useState(false)

  const availableSubjects =
    role === "TEACHER"
      ? subjects.filter((subject) =>
          assignments.some(
            (assignment) =>
              assignment.classId === Number(classId) &&
              assignment.subjectId === subject.id
          )
        )
      : subjects

  const availableComponents = assessmentComponents.filter(
    (item) =>
      item.classId === Number(classId) &&
      item.subjectId === Number(subjectId)
  )

  const selectedComponent = availableComponents.find(
    (item) => item.id === Number(assessmentComponentId)
  )

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    // Save the form reference before awaiting the server action.
    const form = e.currentTarget

    if (!selectedComponent) {
      setMessage("Please select an assessment component.")
      setSuccess(false)
      return
    }

    setIsSubmitting(true)
    setMessage("")
    setSuccess(false)

    try {
      const formData = new FormData(form)
      const result = await createManualExam(formData)

      setMessage(result.message)
      setSuccess(result.success)

      if (result.success) {
        form.reset()
        setClassId("")
        setSubjectId("")
        setAssessmentComponentId("")
      }
    } catch (error) {
      console.error("Manual exam submission error:", error)
      setMessage("Something went wrong. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create Paper-Based Examination</CardTitle>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="title">Examination Title</Label>
            <Input
              id="title"
              name="title"
              placeholder="e.g. First Term Mathematics Examination"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="classId">Class</Label>
            <select
              id="classId"
              name="classId"
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value)
                setSubjectId("")
                setAssessmentComponentId("")
              }}
              className="w-full rounded-md border border-input bg-background px-3 py-2"
              required
            >
              <option value="">Select Class</option>

              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="subjectId">Subject</Label>
            <select
              id="subjectId"
              name="subjectId"
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value)
                setAssessmentComponentId("")
              }}
              className="w-full rounded-md border border-input bg-background px-3 py-2"
              disabled={!classId}
              required
            >
              <option value="">Select Subject</option>

              {availableSubjects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="assessmentComponentId">
              Assessment Component
            </Label>
            <select
              id="assessmentComponentId"
              name="assessmentComponentId"
              value={assessmentComponentId}
              onChange={(e) => setAssessmentComponentId(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2"
              disabled={!classId || !subjectId}
              required
            >
              <option value="">Select Component</option>

              {availableComponents.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} — {item.maxScore} marks ({item.weightPercentage}%)
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="totalMarks">Total Marks</Label>
            <Input
              id="totalMarks"
              name="totalMarks"
              type="number"
              value={selectedComponent?.maxScore ?? ""}
              readOnly
              required
            />
          </div>

          {message && (
            <p
              className={`text-sm md:col-span-2 ${
                success ? "text-green-600" : "text-destructive"
              }`}
            >
              {message}
            </p>
          )}

          <div className="md:col-span-2">
            <Button
              type="submit"
              disabled={isSubmitting || !selectedComponent}
            >
              {isSubmitting ? "Creating..." : "Create Examination"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}



