
import Link from "next/link"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import ArchivedStudentsTable from "../components/archived_students_table"

export default async function ArchivedStudentsPage() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    redirect("/dashboard")
  }

  const schoolId = Number(session.user.schoolId)

  const students = await prisma.student.findMany({
    where: {
      schoolId,
      isArchived: true,
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      admissionNo: true,
      gender: true,
      photoUrl: true,
      archivedAt: true,
      archiveReason: true,
      class: {
        select: {
          name: true,
        },
      },
    },
    orderBy: {
      archivedAt: "desc",
    },
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Archived Students</h1>
          <p className="text-sm text-muted-foreground">
            Manage archived student records. Restoring a student re-enables
            their access and returns them to the active student list.
          </p>
        </div>

        <Link
          href="/dashboard/students"
          className="rounded-md border px-4 py-2 text-sm font-medium transition hover:bg-muted"
        >
          Back to Students
        </Link>
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">Archived Records</h2>
          <p className="text-sm text-muted-foreground">
            {students.length} archived student
            {students.length === 1 ? "" : "s"}
          </p>
        </div>

        <ArchivedStudentsTable students={students} />
      </section>
    </div>
  )
}
