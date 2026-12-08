
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import AssessmentComponentForm from "./components/assessment_component_form"
import AssessmentTemplateManager from "./components/assessment_template_manager"
import AssessmentStructureMigration from "./components/assessment_structure_migration"

export default async function AssessmentComponentsPage() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return (
      <div className="rounded-xl border p-6">
        <h1 className="text-xl font-semibold">Assessment Setup</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This page is available to School Administrators.
        </p>
      </div>
    )
  }

  const schoolId = session.user.schoolId

  const [classes, subjects, currentSession, currentTerm, template] =
    await Promise.all([
      prisma.class.findMany({
        where: { schoolId },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.subject.findMany({
        where: { schoolId },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.academicSession.findFirst({
        where: { schoolId, isCurrent: true },
      }),
      prisma.academicTerm.findFirst({
        where: {
          schoolId,
          isCurrent: true,
          session: { isCurrent: true },
        },
      }),
      prisma.assessmentTemplate.findFirst({
        where: { schoolId, isActive: true },
        include: {
          components: { orderBy: { sortOrder: "asc" } },
        },
        orderBy: { version: "desc" },
      }),
    ])

  const validPeriod =
    Boolean(currentSession) &&
    Boolean(currentTerm) &&
    currentTerm?.sessionId === currentSession?.id

  const components = validPeriod
    ? await prisma.assessmentComponent.findMany({
        where: {
          schoolId,
          sessionId: currentSession!.id,
          termId: currentTerm!.id,
        },
        include: {
          class: { select: { name: true } },
          subject: { select: { name: true } },
        },
        orderBy: [
          { classId: "asc" },
          { subjectId: "asc" },
          { sortOrder: "asc" },
        ],
      })
    : []

  const assignments = await prisma.teacherAssignment.findMany({
    where: {
      class: { schoolId },
      subject: { schoolId },
    },
    select: {
      classId: true,
      subjectId: true,
      class: { select: { name: true } },
      subject: { select: { name: true } },
    },
    distinct: ["classId", "subjectId"],
    orderBy: [{ classId: "asc" }, { subjectId: "asc" }],
  })

  const componentCounts = new Map<string, number>()

  for (const component of components) {
    const key = `${component.classId}:${component.subjectId}`
    componentCounts.set(key, (componentCounts.get(key) ?? 0) + 1)
  }

  const pairs = assignments.map((assignment) => ({
    classId: assignment.classId,
    subjectId: assignment.subjectId,
    className: assignment.class.name,
    subjectName: assignment.subject.name,
    existingComponentCount:
      componentCounts.get(
        `${assignment.classId}:${assignment.subjectId}`
      ) ?? 0,
  }))

  const serialisedComponents = components.map((component) => ({
    id: component.id,
    name: component.name,
    maxScore: Number(component.maxScore),
    weightPercentage: Number(component.weightPercentage),
    isActive: component.isActive,
    classId: component.classId,
    subjectId: component.subjectId,
    className: component.class.name,
    subjectName: component.subject.name,
  }))

  const serialisedTemplate = template
    ? {
        id: template.id,
        name: template.name,
        version: template.version,
        components: template.components.map((component) => ({
          id: component.id,
          code: component.code,
          name: component.name,
          maxScore: Number(component.maxScore),
          weightPercentage: Number(component.weightPercentage),
          sortOrder: component.sortOrder,
        })),
      }
    : null

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Assessment Setup</h1>
        <p className="text-sm text-muted-foreground">
          Configure the school's standard assessment structure and
          percentage weights for each class and subject.
        </p>
        <p className="mt-2 text-sm font-medium">
          Current session: {currentSession?.name ?? "Not configured"} ·
          Current term: {currentTerm?.name ?? "Not configured"}
        </p>
      </div>

      <AssessmentTemplateManager
        template={serialisedTemplate}
        pairs={pairs}
        hasCurrentSession={Boolean(validPeriod)}
      />

      <AssessmentStructureMigration
        sessionName={validPeriod ? currentSession?.name ?? null : null}
        termName={validPeriod ? currentTerm?.name ?? null : null}
      />

      <AssessmentComponentForm
        classes={classes}
        subjects={subjects}
        components={serialisedComponents}
      />
    </div>
  )
}
