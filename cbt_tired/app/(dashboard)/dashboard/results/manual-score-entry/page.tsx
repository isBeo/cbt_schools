import Link from "next/link"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import CreateManualExam from "./components/create_manual_exam"

export default async function ManualScoreEntryPage() {
  const session = await auth()

  if (!session?.user) {
    redirect("/login")
  }

  const { id, role, schoolId } = session.user

  if (role !== "SCHOOL_ADMIN" && role !== "TEACHER") {
    redirect("/dashboard")
  }

  const userId = Number(id)
  const currentSchoolId = Number(schoolId)

  if (
    !Number.isInteger(userId) ||
    userId <= 0 ||
    !Number.isInteger(currentSchoolId) ||
    currentSchoolId <= 0
  ) {
    redirect("/login")
  }

  let classes: { id: number; name: string }[] = []
  let subjects: { id: number; name: string }[] = []

  if (role === "SCHOOL_ADMIN") {
    const [schoolClasses, schoolSubjects] = await Promise.all([
      prisma.class.findMany({
        where: { schoolId: currentSchoolId },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.subject.findMany({
        where: { schoolId: currentSchoolId },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ])

    classes = schoolClasses
    subjects = schoolSubjects
  }

  const assignments =
    role === "TEACHER"
      ? await prisma.teacherAssignment.findMany({
          where: {
            teacherId: userId,
            class: { schoolId: currentSchoolId },
            subject: { schoolId: currentSchoolId },
          },
          select: {
            classId: true,
            subjectId: true,
            class: {
              select: { id: true, name: true },
            },
            subject: {
              select: { id: true, name: true },
            },
          },
        })
      : []

  if (role === "TEACHER") {
    classes = [
      ...new Map(
        assignments.map((item) => [item.class.id, item.class])
      ).values(),
    ]

    subjects = [
      ...new Map(
        assignments.map((item) => [item.subject.id, item.subject])
      ).values(),
    ]
  }

  const assessmentComponents = await prisma.assessmentComponent.findMany({
    where: {
      schoolId: currentSchoolId,
      isActive: true,
      session: { isCurrent: true },
      term: { isCurrent: true },
    },
    select: {
      id: true,
      name: true,
      classId: true,
      subjectId: true,
      maxScore: true,
      weightPercentage: true,
    },
    orderBy: { sortOrder: "asc" },
  })

  console.log(
    "MANUAL EXAM ASSESSMENT COMPONENTS:",
    assessmentComponents.map((component) => ({
      id: component.id,
      name: component.name,
      classId: component.classId,
      subjectId: component.subjectId,
      maxScore: Number(component.maxScore),
      weightPercentage: Number(component.weightPercentage),
    }))
  )

  const manualExams = await prisma.manualExam.findMany({
    where: {
      schoolId: currentSchoolId,
      ...(role === "TEACHER"
        ? {
            OR: assignments.map((item) => ({
              classId: item.classId,
              subjectId: item.subjectId,
            })),
          }
        : {}),
    },
    include: {
      class: {
        select: { name: true },
      },
      subject: {
        select: { name: true },
      },
      session: {
        select: { name: true },
      },
      term: {
        select: { name: true },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  })

  return (
    <div className="space-y-8 p-8">
      <div>
        <h1 className="text-3xl font-bold">Manual Score Entry</h1>
        <p className="text-muted-foreground">
          Create paper-based examinations and record students' scores.
        </p>
      </div>

      <CreateManualExam
        classes={classes}
        subjects={subjects}
        assignments={assignments.map((item) => ({
          classId: item.classId,
          subjectId: item.subjectId,
        }))}
        assessmentComponents={assessmentComponents.map((item) => ({
          ...item,
          maxScore: Number(item.maxScore),
          weightPercentage: Number(item.weightPercentage),
        }))}
        role={role}
      />

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">Created Examinations</h2>
          <p className="text-sm text-muted-foreground">
            Your school's paper-based examinations.
          </p>
        </div>

        {manualExams.length === 0 ? (
          <div className="rounded-lg border p-6 text-center">
            <p className="font-medium">No manual examinations yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Create a paper-based examination using the form above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="px-4 py-3 text-left">Examination</th>
                  <th className="px-4 py-3 text-left">Class</th>
                  <th className="px-4 py-3 text-left">Subject</th>
                  <th className="px-4 py-3 text-left">Total Marks</th>
                  <th className="px-4 py-3 text-left">Session</th>
                  <th className="px-4 py-3 text-left">Term</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-left">Action</th>
                </tr>
              </thead>

              <tbody>
                {manualExams.map((exam) => (
                  <tr key={exam.id} className="border-t">
                    <td className="px-4 py-3 font-medium">{exam.title}</td>
                    <td className="px-4 py-3">{exam.class.name}</td>
                    <td className="px-4 py-3">{exam.subject.name}</td>
                    <td className="px-4 py-3">{exam.totalMarks}</td>
                    <td className="px-4 py-3">{exam.session.name}</td>
                    <td className="px-4 py-3">{exam.term.name}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-muted px-2 py-1 text-xs">
                        {exam.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/results/manual-score-entry/${exam.id}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {exam.status === "FINALIZED"
                          ? "View Scores"
                          : "Enter Scores"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
