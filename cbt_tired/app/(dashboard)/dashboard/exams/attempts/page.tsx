import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import Link from "next/link"
import { AbandonAttemptButton } from "../components/abandon-attempt-button"

export default async function ExamAttemptsPage() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    redirect("/dashboard")
  }

  const attempts = await prisma.examAttempt.findMany({
    where: {
      status: "IN_PROGRESS",
      exam: {
        class: { schoolId: session.user.schoolId },
        status: "CLOSED",
      },
      answers: { none: {} },
      result: { is: null },
    },
    select: {
      id: true,
      attemptNumber: true,
      startedAt: true,
      student: {
        select: {
          firstName: true,
          lastName: true,
          admissionNo: true,
          class: { select: { name: true } },
        },
      },
      exam: {
        select: {
          title: true,
          status: true,
          subject: { select: { name: true } },
        },
      },
    },
    orderBy: { startedAt: "asc" },
  })

  return (
    <main className="space-y-6 p-6">
      <div className="space-y-2">
        <Link
          href="/dashboard/exams"
          className="text-sm text-muted-foreground hover:underline"
        >
          Back to Exams
        </Link>
        <h1 className="text-2xl font-bold">In-progress CBT attempts</h1>
        <p className="text-sm text-muted-foreground">
          Only attempts with no saved answers and no result are listed. Abandoning one preserves its history and permits the learner to start a new attempt when the exam is active.
        </p>
      </div>

      {attempts.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          There are no empty in-progress attempts to review.
        </p>
      ) : (
        <div className="space-y-3">
          {attempts.map((attempt) => (
            <section key={attempt.id} className="space-y-3 rounded-lg border p-4">
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <p><span className="font-medium">Learner:</span> {attempt.student.firstName} {attempt.student.lastName}</p>
                <p><span className="font-medium">Admission No:</span> {attempt.student.admissionNo ?? "—"}</p>
                <p><span className="font-medium">Class:</span> {attempt.student.class.name}</p>
                <p><span className="font-medium">Exam:</span> {attempt.exam.title}</p>
                <p><span className="font-medium">Subject:</span> {attempt.exam.subject.name}</p>
                <p><span className="font-medium">Exam status:</span> {attempt.exam.status}</p>
                <p><span className="font-medium">Attempt:</span> #{attempt.attemptNumber} (ID {attempt.id})</p>
                <p><span className="font-medium">Started:</span> {attempt.startedAt.toLocaleString("en-NG")}</p>
              </div>
              <AbandonAttemptButton attemptId={attempt.id} />
            </section>
          ))}
        </div>
      )}
    </main>
  )
}
