"use client"

import { useMemo, useState, type FormEvent } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

type FilterClass = {
  id: number
  name: string
}

type FilterSubject = {
  id: number
  name: string
}

type FilterExam = {
  id: number
  title: string
  subject: FilterSubject
}

type CbtResult = {
  id: number
  score: number
  percentage: number
  grade: string
  gradeColorIndex?: number | null
  gradeRemark?: string | null
  generatedAt: string
  attempt: {
    student: {
      firstName: string
      lastName: string
      admissionNo: string
      class: { name: string }
    }
    exam: {
      title: string
      totalMarks: number
      subject: { name: string }
    }
  }
}

type CbtResultsResponse = {
  classes: FilterClass[]
  subjects: FilterSubject[]
  exams: FilterExam[]
  results: CbtResult[]
  error?: string
}

type Filters = {
  classId: string
  subjectId: string
  examId: string
}

type ResultTableProps = {
  selectedClassId?: string
  selectedSubjectId?: string
  selectedExamId?: string
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

const GRADE_THEMES = [
  {
    badge:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
    value: "text-emerald-700 dark:text-emerald-300",
  },
  {
    badge:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300",
    value: "text-blue-700 dark:text-blue-300",
  },
  {
    badge:
      "border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-800 dark:bg-cyan-950 dark:text-cyan-300",
    value: "text-cyan-700 dark:text-cyan-300",
  },
  {
    badge:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300",
    value: "text-amber-700 dark:text-amber-300",
  },
  {
    badge:
      "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-300",
    value: "text-orange-700 dark:text-orange-300",
  },
  {
    badge:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-300",
    value: "text-rose-700 dark:text-rose-300",
  },
]

function getGradeTheme(index?: number | null) {
  if (index === null || index === undefined || index < 0) {
    return {
      badge: "border-border bg-muted text-foreground",
      value: "text-foreground",
    }
  }

  return GRADE_THEMES[Math.min(index, GRADE_THEMES.length - 1)]
}

async function fetchCbtResults(filters: Filters): Promise<CbtResultsResponse> {
  const params = new URLSearchParams()

  if (filters.classId) params.set("classId", filters.classId)
  if (filters.subjectId) params.set("subjectId", filters.subjectId)
  if (filters.examId) params.set("examId", filters.examId)

  const response = await fetch(
    `/api/dashboard/results/cbt?${params.toString()}`,
    {
      method: "GET",
      cache: "no-store",
    }
  )

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.error ?? "Unable to load examination results.")
  }

  return data
}

