
"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { migrateAssessmentComponentsToObjectiveTheory } from "../actions"

type Props = {
  sessionName: string | null
  termName: string | null
}

export default function AssessmentStructureMigration({
  sessionName,
  termName,
}: Props) {
  const router = useRouter()
  const [confirmed, setConfirmed] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const canMigrate =
    Boolean(sessionName) &&
    Boolean(termName) &&
    confirmed &&
    !isPending

  function handleMigration() {
    if (!canMigrate) return

    const approved = window.confirm(
      "Proceed with the Objective and Theory assessment migration? Existing CBT examination links will be preserved."
    )

    if (!approved) return

    setMessage(null)
    setSuccess(false)

    startTransition(async () => {
      try {
        const result =
          await migrateAssessmentComponentsToObjectiveTheory()

        setMessage(result.message)
        setSuccess(result.success)

        if (result.success) {
          setConfirmed(false)
          router.refresh()
        }
      } catch (error) {
        console.error("Assessment migration:", error)
        setMessage("The migration could not be completed. Please try again.")
        setSuccess(false)
      }
    })
  }

  return (
    <section className="space-y-5 rounded-xl border p-5">
      <div>
        <h2 className="text-lg font-semibold">
          Assessment Structure Migration
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Safely separate the existing Examination component into
          Objective and Theory while preserving existing CBT examination
          records and their component links.
        </p>
      </div>

      <div className="rounded-lg bg-muted/50 p-4">
        <p className="text-sm font-medium">
          Academic period
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {sessionName && termName
            ? `${sessionName} · ${termName}`
            : "A valid current academic session and term are required."}
        </p>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold">
          Existing structure
        </h3>

        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ["1st Test", "10 marks · 10%"],
            ["2nd Test", "15 marks · 15%"],
            ["Assignment", "5 marks · 5%"],
            ["Class Activities", "10 marks · 10%"],
            ["Examination", "60 marks · 60%"],
          ].map(([name, details]) => (
            <div
              key={name}
              className="rounded-lg border p-3"
            >
              <p className="text-sm font-medium">{name}</p>
              <p className="text-xs text-muted-foreground">
                {details}
              </p>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-center py-1">
          <span className="text-sm font-medium text-muted-foreground">
            Changes to
          </span>
        </div>

        <h3 className="text-sm font-semibold">
          New structure
        </h3>

        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ["1st Test", "10 marks · 10%"],
            ["2nd Test", "15 marks · 15%"],
            ["Assignment", "5 marks · 5%"],
            ["Class Activities", "10 marks · 10%"],
            ["Objective", "20 marks · 20%"],
            ["Theory", "40 marks · 40%"],
          ].map(([name, details]) => (
            <div
              key={name}
              className="rounded-lg border p-3"
            >
              <p className="text-sm font-medium">{name}</p>
              <p className="text-xs text-muted-foreground">
                {details}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-2 rounded-lg border p-4">
        <h3 className="text-sm font-semibold">
          What this migration does
        </h3>

        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>
            Updates the 77 existing Examination components into
            Objective components.
          </li>
          <li>
            Preserves their existing database IDs and CBT links.
          </li>
          <li>
            Creates 77 new Theory components.
          </li>
          <li>
            Preserves all existing CBT examinations, questions,
            attempts, answers and scores.
          </li>
          <li>
            Records the migration in the audit log.
          </li>
          <li>
            Cancels automatically if the database no longer matches
            the verified migration conditions.
          </li>
        </ul>

        <p className="pt-2 text-sm font-medium">
          This operation does not delete existing examination records.
        </p>
      </div>

      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          disabled={isPending || !sessionName || !termName}
          className="mt-1 size-4 rounded border-input"
        />
        <span>
          I have reviewed the changes and authorise the migration
          for this current academic term.
        </span>
      </label>

      <button
        type="button"
        onClick={handleMigration}
        disabled={!canMigrate}
        className="inline-flex w-full items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        {isPending
          ? "Migrating assessment structure..."
          : "Migrate to Objective and Theory"}
      </button>

      {message && (
        <div
          role="status"
          className={`rounded-lg border p-3 text-sm ${
            success
              ? "border-green-600/30 bg-green-600/10 text-green-700 dark:text-green-400"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {message}
        </div>
      )}
    </section>
  )
}
