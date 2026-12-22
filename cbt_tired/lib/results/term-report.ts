/**
 * Presentation helpers for the student term report.
 *
 * Everything here reads the snapshots saved by `calculateTermResults`
 * (TermSubjectResult / TermComponentResult). Nothing is recalculated:
 * CA and Exam are sums of the saved `weightedScore` values, and the
 * "out of" figures are sums of the saved `weightPercentage` values, so
 * they reflect the configuration that was active at calculation time
 * (including the NONE-mode Theory 60/60 allocation).
 *
 * CLASSIFICATION RULES (no name guessing)
 * ---------------------------------------
 * The saved snapshot stores the component name, max and weight, but not the
 * template code that says whether a component is CA or Exam. The code can
 * only be read from the live, linked AssessmentComponent. A snapshot row is
 * therefore placed in CA or Exam only when ALL of these hold:
 *   1. the link to the live component still exists,
 *   2. the live component's name, max and weight still equal the snapshot,
 *   3. the live component is still active, and
 *   4. its template code is one of the six standard codes.
 * Otherwise the row is "unplaced": it is never dropped. It is listed in a
 * printed footnote with its saved contribution so the table still reconciles
 * with the saved average, and the reason is stated.
 *
 * Why a row can be unplaced:
 *   NO_GROUP   Custom component (no template link, or a custom template code).
 *              No data anywhere says whether it is CA or Exam.
 *   UNLINKED   The live component was deleted after calculation.
 *   CHANGED    The live component was renamed, re-weighted or deactivated
 *              after calculation, so its current code can no longer be trusted
 *              to describe what was calculated.
 */

export type PlacementReason = "NO_GROUP" | "UNLINKED" | "CHANGED"

export type ReportBucket = "CA" | "EXAM" | "UNPLACED"

export type LiveComponentLink = {
  name: string
  maxScore: unknown
  weightPercentage: unknown
  isActive: boolean
  templateCode: string | null
}

export type ComponentSnapshot = {
  componentName: string
  maxScore: unknown
  weightPercentage: unknown
  weightedScore: unknown
  /** Live component linked from the snapshot, or null when the link is gone. */
  link: LiveComponentLink | null
}

const CA_CODES = new Set([
  "FIRST_TEST",
  "SECOND_TEST",
  "ASSIGNMENT",
  "CLASS_ACTIVITIES",
])

const EXAM_CODES = new Set(["Obj", "Theory"])

const toNumber = (value: unknown) => {
  const number = Number(value ?? 0)

  return Number.isFinite(number) ? number : 0
}

const round2 = (value: number) => Math.round(value * 100) / 100

const same = (a: unknown, b: unknown) =>
  Math.abs(toNumber(a) - toNumber(b)) < 0.005

export function classifyComponent(
  snapshot: Pick<
    ComponentSnapshot,
    "componentName" | "maxScore" | "weightPercentage" | "link"
  >
): { bucket: ReportBucket; reason?: PlacementReason } {
  const { link } = snapshot

  if (!link) return { bucket: "UNPLACED", reason: "UNLINKED" }

  const unchanged =
    link.isActive &&
    link.name === snapshot.componentName &&
    same(link.maxScore, snapshot.maxScore) &&
    same(link.weightPercentage, snapshot.weightPercentage)

  if (!unchanged) return { bucket: "UNPLACED", reason: "CHANGED" }

  if (link.templateCode && CA_CODES.has(link.templateCode)) {
    return { bucket: "CA" }
  }

  if (link.templateCode && EXAM_CODES.has(link.templateCode)) {
    return { bucket: "EXAM" }
  }

  return { bucket: "UNPLACED", reason: "NO_GROUP" }
}

export type UnplacedComponent = {
  name: string
  earned: number
  outOf: number
  reason: PlacementReason
}

export type SubjectReportRow = {
  /** null when the subject has no verified component in that group ("—"). */
  ca: { earned: number; outOf: number } | null
  exam: { earned: number; outOf: number } | null
  unplaced: UnplacedComponent[]
  /** True when the saved components do not add up to the saved percentage. */
  mismatch: boolean
}