export default function ResultTable({
  selectedClassId,
  selectedSubjectId,
  selectedExamId,
}: ResultTableProps) {
  const initialFilters = {
    classId: selectedClassId ?? "",
    subjectId: selectedSubjectId ?? "",
    examId: selectedExamId ?? "",
  }

  const [filters, setFilters] = useState<Filters>(initialFilters)
  const [draftFilters, setDraftFilters] = useState<Filters>(initialFilters)
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const { data, isPending, isFetching, isError, error, refetch } = useQuery({
    queryKey: [
      "dashboard",
      "cbt-results",
      filters.classId,
      filters.subjectId,
      filters.examId,
    ],
    queryFn: () => fetchCbtResults(filters),
    placeholderData: keepPreviousData,
  })

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(1)
    setFilters({ ...draftFilters })
  }

  function resetFilters() {
    const emptyFilters = {
      classId: "",
      subjectId: "",
      examId: "",
    }

    setDraftFilters(emptyFilters)
    setFilters(emptyFilters)
    setSearch("")
    setPage(1)
  }

  const classes = data?.classes ?? []
  const subjects = data?.subjects ?? []
  const exams = data?.exams ?? []
  const results = data?.results ?? []

  const filteredResults = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase()

    if (!normalizedSearch) return results

    return results.filter((result) => {
      const student = result.attempt.student

      const fullName = `${student.firstName} ${student.lastName}`.toLowerCase()

      return (
        fullName.includes(normalizedSearch) ||
        student.admissionNo.toLowerCase().includes(normalizedSearch)
      )
    })
  }, [results, search])

  const totalResults = filteredResults.length
  const totalPages = Math.max(1, Math.ceil(totalResults / pageSize))
  const currentPage = Math.min(page, totalPages)

  const paginatedResults = filteredResults.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  const firstResult = totalResults === 0 ? 0 : (currentPage - 1) * pageSize + 1

  const lastResult = Math.min(currentPage * pageSize, totalResults)

  if (isPending) {
    return (
      <div className="py-8 text-sm text-muted-foreground">
        Loading CBT examination results...
      </div>
    )
  }

  if (isError) {
    return (
      <div className="space-y-3 rounded-xl border p-4">
        <p className="text-sm text-destructive">
          {error instanceof Error
            ? error.message
            : "Unable to load examination results."}
        </p>

        <button
          type="button"
          onClick={() => refetch()}
          className="h-9 rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-muted"
        >
          Try again
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Filters */}
      <form
        onSubmit={applyFilters}
        className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cbt-classId" className="text-sm font-medium">
            Filter by class
          </label>

          <select
            id="cbt-classId"
            value={draftFilters.classId}
            onChange={(event) =>
              setDraftFilters((current) => ({
                ...current,
                classId: event.target.value,
                subjectId: "",
                examId: "",
              }))
            }
            className="h-10 min-w-48 rounded-lg border border-input bg-background px-3 text-sm transition-shadow outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">All classes</option>

            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="cbt-subjectId" className="text-sm font-medium">
            Filter by subject
          </label>

          <select
            id="cbt-subjectId"
            value={draftFilters.subjectId}
            onChange={(event) =>
              setDraftFilters((current) => ({
                ...current,
                subjectId: event.target.value,
                examId: "",
              }))
            }
            className="h-10 min-w-48 rounded-lg border border-input bg-background px-3 text-sm transition-shadow outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">All subjects</option>

            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="cbt-examId" className="text-sm font-medium">
            Filter by examination
          </label>

          <select
            id="cbt-examId"
            value={draftFilters.examId}
            onChange={(event) =>
              setDraftFilters((current) => ({
                ...current,
                examId: event.target.value,
              }))
            }
            className="h-10 min-w-48 rounded-lg border border-input bg-background px-3 text-sm transition-shadow outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">All examinations</option>

            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.title} — {exam.subject.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
        >
          Apply filters
        </button>

        <button
          type="button"
          onClick={resetFilters}
          className="h-10 rounded-lg border px-4 text-sm font-medium transition-colors hover:bg-muted"
        >
          Clear filters
        </button>
      </form>

      {/* Search and result count */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-sm">
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="Search student name or admission no."
            aria-label="Search by student name or admission number"
            className="h-11 w-full rounded-xl border border-input bg-background px-4 text-sm transition-shadow outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
          />
        </div>

        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          {isFetching && (
            <span className="animate-pulse text-primary">Updating...</span>
          )}

          <span>
            {totalResults} {totalResults === 1 ? "result" : "results"} found
          </span>
        </div>
      </div>

      {/* Results table */}
      {totalResults === 0 ? (
        <div className="rounded-xl border border-dashed px-4 py-12 text-center">
          <p className="font-medium">
            {results.length === 0
              ? "No examination results found."
              : "No matching students found."}
          </p>

          <p className="mt-1 text-sm text-muted-foreground">
            {results.length === 0
              ? "Try changing your examination filters."
              : "Try another student name or admission number."}
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead className="font-semibold">Student</TableHead>
                  <TableHead className="font-semibold">Admission No.</TableHead>
                  <TableHead className="font-semibold">Class</TableHead>
                  <TableHead className="font-semibold">Examination</TableHead>
                  <TableHead className="font-semibold">Subject</TableHead>
                  <TableHead className="font-semibold">Score</TableHead>
                  <TableHead className="font-semibold">Percentage</TableHead>
                  <TableHead className="font-semibold">Grade</TableHead>
                  <TableHead className="font-semibold">Date</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {paginatedResults.map((result) => {
                  const { student, exam } = result.attempt
                  const theme = getGradeTheme(result.gradeColorIndex)

                  return (
                    <TableRow
                      key={result.id}
                      className="transition-colors hover:bg-muted/40"
                    >
                      <TableCell className="font-medium">
                        {student.firstName} {student.lastName}
                      </TableCell>

                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {student.admissionNo}
                      </TableCell>

                      <TableCell>{student.class.name}</TableCell>

                      <TableCell className="min-w-40">{exam.title}</TableCell>

                      <TableCell>{exam.subject.name}</TableCell>

                      <TableCell>
                        <span
                          className={`font-semibold tabular-nums ${theme.value}`}
                        >
                          {result.score.toFixed(2)}
                        </span>
                        <span className="text-muted-foreground">
                          {" "}
                          / {exam.totalMarks}
                        </span>
                      </TableCell>

                      <TableCell>
                        <span
                          className={`font-semibold tabular-nums ${theme.value}`}
                        >
                          {result.percentage.toFixed(1)}%
                        </span>
                      </TableCell>

                      <TableCell>
                        <span
                          title={result.gradeRemark ?? result.grade}
                          className={`inline-flex min-w-10 items-center justify-center rounded-lg border px-2.5 py-1 text-xs font-bold ${theme.badge}`}
                        >
                          {result.grade}
                        </span>
                      </TableCell>

                      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                        {new Date(result.generatedAt).toLocaleDateString(
                          "en-NG"
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border bg-card p-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>
                Showing{" "}
                <strong className="text-foreground">{firstResult}</strong> to{" "}
                <strong className="text-foreground">{lastResult}</strong> of{" "}
                <strong className="text-foreground">{totalResults}</strong>
              </span>

              <span className="text-muted-foreground/50">|</span>

              <label htmlFor="cbt-page-size">Rows per page</label>

              <select
                id="cbt-page-size"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value))
                  setPage(1)
                }}
                className="h-9 rounded-lg border border-input bg-background px-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="h-9 rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
              >
                Previous
              </button>

              <span className="min-w-24 text-center text-sm font-medium tabular-nums">
                Page {currentPage} of {totalPages}
              </span>

              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() =>
                  setPage((current) => Math.min(totalPages, current + 1))
                }
                className="h-9 rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
