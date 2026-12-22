"use client"

import { useState, useTransition } from "react"
import { updateSchoolReportAccentColor } from "../../schools/actions"

type Props = {
  currentColor: string
}

export function SchoolReportAccentPicker({ currentColor }: Props) {
  const [color, setColor] = useState(currentColor)
  const [savedColor, setSavedColor] = useState(currentColor)
  const [message, setMessage] = useState("")
  const [isPending, startTransition] = useTransition()

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage("")

    startTransition(async () => {
      const result = await updateSchoolReportAccentColor(color)
      setMessage(result.message)

      if (result.success) {
        setSavedColor(color)
      }
    })
  }

  return (
    <section className="rounded-xl border bg-card p-6">
      <div className="mb-5">
        <h2 className="text-lg font-semibold">Report Accent Colour</h2>
        <p className="text-sm text-muted-foreground">
          Choose the accent colour used on your school&apos;s student term reports.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <label htmlFor="school-report-accent" className="text-sm font-medium">
            Choose colour
          </label>
          <input
            id="school-report-accent"
            type="color"
            value={color}
            onChange={(event) => {
              setColor(event.target.value.toUpperCase())
              setMessage("")
            }}
            disabled={isPending}
            aria-label="School report accent colour"
            className="h-11 w-16 cursor-pointer rounded-md border bg-background p-1 disabled:cursor-not-allowed"
          />
          <span className="font-mono text-sm">{color}</span>
          <span
            aria-label="Selected colour preview"
            className="h-8 w-8 rounded-full border"
            style={{ backgroundColor: color }}
          />
        </div>

        {message && (
          <p className="text-sm" role="status">
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={isPending || color === savedColor}
          className="rounded-md bg-primary px-5 py-2 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? "Saving..." : "Save Report Colour"}
        </button>
      </form>
    </section>
  )
}
