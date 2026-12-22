"use client"

import Link from "next/link"
import { useMemo, useState } from "react"

type ComponentResult = {
  id: number
  componentName: string
  maxScore: number
  weightPercentage: number
  normalizedScore: number
}

type DraftResultRow = {
  id: number
  termResultId: number
  studentName: string
  admissionNo: string | null
  className: string
  subjectId: number
  subjectName: string
  componentResults: ComponentResult[]
  totalScore: number
  percentage: number
  grade: string
  remark: string
  subjectPosition: number | null
  termAverage: number
  classPosition: number | null
  classPopulation: number
  status: "DRAFT" | "FINALIZED"
}

type ComponentHeader = {
  name: string
  maxMarks: number
  weight: number
}

type Props = {
  rows: DraftResultRow[]
  componentHeaders: ComponentHeader[]
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100]

function formatScore(value: number) {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })
}

function getPageItems(currentPage: number, totalPages: number) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  }

  if (currentPage <= 3) {
    return [1, 2, 3, 4, "ellipsis-end" as const, totalPages]
  }

  if (currentPage >= totalPages - 2) {
    return [
      1,
      "ellipsis-start" as const,
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages,
    ]
  }

  return [
    1,
    "ellipsis-start" as const,
    currentPage - 1,
    currentPage,
    currentPage + 1,
    "ellipsis-end" as const,
    totalPages,
  ]
}

function StatusBadge({ status }: { status: DraftResultRow["status"] }) {
  const isFinalized = status === "FINALIZED"

  return (
    <span
      className={
        isFinalized
          ? "inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
          : "inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300"
      }
    >
      {isFinalized ? "Finalized" : "Draft"}
    </span>
  )
}

/**
 * The server supplies rows grouped by class.
 * Keep that class grouping intact, then order each class by
 * overall class position. Subject rows for the same learner
 * remain together and are ordered by subject name.
 *
 * This changes display order only. It does not recalculate ranks.
 */
function sortRowsByClassRanking(rows: DraftResultRow[]) {
  const classGroups: DraftResultRow[][] = []

  for (const row of rows) {
    const currentGroup = classGroups[classGroups.length - 1]

    if (!currentGroup || currentGroup[0].className !== row.className) {
      classGroups.push([row])
    } else {
      currentGroup.push(row)
    }
  }

  return classGroups.flatMap((group) =>
    [...group].sort((a, b) => {
      if (a.classPosition === null && b.classPosition !== null) return 1
      if (a.classPosition !== null && b.classPosition === null) return -1

      if (
        a.classPosition !== null &&
        b.classPosition !== null &&
        a.classPosition !== b.classPosition
      ) {
        return a.classPosition - b.classPosition
      }

      return (
        a.studentName.localeCompare(b.studentName) ||
        a.subjectName.localeCompare(b.subjectName)
      )
    })
  )
}

