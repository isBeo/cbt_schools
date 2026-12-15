import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import Link from "next/link"
import { AbandonAttemptButton } from "../components/abandon-attempt-button"

export default async function ExamAttemptsPage() {
  const session = await auth()

  if (!session?.user || session.user.role !== "SCHOOL_ADMIN" || !session.user.schoolId) {
    redirect("/dashboard")
  }

  const schoolId = Number(session.user.schoolId)
  const attempts = await prisma.examAttempt.findMany({
    where: { exam: { class: { schoolId } } },
    select: {
      id: true,
      attemptNumber: true,
      status: true,
      startedAt: true,
      submittedAt: true,
      studentId: true,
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
          id: true,
          title: true,
          status: true,
          totalMarks: true,
          classId: true,
          subjectId: true,
          term: true,
          session: true,
          assessmentComponentId: true,
          subject: { select: { name: true } },
        },
      },
      _count: { select: { answers: true } },
      result: { select: { score: true, percentage: true, grade: true } },
    },
    orderBy: { startedAt: "desc" },
    take: 250,
  })

  const componentIds = [...new Set(
    attempts.map((item) => item.exam.assessmentComponentId)
      .filter((id): id is number => id !== null)
  )]
  const studentIds = [...new Set(attempts.map((item) => item.studentId))]
  const examScopes = [...new Map(
    attempts.map((item) => [
      item.exam.classId + ":" + item.exam.subjectId,
      { classId: item.exam.classId, subjectId: item.exam.subjectId },
    ])
  ).values()]

  const relatedExams = examScopes.length && studentIds.length
    ? await prisma.exam.findMany({
        where: {
          OR: examScopes,
          class: { schoolId },
        },
        select: {
          id: true,
          title: true,
          status: true,
          totalMarks: true,
          classId: true,
          subjectId: true,
          term: true,
          session: true,
          assessmentComponentId: true,
          attempts: {
            where: { studentId: { in: studentIds } },
            select: {
              studentId: true,
              status: true,
              attemptNumber: true,
              result: { select: { score: true, percentage: true, grade: true } },
            },
          },
        },
        orderBy: { id: "asc" },
      })
    : []

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <div className="space-y-2">
        <Link href="/dashboard/exams" className="text-sm text-muted-foreground hover:underline">
          Back to Exams
        </Link>
        <h1 className="text-2xl font-bold">CBT examination history</h1>
        <p className="text-sm text-muted-foreground">
          Review recent attempts, saved answers, submitted results and other exams linked to the same assessment component. The latest 250 attempts are shown.
        </p>
      </div>

      {attempts.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          No CBT attempts were found for this school.
        </p>
      ) : (
        <div className="space-y-4">
          {attempts.map((attempt) => {
            const related = relatedExams.filter((exam) => {
              if (exam.id === attempt.exam.id) return false
              if (attempt.exam.assessmentComponentId) {
                return exam.assessmentComponentId === attempt.exam.assessmentComponentId
              }
              return (
                exam.classId === attempt.exam.classId &&
                exam.subjectId === attempt.exam.subjectId &&
                exam.term === attempt.exam.term &&
                exam.session === attempt.exam.session
              )
            })
            const canAbandon =
              attempt.status === "IN_PROGRESS" &&
              attempt.exam.status === "CLOSED" &&
              attempt._count.answers === 0 &&
              !attempt.result

            return (
              <section key={attempt.id} className="space-y-3 rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">
                    {attempt.student.firstName} {attempt.student.lastName}
                  </h2>
                  <span className="rounded-full border px-2 py-1 text-xs font-medium">
                    {attempt.status.replace("_", " ")}
                  </span>
                </div>

                <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <p><span className="font-medium">Admission No:</span> {attempt.student.admissionNo ?? "—"}</p>
                  <p><span className="font-medium">Class:</span> {attempt.student.class.name}</p>
                  <p><span className="font-medium">Subject:</span> {attempt.exam.subject.name}</p>
                  <p><span className="font-medium">Exam:</span> {attempt.exam.title} (ID {attempt.exam.id})</p>
                  <p><span className="font-medium">Exam status:</span> {attempt.exam.status}</p>
                  <p><span className="font-medium">Attempt:</span> #{attempt.attemptNumber} (ID {attempt.id})</p>
                  <p><span className="font-medium">Exam marks:</span> {attempt.exam.totalMarks}</p>
                  <p><span className="font-medium">Saved answers:</span> {attempt._count.answers}</p>
                  <p><span className="font-medium">Started:</span> {attempt.startedAt.toLocaleString("en-NG")}</p>
                  <p><span className="font-medium">Submitted:</span> {attempt.submittedAt?.toLocaleString("en-NG") ?? "—"}</p>
                </div>

                {attempt.result ? (
                  <div className="rounded-md bg-muted/50 p-3 text-sm">
                    <p className="font-medium">Saved result</p>
                    <p>
                      Score: {Number(attempt.result.score)} / {attempt.exam.totalMarks}
                      {" · "}Percentage: {Number(attempt.result.percentage).toFixed(2)}%
                      {" · "}Grade: {attempt.result.grade}
                    </p>
                  </div>
                ) : null}

                {related.length > 0 ? (
                  <div className="space-y-2 rounded-md border p-3">
                    <p className="text-sm font-semibold">
                      {attempt.exam.assessmentComponentId
                        ? "Other exams using this assessment component"
                        : "Possible replacement exams for this unlinked legacy examination"}
                    </p>
                    {related.map((exam) => {
                      const learnerAttempts = exam.attempts.filter(
                        (item) => item.studentId === attempt.studentId
                      )
                      return (
                        <div key={exam.id} className="text-sm">
                          <p className="font-medium">
                            {exam.title} (Exam #{exam.id}, {exam.totalMarks} marks, {exam.status})
                          </p>
                          {learnerAttempts.length > 0 ? (
                            learnerAttempts.map((item) => (
                              <p key={item.attemptNumber} className="pl-3 text-muted-foreground">
                                Learner attempt #{item.attemptNumber}: {item.status}
                                {item.result
                                  ? " · " + Number(item.result.score) + " marks · " +
                                    Number(item.result.percentage).toFixed(2) + "% · Grade " +
                                    item.result.grade
                                  : " · No submitted result"}
                              </p>
                            ))
                          ) : (
                            <p className="pl-3 text-muted-foreground">No attempt by this learner.</p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {attempt.exam.assessmentComponentId
                      ? "No other exam is linked to this assessment component."
                      : "This exam has no assessment-component link. No same-class, subject, session and term candidate was found."}
                  </p>
                )}

                {canAbandon ? (
                  <AbandonAttemptButton attemptId={attempt.id} />
                ) : attempt.status === "IN_PROGRESS" ? (
                  <p className="text-xs text-muted-foreground">
                    This attempt cannot be abandoned here because it has saved work, a result, or its exam is not closed.
                  </p>
                ) : null}
              </section>
            )
          })}
        </div>
      )}
    </main>
  )
}
