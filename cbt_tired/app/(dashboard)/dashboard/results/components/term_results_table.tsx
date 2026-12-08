
import Link from "next/link"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"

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

const formatScore = (value: unknown) =>
  Number(value ?? 0).toLocaleString(undefined, {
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
      <p className="text-sm text-muted-foreground">
        Configure the current academic session and term to view term results.
      </p>
    )
  }

  const schoolId = session.user.schoolId
  const classId = Number(selectedClassId)

  const validClassId =
    Number.isInteger(classId) && classId > 0
      ? classId
      : undefined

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
          componentResults: true,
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
          !validSubjectId ||
          subjectResult.subject.id === validSubjectId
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
    new Set(
      allComponentResults.map(
        (component) => component.componentName
      )
    )
  )

  // Keep the six configured components in a predictable order.
  // Any unexpected legacy names are displayed after them.
  const componentNames = [
    ...REQUIRED_COMPONENT_ORDER.filter((name) =>
      availableNames.includes(name)
    ),
    ...availableNames
      .filter(
        (name) => !REQUIRED_COMPONENT_ORDER.includes(name)
      )
      .sort((a, b) => a.localeCompare(b)),
  ]

  const componentHeaders = componentNames.map((name) => {
    const component = allComponentResults.find(
      (item) => item.componentName === name
    )

    return {
      name,
      maxMarks: component ? Number(component.maxScore) : 0,
      weight: component
        ? Number(component.weightPercentage)
        : 0,
    }
  })

  return (
    <div className="space-y-4">
      <form method="GET" className="flex flex-wrap items-end gap-3">
        <input
          type="hidden"
          name="classId"
          value={validClassId ?? ""}
        />

        <div className="flex flex-col gap-1">
          <label
            htmlFor="termSubjectId"
            className="text-sm font-medium"
          >
            Filter term results by subject
          </label>

          <select
            id="termSubjectId"
            name="termSubjectId"
            defaultValue={validSubjectId?.toString() ?? ""}
            className="h-10 min-w-48 rounded-md border border-input bg-background px-3 text-sm"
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
          className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Apply
        </button>
      </form>

      {displayedRows.length === 0 ? (
        <p className="rounded-md border p-6 text-sm text-muted-foreground">
          No calculated term results found for this class, subject and
          academic period. Calculate term results first.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <p>
              <strong>Students:</strong> {termResults.length}
            </p>

            <p>
              <strong>Subject rows:</strong> {displayedRows.length}
            </p>

            <p className="text-muted-foreground">
              <strong>Status:</strong> Draft / Finalized as shown below
            </p>
          </div>

          <div className="overflow-x-auto rounded-md border">
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="px-3 py-3 text-left">
                    Student
                  </th>

                  <th className="px-3 py-3 text-left">
                    Subject
                  </th>

                  {componentHeaders.map((component) => (
                    <th
                      key={component.name}
                      className="px-2 py-3 text-center"
                    >
                      <div className="font-semibold">
                        {component.name}
                      </div>

                      <div className="text-xs font-normal text-muted-foreground">
                        Marks: {formatScore(component.maxMarks)}
                      </div>

                      <div className="text-xs font-normal text-muted-foreground">
                        Weight: {formatScore(component.weight)}%
                      </div>
                    </th>
                  ))}

                  <th className="px-3 py-3 text-center">
                    Subject Total
                  </th>

                  <th className="px-3 py-3 text-center">
                    Percentage
                  </th>

                  <th className="px-3 py-3 text-center">
                    Grade
                  </th>

                  <th className="px-3 py-3 text-left">
                    Remark
                  </th>

                  <th className="px-3 py-3 text-center">
                    Subject Position
                  </th>

                  <th className="px-3 py-3 text-center">
                    Term Average
                  </th>

                  <th className="px-3 py-3 text-center">
                    Class Position
                  </th>

                  <th className="px-3 py-3 text-center">
                    Status
                  </th>
                </tr>
              </thead>

              <tbody>
                {displayedRows.map(({ termResult, subjectResult }) => (
                  <tr
                    key={`${termResult.id}-${subjectResult.id}`}
                    className="border-t"
                  >
                    <td className="px-3 py-3">
                      <div className="font-medium">
                        {termResult.student.firstName}{" "}
                        {termResult.student.lastName}
                      </div>

                      <Link
                        href={`/dashboard/results/term-reports/${termResult.id}`}
                        className="mt-1 inline-block text-xs font-medium text-primary hover:underline"
                      >
                        View Report →
                      </Link>
                    </td>

                    <td className="px-3 py-3">
                      {subjectResult.subject.name}
                    </td>

                    {componentNames.map((name) => {
                      const component =
                        subjectResult.componentResults.find(
                          (item) => item.componentName === name
                        )

                      return (
                        <td
                          key={name}
                          className="px-2 py-3 text-center font-semibold"
                        >
                          {component
                            ? formatScore(component.normalizedScore)
                            : "—"}
                        </td>
                      )
                    })}

                    <td className="px-3 py-3 text-center font-semibold">
                      {formatScore(subjectResult.totalScore)}
                    </td>

                    <td className="px-3 py-3 text-center">
                      {formatScore(subjectResult.percentage)}%
                    </td>

                    <td className="px-3 py-3 text-center font-semibold">
                      {subjectResult.grade}
                    </td>

                    <td className="px-3 py-3">
                      {subjectResult.remark}
                    </td>

                    <td className="px-3 py-3 text-center">
                      {subjectResult.position ?? "—"}
                    </td>

                    <td className="px-3 py-3 text-center">
                      {formatScore(termResult.averagePercentage)}%
                    </td>

                    <td className="px-3 py-3 text-center">
                      {termResult.position ?? "—"} /{" "}
                      {termResult.classPopulation}
                    </td>

                    <td className="px-3 py-3 text-center">
                      <span
                        className={
                          termResult.status === "FINALIZED"
                            ? "font-medium text-green-600"
                            : "font-medium text-amber-600"
                        }
                      >
                        {termResult.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-muted-foreground">
            Assessment columns display normalized marks against each
            component's configured maximum. The weight percentage is
            shown in each column heading.
          </p>
        </>
      )}
    </div>
  )
}
