import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import TermResultsTableClient from "./term_results_table_client"

type Props = {
  selectedClassId?: string
  selectedSubjectId?: string
  sessionId: number | null
  termId: number | null
}

const REQUIRED_COMPONENT_ORDER = [
  "1st Test",
  "2nd Test",
  "Assignment",
  "Class Activities",
  "Objective",
  "Theory",
]

const formatScore = (value: number) =>
  value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })

export default async function TermResultsTable({
  selectedClassId,
  selectedSubjectId,
  sessionId,
  termId,
}: Props) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    redirect("/dashboard")
  }

  if (!sessionId || !termId) {
    return (
      <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
        Configure the current academic session and term to view term results.
      </p>
    )
  }

  const schoolId = session.user.schoolId
  const classId = Number(selectedClassId)

  const validClassId =
    Number.isInteger(classId) && classId > 0 ? classId : undefined

  const termResults = await prisma.termResult.findMany({
    where: {
      schoolId,
      sessionId,
      termId,
      ...(validClassId ? { classId: validClassId } : {}),
    },
    include: {
      student: {
        select: {
          firstName: true,
          lastName: true,
          admissionNo: true,
        },
      },
      class: {
        select: {
          name: true,
        },
      },
      subjectResults: {
        include: {
          subject: {
            select: {
              id: true,
              name: true,
            },
          },
          componentResults: {
            select: {
              id: true,
              componentName: true,
              maxScore: true,
              weightPercentage: true,
              normalizedScore: true,
            },
          },
        },
      },
    },
    orderBy: [
      { classId: "asc" },
      { position: "asc" },
      { student: { firstName: "asc" } },
    ],
  })

  const allSubjects = Array.from(
    new Map(
      termResults.flatMap((result) =>
        result.subjectResults.map((subjectResult) => [
          subjectResult.subject.id,
          subjectResult.subject,
        ])
      )
    ).values()
  ).sort((a, b) => a.name.localeCompare(b.name))

  const parsedSubjectId = Number(selectedSubjectId)

  const validSubjectId =
    selectedSubjectId &&
    Number.isInteger(parsedSubjectId) &&
    allSubjects.some((subject) => subject.id === parsedSubjectId)
      ? parsedSubjectId
      : undefined

  const displayedRows = termResults.flatMap((result) =>
    result.subjectResults
      .filter(
        (subjectResult) =>
          !validSubjectId || subjectResult.subject.id === validSubjectId
      )
      .map((subjectResult) => ({
        termResult: result,
        subjectResult,
      }))
  )

  const allComponentResults = displayedRows.flatMap(
    ({ subjectResult }) => subjectResult.componentResults
  )

  const availableNames = Array.from(
    new Set(allComponentResults.map((component) => component.componentName))
  )

  // Preserve the configured standard order and retain custom components.
  const componentNames = [
    ...REQUIRED_COMPONENT_ORDER.filter((name) => availableNames.includes(name)),
    ...availableNames
      .filter((name) => !REQUIRED_COMPONENT_ORDER.includes(name))
      .sort((a, b) => a.localeCompare(b)),
  ]

  const componentHeaders = componentNames.map((name) => {
    const component = allComponentResults.find(
      (item) => item.componentName === name
    )

    return {
      name,
      maxMarks: component ? Number(component.maxScore) : 0,
      weight: component ? Number(component.weightPercentage) : 0,
    }
  })

  const rows = displayedRows.map(({ termResult, subjectResult }) => ({
    id: subjectResult.id,
    termResultId: termResult.id,
    studentName: `${termResult.student.firstName} ${termResult.student.lastName}`,
    admissionNo: termResult.student.admissionNo,
    className: termResult.class.name,
    subjectId: subjectResult.subject.id,
    subjectName: subjectResult.subject.name,
    componentResults: subjectResult.componentResults.map((component) => ({
      id: component.id,
      componentName: component.componentName,
      maxScore: Number(component.maxScore),
      weightPercentage: Number(component.weightPercentage),
      normalizedScore: Number(component.normalizedScore),
    })),
    totalScore: Number(subjectResult.totalScore),
    percentage: Number(subjectResult.percentage),
    grade: subjectResult.grade,
    remark: subjectResult.remark,
    subjectPosition: subjectResult.position,
    termAverage: Number(termResult.averagePercentage),
    classPosition: termResult.position,
    classPopulation: termResult.classPopulation,
    status: termResult.status,
  }))

  return (
    <div className="space-y-4">
      <form
        method="GET"
        className="flex flex-col gap-3 rounded-2xl border bg-card p-3 shadow-sm sm:flex-row sm:items-end sm:p-4"
      >
        <input
          type="hidden"
          name="classId"
          value={validClassId ?? ""}
        />

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <label htmlFor="termSubjectId" className="text-sm font-medium">
            Filter term results by subject
          </label>

          <select
            id="termSubjectId"
            name="termSubjectId"
            defaultValue={validSubjectId?.toString() ?? ""}
            className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring sm:max-w-sm"
          >
            <option value="">All subjects</option>

            {allSubjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          className="h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
        >
          Apply subject filter
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-muted/40 px-3 py-2.5 text-xs sm:text-sm">
        <p>
          <span className="text-muted-foreground">Students:</span>{" "}
          <strong>{termResults.length}</strong>
        </p>
        <p>
          <span className="text-muted-foreground">Subject rows:</span>{" "}
          <strong>{displayedRows.length}</strong>
        </p>
        <p className="text-muted-foreground">
          Result records are shown as saved: Draft or Finalized.
        </p>
      </div>

      <TermResultsTableClient
        rows={rows}
        componentHeaders={componentHeaders}
      />

      {componentHeaders.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Assessment columns show the saved normalized marks against each
          component's configured maximum. Component weights are shown in the
          table headings.
        </p>
      )}
    </div>
  )
}
