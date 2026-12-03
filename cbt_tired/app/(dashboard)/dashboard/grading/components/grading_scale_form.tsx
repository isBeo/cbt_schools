
"use client"

import { useState, useTransition } from "react"
import { saveGradingScale } from "../actions"
import type { GradingScaleInput } from "../actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Props = {
  initialRows: GradingScaleInput[]
}

export default function GradingScaleForm({ initialRows }: Props) {
  const [rows, setRows] = useState<GradingScaleInput[]>(initialRows)
  const [message, setMessage] = useState("")
  const [isSuccess, setIsSuccess] = useState(false)
  const [isPending, startTransition] = useTransition()

  function updateRow(
    index: number,
    field: keyof GradingScaleInput,
    value: string
  ) {
    setRows((current) =>
      current.map((row, rowIndex) => {
        if (rowIndex !== index) return row

        if (field === "minPercentage" || field === "maxPercentage") {
          return {
            ...row,
            [field]: value === "" ? 0 : Number(value),
          }
        }

        return { ...row, [field]: value }
      })
    )
  }

  function addRow() {
    if (rows.length >= 12) return

    setRows((current) => [
      ...current,
      {
        grade: "",
        minPercentage: 0,
        maxPercentage: 100,
        remark: "",
      },
    ])
  }

  function removeRow(index: number) {
    setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage("")

    startTransition(async () => {
      const result = await saveGradingScale(rows)
      setMessage(result.message)
      setIsSuccess(result.success)

      if (result.success) {
        window.location.reload()
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="rounded-xl border p-5">
        <div className="mb-5">
          <h2 className="text-lg font-semibold">Configure Grade Boundaries</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Set the percentage range and remark assigned to each grade.
            Percentage ranges must cover 0–100% without gaps or overlaps.
          </p>
        </div>

        <div className="space-y-4">
          {rows.map((row, index) => (
            <div
              key={index}
              className="grid gap-3 rounded-lg border p-4 md:grid-cols-5"
            >
              <div className="space-y-2">
                <Label>Grade</Label>
                <Input
                  value={row.grade}
                  onChange={(event) =>
                    updateRow(index, "grade", event.target.value)
                  }
                  placeholder="A"
                  maxLength={5}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label>Minimum (%)</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={row.minPercentage}
                  onChange={(event) =>
                    updateRow(index, "minPercentage", event.target.value)
                  }
                  required
                />
              </div>

              <div className="space-y-2">
                <Label>Maximum (%)</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={row.maxPercentage}
                  onChange={(event) =>
                    updateRow(index, "maxPercentage", event.target.value)
                  }
                  required
                />
              </div>

              <div className="space-y-2">
                <Label>Remark</Label>
                <Input
                  value={row.remark}
                  onChange={(event) =>
                    updateRow(index, "remark", event.target.value)
                  }
                  placeholder="Excellent"
                  maxLength={100}
                  required
                />
              </div>

              <div className="flex items-end">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => removeRow(index)}
                  disabled={isPending || rows.length <= 2}
                >
                  Remove
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={addRow}
            disabled={isPending || rows.length >= 12}
          >
            Add Grade
          </Button>

          <Button type="submit" disabled={isPending || rows.length < 2}>
            {isPending ? "Saving..." : "Save Grading Scale"}
          </Button>
        </div>

        {message && (
          <p
            className={`mt-4 text-sm font-medium ${
              isSuccess ? "text-green-600" : "text-destructive"
            }`}
          >
            {message}
          </p>
        )}
      </div>
    </form>
  )
}
