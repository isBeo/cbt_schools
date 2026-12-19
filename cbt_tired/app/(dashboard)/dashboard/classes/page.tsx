import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { CreateClass } from "./components/create_class"
import { ClassTable } from "./components/class_table"
import { ClassSubjectManager } from "./components/class_subject_manager"

export default async function ClassesPage() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return (
      <div className="rounded-lg border p-6">
        <h1 className="text-lg font-semibold">Access denied</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Only an authorised school administrator can manage classes.
        </p>
      </div>
    )
  }

  const schoolId = session.user.schoolId

  const [classes, subjects, assignments] = await Promise.all([
    prisma.class.findMany({
      where: { schoolId },
      orderBy: [{ level: "asc" }, { name: "asc" }],
      select: { id: true, name: true, level: true, createdAt: true },
    }),
    prisma.subject.findMany({
      where: { schoolId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
    prisma.classSubject.findMany({
      where: { schoolId },
      select: { classId: true, subjectId: true },
    }),
  ])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Class Management</h1>
        <p className="text-sm text-muted-foreground">
          Create and manage your school's Nursery, Primary and Secondary
          classes.
        </p>
      </div>

      <CreateClass />

      <ClassSubjectManager
        classes={classes.map(({ id, name, level }) => ({ id, name, level }))}
        subjects={subjects}
        assignments={assignments}
      />

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">School Classes</h2>
          <p className="text-sm text-muted-foreground">
            {classes.length} {classes.length === 1 ? "class" : "classes"}{" "}
            registered
          </p>
        </div>

        <ClassTable classes={classes} />
      </section>
    </div>
  )
}
