
"use client"

import { useState, type FormEvent } from "react"
import {
  keepPreviousData,
  useQuery,
} from "@tanstack/react-query"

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

async function fetchCbtResults(
  filters: Filters
): Promise<CbtResultsResponse> {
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
  const [filters, setFilters] = useState<Filters>({
    classId: selectedClassId ?? "",
    subjectId: selectedSubjectId ?? "",
    examId: selectedExamId ?? "",
  })

  const [draftFilters, setDraftFilters] = useState<Filters>({
    classId: selectedClassId ?? "",
    subjectId: selectedSubjectId ?? "",
    examId: selectedExamId ?? "",
  })

  const {
    data,
    isPending,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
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
  }

  if (isPending) {
    return (
      <div className="py-8 text-sm text-muted-foreground">
        Loading CBT examination results...
      </div>
    )
  }

  if (isError) {
    return (
      <div className="space-y-3 rounded-md border p-4">
        <p className="text-sm text-destructive">
          {error instanceof Error
            ? error.message
            : "Unable to load examination results."}
        </p>

        <button
          type="button"
          onClick={() => refetch()}
          className="h-9 rounded-md border px-3 text-sm font-medium"
        >
          Try again
        </button>
      </div>
    )
  }

  const classes = data?.classes ?? []
  const subjects = data?.subjects ?? []
  const exams = data?.exams ?? []
  const results = data?.results ?? []

  return (
    <div className="space-y-4">
      <form
        onSubmit={applyFilters}
        className="flex flex-wrap items-end gap-3"
      >
        <div className="flex flex-col gap-1">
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
            className="h-10 min-w-48 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All classes</option>

            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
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
            className="h-10 min-w-48 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All subjects</option>

            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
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
            className="h-10 min-w-48 rounded-md border border-input bg-background px-3 text-sm"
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
          className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Apply filters
        </button>

        <button
          type="button"
          onClick={resetFilters}
          className="h-10 rounded-md border px-4 text-sm font-medium"
        >
          Clear filters
        </button>
      </form>

      {isFetching && (
        <p className="text-xs text-muted-foreground">
          Updating examination results...
        </p>
      )}

      {results.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No examination results found for this selection.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Admission No.</TableHead>
                <TableHead>Class</TableHead>
                <TableHead>Examination</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Score</TableHead>
                <TableHead>Percentage</TableHead>
                <TableHead>Grade</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {results.map((result) => {
                const { student, exam } = result.attempt

                return (
                  <TableRow key={result.id}>
                    <TableCell>
                      {student.firstName} {student.lastName}
                    </TableCell>

                    <TableCell>{student.admissionNo}</TableCell>
                    <TableCell>{student.class.name}</TableCell>
                    <TableCell>{exam.title}</TableCell>
                    <TableCell>{exam.subject.name}</TableCell>

                    <TableCell>
                      {result.score.toFixed(2)} / {exam.totalMarks}
                    </TableCell>

                    <TableCell>
                      {result.percentage.toFixed(1)}%
                    </TableCell>

                    <TableCell>{result.grade}</TableCell>

                    <TableCell>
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
      )}
    </div>
  )
}
