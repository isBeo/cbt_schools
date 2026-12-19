import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"

import CreateStudent from "./components/create_student"
import StudentsTable from "./components/students_table"

export default async function StudentsPage() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    redirect("/dashboard")
  }

  const schoolId = session.user.schoolId

  const [students, classes, archivedCount] = await Promise.all([
    prisma.student.findMany({
      where: {
        schoolId,
        isArchived: false,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        admissionNo: true,
        admissionYear: true,
        gender: true,
        photoUrl: true,
        createdAt: true,
        class: {
          select: {
            name: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    }),

    prisma.class.findMany({
      where: { schoolId },
      select: {
        id: true,
        name: true,
      },
      orderBy: {
        name: "asc",
      },
    }),

    prisma.student.count({
      where: {
        schoolId,
        isArchived: true,
      },
    }),
  ])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Student Management</h1>
          <p className="text-sm text-muted-foreground">
            Register students, manage their records and upload their
            photographs.
          </p>
        </div>

        <a
          href="/dashboard/students/archived"
          className="rounded-md border px-4 py-2 text-sm font-medium transition hover:bg-muted"
        >
          Archived Students ({archivedCount})
        </a>
      </div>

      <CreateStudent classes={classes} />

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Active Students</h2>
          <p className="text-sm text-muted-foreground">
            {students.length} active student{students.length === 1 ? "" : "s"}
          </p>
        </div>

        <StudentsTable students={students} />
      </section>
    </div>
  )
}
