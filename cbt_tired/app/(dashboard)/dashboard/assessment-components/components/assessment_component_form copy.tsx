"use client"

import { useState, useTransition } from "react"
import { createAssessmentComponent } from "@/app/(dashboard)/dashboard/assessment-components/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Props = {
  classes: { id: number; name: string }[]
  subjects: { id: number; name: string }[]
  components: {
    id: number
    name: string
    maxScore: number
    weightPercentage: number
    isActive: boolean
    classId: number
    subjectId: number
    className: string
    subjectName: string
  }[]
}

export default function AssessmentComponentForm({
  classes,
  subjects,
  components,
}: Props) {
  const [classId, setClassId] = useState("")
  const [subjectId, setSubjectId] = useState("")
  const [message, setMessage] = useState("")
  const [isPending, startTransition] = useTransition()

  const selectedComponents = components.filter(
    (item) =>
      item.classId === Number(classId) && item.subjectId === Number(subjectId)
  )

  const totalWeight = selectedComponents
    .filter((item) => item.isActive)
    .reduce((total, item) => total + item.weightPercentage, 0)

  const handleSubmit = (formData: FormData) => {
    formData.set("classId", classId)
    formData.set("subjectId", subjectId)

    startTransition(async () => {
      const result = await createAssessmentComponent(formData)
      setMessage(result.message)

      if (result.success) {
        window.location.reload()
      }
    })
  }

  return (
    <div className="space-y-6">
      <form action={handleSubmit} className="space-y-4 rounded-xl border p-5">
        <h2 className="text-lg font-semibold">Create Assessment Component</h2>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Class</Label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              required
              className="w-full rounded-md border border-input bg-background px-3 py-2"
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
            <Label>Subject</Label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              required
              className="w-full rounded-md border border-input bg-background px-3 py-2"
            >
              <option value="">Select Subject</option>
              {subjects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label>Component Name</Label>
            <Input name="name" placeholder="e.g. First CA" required />
          </div>

          <div className="space-y-2">
            <Label>Maximum Score</Label>
            <Input
              name="maxScore"
              type="number"
              min="0.01"
              step="0.01"
              placeholder="e.g. 20"
              required
            />
          </div>

          <div className="space-y-2">
            <Label>Weight Percentage (%)</Label>
            <Input
              name="weightPercentage"
              type="number"
              min="0.01"
              max="100"
              step="0.01"
              placeholder="e.g. 20"
              required
            />
          </div>
        </div>

        <p className="text-sm text-muted-foreground">
          Current configured weight: {totalWeight}% / 100%
        </p>

        {message && <p className="text-sm text-muted-foreground">{message}</p>}

        <Button
          type="submit"
          disabled={isPending || !classId || !subjectId || totalWeight >= 100}
        >
          {isPending ? "Saving..." : "Add Component"}
        </Button>
      </form>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Configured Components</h2>

        {selectedComponents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Select a class and subject to view its assessment components.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="p-3 text-left">Component</th>
                  <th className="p-3 text-left">Maximum Score</th>
                  <th className="p-3 text-left">Weight</th>
                </tr>
              </thead>
              <tbody>
                {selectedComponents.map((item) => (
                  <tr key={item.id} className="border-t">
                    <td className="p-3">{item.name}</td>
                    <td className="p-3">{item.maxScore}</td>
                    <td className="p-3">{item.weightPercentage}%</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t bg-muted/50 font-semibold">
                <tr>
                  <td className="p-3">Total</td>
                  <td className="p-3">—</td>
                  <td className="p-3">{totalWeight}%</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {selectedComponents.length > 0 && (
          <p
            className={`text-sm font-medium ${
              totalWeight === 100 ? "text-green-600" : "text-amber-600"
            }`}
          >
            {totalWeight === 100
              ? "Assessment configuration is complete."
              : `You still need to allocate ${100 - totalWeight}% weight.`}
          </p>
        )}
      </div>
    </div>
  )
}