export function buildSubjectRow(
  components: ComponentSnapshot[],
  savedPercentage: unknown
): SubjectReportRow {
  let caEarned = 0
  let caOutOf = 0
  let caCount = 0
  let examEarned = 0
  let examOutOf = 0
  let examCount = 0
  let totalEarned = 0
  const unplaced: UnplacedComponent[] = []

  for (const component of components) {
    const earned = toNumber(component.weightedScore)
    const outOf = toNumber(component.weightPercentage)
    const { bucket, reason } = classifyComponent(component)

    totalEarned += earned

    if (bucket === "CA") {
      caEarned += earned
      caOutOf += outOf
      caCount += 1
    } else if (bucket === "EXAM") {
      examEarned += earned
      examOutOf += outOf
      examCount += 1
    } else {
      unplaced.push({
        name: component.componentName,
        earned: round2(earned),
        outOf: round2(outOf),
        reason: reason ?? "NO_GROUP",
      })
    }
  }

  // Each saved weightedScore is rounded to 2dp and the saved percentage is
  // rounded again, so allow half a hundredth per rounding step.
  const tolerance = 0.005 * (components.length + 1) + 0.001

  return {
    ca:
      caCount > 0 ? { earned: round2(caEarned), outOf: round2(caOutOf) } : null,
    exam:
      examCount > 0
        ? { earned: round2(examEarned), outOf: round2(examOutOf) }
        : null,
    unplaced,
    mismatch:
      components.length > 0 &&
      Math.abs(totalEarned - toNumber(savedPercentage)) > tolerance,
  }
}

const REASON_TEXT: Record<PlacementReason, string> = {
  NO_GROUP:
    "custom component with no CA/Exam designation in the saved configuration",
  UNLINKED: "its assessment component was deleted after calculation",
  CHANGED:
    "its assessment component was renamed, re-weighted or deactivated after calculation",
}

export const describeReason = (reason: PlacementReason) => REASON_TEXT[reason]

/** Up to two decimals, trailing zeros removed: 78 → "78", 78.5 → "78.5". */
export const formatMark = (value: unknown) => {
  const number = toNumber(value)

  return String(Number(number.toFixed(2)))
}

export const ordinal = (position: number | null | undefined) => {
  if (!position) return "—"

  const remainder = position % 100

  if (remainder >= 11 && remainder <= 13) return `${position}th`

  switch (position % 10) {
    case 1:
      return `${position}st`
    case 2:
      return `${position}nd`
    case 3:
      return `${position}rd`
    default:
      return `${position}th`
  }
}

/** Returns the shared maximum when every value is identical, else null. */
export const uniformMax = (values: Array<number | undefined>) => {
  const present = values.filter((v): v is number => v !== undefined)

  if (present.length === 0) return null

  return present.every((v) => v === present[0]) ? present[0] : null
}

export type DensityLevel = "comfortable" | "compact" | "dense" | "tight"

/**
 * Print density is chosen from the total vertical load, not subject count
 * alone: each note adds roughly one table row of height, and a long grading
 * key wraps onto a second line.
 */
export const densityForLoad = (load: {
  subjects: number
  notes: number
  gradeCount: number
}): DensityLevel => {
  const effective =
    load.subjects +
    load.notes +
    (load.notes > 0 ? 1 : 0) +
    (load.gradeCount > 6 ? 1 : 0)

  if (effective <= 12) return "comfortable"
  if (effective <= 16) return "compact"
  if (effective <= 20) return "dense"
  return "tight"
}

/* ------------------------------------------------------------------ */
/* View model shared by the page and the presentational component      */
/* ------------------------------------------------------------------ */

export type ReportSubjectInput = {
  id: number
  subjectName: string
  percentage: unknown
  grade: string
  position: number | null
  components: ComponentSnapshot[]
}

export type ReportRow = {
  id: number
  subjectName: string
  percentage: number
  grade: string
  position: number | null
  report: SubjectReportRow
}

export function buildReportRows(subjects: ReportSubjectInput[]): ReportRow[] {
  return [...subjects]
    .sort((a, b) => a.subjectName.localeCompare(b.subjectName))
    .map((subject) => ({
      id: subject.id,
      subjectName: subject.subjectName,
      percentage: toNumber(subject.percentage),
      grade: subject.grade,
      position: subject.position,
      report: buildSubjectRow(subject.components, subject.percentage),
    }))
}
