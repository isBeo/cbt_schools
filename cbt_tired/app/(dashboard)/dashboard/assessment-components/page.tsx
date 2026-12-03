import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import AssessmentComponentForm from "./components/assessment_component_form"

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

  const [classes, subjects, currentSession, currentTerm] = await Promise.all([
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
  ])

  const components =
    currentSession && currentTerm
      ? await prisma.assessmentComponent.findMany({
          where: {
            schoolId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Assessment Setup</h1>
        <p className="text-sm text-muted-foreground">
          Configure assessment components and their percentage weights for each
          class and subject.
        </p>
        <p className="mt-2 text-sm font-medium">
          Current session: {currentSession?.name ?? "Not configured"} · Current
          term: {currentTerm?.name ?? "Not configured"}
        </p>
      </div>

      <AssessmentComponentForm
        classes={classes}
        subjects={subjects}
        components={serialisedComponents}
      />
    </div>
  )
}
