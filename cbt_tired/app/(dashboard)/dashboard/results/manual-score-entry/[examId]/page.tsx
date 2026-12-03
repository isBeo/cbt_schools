import Link from "next/link"
import { getManualExamForScoreEntry } from "@/app/actions/manual-exam"
import { redirect, notFound } from "next/navigation"
import ManualScoreForm from "../components/manual_score_form"

type Props = {
  params: Promise<{
    examId: string
  }>
}

export default async function ManualExamScoreEntryPage({ params }: Props) {
  const { examId } = await params
  const id = Number(examId)

  if (!Number.isInteger(id) || id <= 0) {
    notFound()
  }

  const result = await getManualExamForScoreEntry(id)

  if ("message" in result) {
    if (result.message === "Please sign in to continue.") {
      redirect("/login")
    }

    notFound()
  }

  if (
    !("exam" in result) ||
    !result.exam ||
    !("students" in result) ||
    !result.students
  ) {
    notFound()
  }

  const exam = result.exam
  const students = result.students

  return (
    <div className="space-y-8 p-8">
      <div>
        <Link
          href="/dashboard/results/manual-score-entry"
          className="mb-6 inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted"
        >
          ← Back to Manual Score Entry
        </Link>

        <h1 className="text-3xl font-bold">{exam.title}</h1>

        <p className="mt-2 text-muted-foreground">
          {exam.className} · {exam.subjectName}
        </p>

        <p className="mt-1 text-sm text-muted-foreground">
          Total Marks: {exam.totalMarks} · Status: {exam.status}
        </p>
      </div>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">Students</h2>
          <p className="text-sm text-muted-foreground">
            {students.length} student(s) in this class.
          </p>
        </div>

        {students.length === 0 ? (
          <div className="rounded-lg border p-6 text-center">
            No students have been registered in this class.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <ManualScoreForm exam={exam} students={students} />
          </div>
        )}
      </section>
    </div>
  )
}
