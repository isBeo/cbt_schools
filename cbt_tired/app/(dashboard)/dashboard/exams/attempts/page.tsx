import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import Link from "next/link"
import { AbandonAttemptButton } from "../components/abandon-attempt-button"
import { ConfirmExamReplacementButton } from "../components/confirm-exam-replacement-button"

type SearchParams = {
  q?: string
  status?: string
  classId?: string
  subjectId?: string
  page?: string
}

const PAGE_SIZE = 25
const ATTEMPT_STATUSES = [
  "IN_PROGRESS",
  "SUBMITTED",
  "GRADED",
  "ABANDONED",
] as const

function buildPageHref(
  page: number,
  filters: { q: string; status: string; classId: string; subjectId: string }
) {
  const params = new URLSearchParams()
  if (filters.q) params.set("q", filters.q)
  if (filters.status) params.set("status", filters.status)
  if (filters.classId) params.set("classId", filters.classId)
  if (filters.subjectId) params.set("subjectId", filters.subjectId)
  params.set("page", String(page))
  return `/dashboard/exams/attempts?${params.toString()}`
}

export default async function ExamAttemptsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    redirect("/dashboard")
  }

  const schoolId = Number(session.user.schoolId)
  const params = await searchParams
  const q = (params.q ?? "").trim().slice(0, 100)
  const status = ATTEMPT_STATUSES.includes(
    params.status as (typeof ATTEMPT_STATUSES)[number]
  )
    ? params.status!
    : ""
  const classId = /^\d+$/.test(params.classId ?? "") ? params.classId! : ""
  const subjectId = /^\d+$/.test(params.subjectId ?? "")
    ? params.subjectId!
    : ""
  const requestedPage = Number(params.page ?? 1)
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1

  const filters = { q, status, classId, subjectId }
  const where = {
    exam: {
      class: {
        schoolId,
        ...(classId ? { id: Number(classId) } : {}),
      },
      ...(subjectId ? { subjectId: Number(subjectId) } : {}),
    },
    ...(status ? { status: status as (typeof ATTEMPT_STATUSES)[number] } : {}),
    ...(q
      ? {
          OR: [
            {
              student: {
                firstName: { contains: q, mode: "insensitive" as const },
              },
            },
            {
              student: {
                lastName: { contains: q, mode: "insensitive" as const },
              },
            },
            {
              student: {
                admissionNo: { contains: q, mode: "insensitive" as const },
              },
            },
            { exam: { title: { contains: q, mode: "insensitive" as const } } },
            {
              exam: {
                subject: {
                  name: { contains: q, mode: "insensitive" as const },
                },
              },
            },
          ],
        }
      : {}),
  }

  const [totalAttempts, classes, subjectRows] = await Promise.all([
    prisma.examAttempt.count({ where }),
    prisma.class.findMany({
      where: { schoolId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.exam.findMany({
      where: { class: { schoolId } },
      select: { subjectId: true, subject: { select: { name: true } } },
      distinct: ["subjectId"],
      orderBy: { subject: { name: "asc" } },
    }),
  ])

  const totalPages = Math.max(1, Math.ceil(totalAttempts / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const attempts = await prisma.examAttempt.findMany({
    where,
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
          replacedByExamId: true,
          subject: { select: { name: true } },
        },
      },
      _count: { select: { answers: true } },
      result: { select: { score: true, percentage: true, grade: true } },
    },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    skip: (currentPage - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  })

  const studentIds = [...new Set(attempts.map((item) => item.studentId))]
  const examScopeMap = new Map<string, { classId: number; subjectId: number }>()
  for (const item of attempts) {
    examScopeMap.set(item.exam.classId + ":" + item.exam.subjectId, {
      classId: item.exam.classId,
      subjectId: item.exam.subjectId,
    })
  }
  const examScopes = [...examScopeMap.values()]

  const relatedExams =
    examScopes.length && studentIds.length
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
            replaces: { select: { id: true, title: true } },
            attempts: {
              where: { studentId: { in: studentIds } },
              select: {
                studentId: true,
                status: true,
                attemptNumber: true,
                result: {
                  select: { score: true, percentage: true, grade: true },
                },
              },
            },
          },
          orderBy: { id: "asc" },
        })
      : []

  const hasFilters = Boolean(q || status || classId || subjectId)

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <div className="space-y-2">
        <Link
          href="/dashboard/exams"
          className="text-sm text-muted-foreground hover:underline"
        >
          Back to Exams
        </Link>
        <h1 className="text-2xl font-bold">CBT examination history</h1>
        <p className="text-sm text-muted-foreground">
          Search and filter examination attempts, review saved answers and
          submitted results, and inspect possible replacement exams.
        </p>
      </div>

      <form
        action="/dashboard/exams/attempts"
        method="get"
        className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="space-y-1 lg:col-span-2">
          <label htmlFor="attempt-search" className="text-sm font-medium">
            Search
          </label>
          <input
            id="attempt-search"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Learner, admission no., exam or subject"
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="attempt-status" className="text-sm font-medium">
            Attempt status
          </label>
          <select
            id="attempt-status"
            name="status"
            defaultValue={status}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            <option value="">All statuses</option>
            {ATTEMPT_STATUSES.map((item) => (
              <option key={item} value={item}>
                {item.replace("_", " ")}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="attempt-class" className="text-sm font-medium">
            Class
          </label>
          <select
            id="attempt-class"
            name="classId"
            defaultValue={classId}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            <option value="">All classes</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="attempt-subject" className="text-sm font-medium">
            Subject
          </label>
          <select
            id="attempt-subject"
            name="subjectId"
            defaultValue={subjectId}
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          >
            <option value="">All subjects</option>
            {subjectRows.map((item) => (
              <option key={item.subjectId} value={item.subjectId}>
                {item.subject.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-5">
          <button
            type="submit"
            className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Apply filters
          </button>
          <Link
            href="/dashboard/exams/attempts"
            className="inline-flex h-10 items-center rounded-md border px-4 text-sm"
          >
            Clear
          </Link>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p>
          {totalAttempts.toLocaleString("en-NG")} attempt
          {totalAttempts === 1 ? "" : "s"} found
          {hasFilters ? " matching your filters" : ""}
        </p>
        <p>
          Page {currentPage} of {totalPages} · {PAGE_SIZE} per page
        </p>
      </div>

      {attempts.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          No CBT attempts match these filters.
        </p>
      ) : (
        <div className="space-y-4">
          {attempts.map((attempt) => {
            const related = relatedExams.filter((exam) => {
              if (exam.id === attempt.exam.id) return false
              if (attempt.exam.assessmentComponentId) {
                return (
                  exam.assessmentComponentId ===
                  attempt.exam.assessmentComponentId
                )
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
              <section
                key={attempt.id}
                className="space-y-3 rounded-lg border p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">
                    {attempt.student.firstName} {attempt.student.lastName}
                  </h2>
                  <span className="rounded-full border px-2 py-1 text-xs font-medium">
                    {attempt.status.replace("_", " ")}
                  </span>
                </div>

                <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <p>
                    <span className="font-medium">Admission No:</span>{" "}
                    {attempt.student.admissionNo ?? "—"}
                  </p>
                  <p>
                    <span className="font-medium">Class:</span>{" "}
                    {attempt.student.class.name}
                  </p>
                  <p>
                    <span className="font-medium">Subject:</span>{" "}
                    {attempt.exam.subject.name}
                  </p>
                  <p>
                    <span className="font-medium">Exam:</span>{" "}
                    {attempt.exam.title} (ID {attempt.exam.id})
                  </p>
                  <p>
                    <span className="font-medium">Exam status:</span>{" "}
                    {attempt.exam.status}
                  </p>
                  <p>
                    <span className="font-medium">Attempt:</span> #
                    {attempt.attemptNumber} (ID {attempt.id})
                  </p>
                  <p>
                    <span className="font-medium">Exam marks:</span>{" "}
                    {attempt.exam.totalMarks}
                  </p>
                  <p>
                    <span className="font-medium">Saved answers:</span>{" "}
                    {attempt._count.answers}
                  </p>
                  <p>
                    <span className="font-medium">Started:</span>{" "}
                    {attempt.startedAt.toLocaleString("en-NG")}
                  </p>
                  <p>
                    <span className="font-medium">Submitted:</span>{" "}
                    {attempt.submittedAt?.toLocaleString("en-NG") ?? "—"}
                  </p>
                </div>

                {attempt.result ? (
                  <div className="rounded-md bg-muted/50 p-3 text-sm">
                    <p className="font-medium">Saved result</p>
                    <p>
                      Score: {Number(attempt.result.score)} /{" "}
                      {attempt.exam.totalMarks}
                      {" · "}Percentage:{" "}
                      {Number(attempt.result.percentage).toFixed(2)}%{" · "}
                      Grade: {attempt.result.grade}
                    </p>
                  </div>
                ) : null}

                {related.length > 0 ? (
                  <div className="space-y-2 rounded-md border p-3">
                    <p className="text-sm font-semibold">
                      {attempt.exam.replacedByExamId
                        ? "Replacement confirmation"
                        : attempt.exam.assessmentComponentId
                          ? "Other exams using this assessment component"
                          : "Related examinations — verify replacement"}
                    </p>
                    {attempt.exam.replacedByExamId ? (
                      <p className="text-sm text-green-700">
                        Replacement confirmed: exam #
                        {attempt.exam.replacedByExamId}.
                      </p>
                    ) : null}
                    {related.map((exam) => {
                      const learnerAttempts = exam.attempts.filter(
                        (item) => item.studentId === attempt.studentId
                      )
                      return (
                        <div key={exam.id} className="text-sm">
                          <p className="font-medium">
                            {exam.title} (Exam #{exam.id}, {exam.totalMarks}{" "}
                            marks, {exam.status})
                          </p>
                          {exam.replaces?.id === attempt.exam.id ? (
                            <p className="pl-3 text-sm font-medium text-green-700">
                              Confirmed replacement for this examination.
                            </p>
                          ) : null}
                          {learnerAttempts.length > 0 ? (
                            learnerAttempts.map((item) => (
                              <p
                                key={item.attemptNumber}
                                className="pl-3 text-muted-foreground"
                              >
                                Learner attempt #{item.attemptNumber}:{" "}
                                {item.status}
                                {item.result
                                  ? " · " +
                                    Number(item.result.score) +
                                    " marks · " +
                                    Number(item.result.percentage).toFixed(2) +
                                    "% · Grade " +
                                    item.result.grade
                                  : " · No submitted result"}
                              </p>
                            ))
                          ) : (
                            <p className="pl-3 text-muted-foreground">
                              No attempt by this learner.
                            </p>
                          )}
                          {!attempt.exam.assessmentComponentId &&
                          !attempt.exam.replacedByExamId &&
                          exam.assessmentComponentId !== null &&
                          exam.status === "CLOSED" &&
                          learnerAttempts.some(
                            (item) =>
                              (item.status === "SUBMITTED" ||
                                item.status === "GRADED") &&
                              item.result
                          ) ? (
                            <ConfirmExamReplacementButton
                              oldExamId={attempt.exam.id}
                              replacementExamId={exam.id}
                            />
                          ) : null}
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
                    This attempt cannot be abandoned here because it has saved
                    work, a result, or its exam is not closed.
                  </p>
                ) : null}
              </section>
            )
          })}
        </div>
      )}

      {totalAttempts > 0 ? (
        <nav
          aria-label="CBT history pagination"
          className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
        >
          <p className="text-sm text-muted-foreground">
            Showing {(currentPage - 1) * PAGE_SIZE + 1}–
            {Math.min(currentPage * PAGE_SIZE, totalAttempts)} of{" "}
            {totalAttempts}
          </p>
          <div className="flex items-center gap-2">
            {currentPage > 1 ? (
              <Link
                href={buildPageHref(currentPage - 1, filters)}
                className="rounded-md border px-3 py-2 text-sm hover:bg-muted"
              >
                Previous
              </Link>
            ) : (
              <span className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
                Previous
              </span>
            )}
            {currentPage < totalPages ? (
              <Link
                href={buildPageHref(currentPage + 1, filters)}
                className="rounded-md border px-3 py-2 text-sm hover:bg-muted"
              >
                Next
              </Link>
            ) : (
              <span className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
                Next
              </span>
            )}
          </div>
        </nav>
      ) : null}
    </main>
  )
}