export default function TermResultsTableClient({
  rows,
  componentHeaders,
}: Props) {
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const filteredRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()

    const matchingRows = query
      ? rows.filter((row) =>
          [
            row.studentName,
            row.admissionNo ?? "",
            row.className,
            row.subjectName,
            row.grade,
            row.remark,
          ].some((value) => value.toLocaleLowerCase().includes(query))
        )
      : rows

    return sortRowsByClassRanking(matchingRows)
  }, [rows, search])

  const totalRows = filteredRows.length
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize))
  const currentPage = Math.min(page, totalPages)
  const startIndex = (currentPage - 1) * pageSize
  const visibleRows = filteredRows.slice(startIndex, startIndex + pageSize)
  const firstRow = totalRows === 0 ? 0 : startIndex + 1
  const lastRow = Math.min(startIndex + pageSize, totalRows)

  function changePage(nextPage: number) {
    setPage(Math.max(1, Math.min(totalPages, nextPage)))
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="min-w-0 flex-1">
          <label htmlFor="term-results-search" className="sr-only">
            Search students, admission numbers or subjects
          </label>
          <input
            id="term-results-search"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="Search student, admission no. or subject..."
            className="h-11 w-full rounded-xl border border-input bg-background px-4 text-sm transition-shadow duration-200 outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring motion-reduce:transition-none sm:max-w-md"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            <span className="font-semibold text-foreground">{totalRows}</span>{" "}
            {totalRows === 1 ? "subject result" : "subject results"}
          </p>

          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch("")
                setPage(1)
              }}
              className="h-9 rounded-lg px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/10 motion-reduce:transition-none"
            >
              Clear search
            </button>
          )}
        </div>
      </div>

      {totalRows === 0 ? (
        <div className="rounded-2xl border border-dashed bg-muted/20 px-4 py-12 text-center">
          <p className="font-semibold">
            {rows.length === 0
              ? "No term results found"
              : "No matching results"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {rows.length === 0
              ? "Calculate term results for the selected academic period to see them here."
              : "Try a different student name, admission number or subject."}
          </p>

          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch("")
                setPage(1)
              }}
              className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Clear search
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {visibleRows.map((row) => (
              <article
                key={row.id}
                className="rounded-2xl border bg-card p-4 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold text-foreground">
                      {row.studentName}
                    </h3>
                    <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                      {row.admissionNo ?? "No admission number"} ·{" "}
                      {row.className}
                    </p>
                  </div>
                  <StatusBadge status={row.status} />
                </div>

                <div className="mt-4 flex items-start justify-between gap-3 border-t pt-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                      Subject
                    </p>
                    <p className="mt-0.5 truncate font-semibold">
                      {row.subjectName}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                      Grade
                    </p>
                    <span className="mt-0.5 inline-flex min-w-10 justify-center rounded-lg bg-primary/10 px-2.5 py-1 text-sm font-bold text-primary">
                      {row.grade}
                    </span>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-muted/50 p-2.5">
                    <p className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                      Total
                    </p>
                    <p className="mt-1 text-sm font-bold tabular-nums">
                      {formatScore(row.totalScore)}
                    </p>
                  </div>

                  <div className="rounded-xl bg-muted/50 p-2.5">
                    <p className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                      Average
                    </p>
                    <p className="mt-1 text-sm font-bold tabular-nums">
                      {formatScore(row.percentage)}%
                    </p>
                  </div>

                  <div className="rounded-xl bg-muted/50 p-2.5">
                    <p className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                      Subject position
                    </p>
                    <p className="mt-1 text-sm font-bold tabular-nums">
                      {row.subjectPosition ?? "—"}
                    </p>
                  </div>
                </div>

                <details className="mt-3 rounded-xl border bg-background">
                  <summary className="cursor-pointer px-3 py-2.5 text-xs font-semibold text-muted-foreground">
                    Assessment breakdown
                  </summary>

                  <div className="grid grid-cols-2 gap-2 border-t p-3">
                    {componentHeaders.map((header) => {
                      const component = row.componentResults.find(
                        (item) => item.componentName === header.name
                      )

                      return (
                        <div key={header.name} className="min-w-0">
                          <p className="truncate text-[11px] text-muted-foreground">
                            {header.name}
                          </p>
                          <p className="text-sm font-semibold tabular-nums">
                            {component
                              ? `${formatScore(component.normalizedScore)} / ${formatScore(component.maxScore)}`
                              : "—"}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                </details>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
                  <span>
                    Term average:{" "}
                    <strong className="text-foreground">
                      {formatScore(row.termAverage)}%
                    </strong>
                  </span>

                  <span>
                    Overall class position:{" "}
                    <strong className="text-foreground">
                      {row.classPosition ?? "—"} / {row.classPopulation}
                    </strong>
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between gap-3">
                  <p className="min-w-0 truncate text-xs text-muted-foreground">
                    {row.remark}
                  </p>

                  <Link
                    href={`/dashboard/results/term-reports/${row.termResultId}`}
                    className="shrink-0 text-xs font-semibold text-primary hover:underline"
                  >
                    View report
                  </Link>
                </div>
              </article>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-2xl border bg-card shadow-sm md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-sm">
                <thead className="bg-muted/70">
                  <tr className="border-b">
                    <th className="sticky left-0 z-10 bg-muted/95 px-3 py-3 text-left font-semibold">
                      Student
                    </th>
                    <th className="px-3 py-3 text-left font-semibold">
                      Subject
                    </th>

                    {componentHeaders.map((component) => (
                      <th
                        key={component.name}
                        className="px-2 py-3 text-center font-semibold"
                      >
                        <div>{component.name}</div>
                        <div className="mt-0.5 text-[10px] font-normal text-muted-foreground">
                          {formatScore(component.maxMarks)} marks ·{" "}
                          {formatScore(component.weight)}%
                        </div>
                      </th>
                    ))}

                    <th className="px-3 py-3 text-center font-semibold">
                      Total
                    </th>
                    <th className="px-3 py-3 text-center font-semibold">
                      Average
                    </th>
                    <th className="px-3 py-3 text-center font-semibold">
                      Grade
                    </th>
                    <th className="px-3 py-3 text-center font-semibold">
                      Subject position
                    </th>
                    <th className="px-3 py-3 text-center font-semibold">
                      Term average
                    </th>
                    <th className="px-3 py-3 text-center font-semibold">
                      Overall class position
                    </th>
                    <th className="px-3 py-3 text-center font-semibold">
                      Status
                    </th>
                    <th className="px-3 py-3 text-left font-semibold">
                      Report
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {visibleRows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b transition-colors duration-200 last:border-0 hover:bg-muted/35 motion-reduce:transition-none"
                    >
                      <td className="sticky left-0 z-[1] bg-card px-3 py-3">
                        <div className="min-w-36">
                          <p className="font-semibold">{row.studentName}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                            {row.admissionNo ?? "No admission number"}
                          </p>
                        </div>
                      </td>

                      <td className="px-3 py-3 font-medium">
                        {row.subjectName}
                      </td>

                      {componentHeaders.map((header) => {
                        const component = row.componentResults.find(
                          (item) => item.componentName === header.name
                        )

                        return (
                          <td
                            key={header.name}
                            className="px-2 py-3 text-center tabular-nums"
                          >
                            {component
                              ? formatScore(component.normalizedScore)
                              : "—"}
                          </td>
                        )
                      })}

                      <td className="px-3 py-3 text-center font-semibold tabular-nums">
                        {formatScore(row.totalScore)}
                      </td>

                      <td className="px-3 py-3 text-center font-semibold tabular-nums">
                        {formatScore(row.percentage)}%
                      </td>

                      <td className="px-3 py-3 text-center">
                        <span className="inline-flex min-w-10 justify-center rounded-lg bg-primary/10 px-2.5 py-1 font-bold text-primary">
                          {row.grade}
                        </span>
                      </td>

                      <td className="px-3 py-3 text-center tabular-nums">
                        {row.subjectPosition ?? "—"}
                      </td>

                      <td className="px-3 py-3 text-center tabular-nums">
                        {formatScore(row.termAverage)}%
                      </td>

                      <td className="px-3 py-3 text-center tabular-nums">
                        {row.classPosition ?? "—"} / {row.classPopulation}
                      </td>

                      <td className="px-3 py-3 text-center">
                        <StatusBadge status={row.status} />
                      </td>

                      <td className="px-3 py-3">
                        <Link
                          href={`/dashboard/results/term-reports/${row.termResultId}`}
                          className="text-xs font-semibold whitespace-nowrap text-primary hover:underline"
                        >
                          View report
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {totalRows > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-3 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground sm:justify-start sm:text-sm">
            <p aria-live="polite">
              Showing <strong className="text-foreground">{firstRow}</strong>–{" "}
              <strong className="text-foreground">{lastRow}</strong> of{" "}
              <strong className="text-foreground">{totalRows}</strong>
            </p>

            <label className="flex items-center gap-2">
              Rows per page
              <select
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
            </label>
          </div>

          <nav
            aria-label="Draft results pagination"
            className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-end"
          >
            <button
              type="button"
              onClick={() => changePage(currentPage - 1)}
              disabled={currentPage === 1}
              className="h-9 rounded-lg border px-3 text-xs font-medium transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40 sm:text-sm"
            >
              Previous
            </button>

            {getPageItems(currentPage, totalPages).map((item, index) =>
              typeof item === "number" ? (
                <button
                  key={item}
                  type="button"
                  aria-current={item === currentPage ? "page" : undefined}
                  onClick={() => changePage(item)}
                  className={
                    item === currentPage
                      ? "h-9 min-w-9 rounded-lg bg-primary px-2.5 text-sm font-semibold text-primary-foreground shadow-sm"
                      : "h-9 min-w-9 rounded-lg border px-2.5 text-sm font-medium transition-colors hover:bg-muted"
                  }
                >
                  {item}
                </button>
              ) : (
                <span
                  key={item + index}
                  aria-hidden="true"
                  className="px-1 text-sm text-muted-foreground"
                >
                  …
                </span>
              )
            )}

            <button
              type="button"
              onClick={() => changePage(currentPage + 1)}
              disabled={currentPage === totalPages}
              className="h-9 rounded-lg border px-3 text-xs font-medium transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40 sm:text-sm"
            >
              Next
            </button>
          </nav>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Assessment marks and result summaries are displayed from the saved
        term-result snapshots.
      </p>
    </div>
  )
}
