
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import Link from "next/link"
import CreateExam from "./components/create_exam"
import ExamTable from "./components/exam_table"

export default async function ExamsPage() {
  const session = await auth()

  if (!session?.user) {
    redirect("/login")
  }

  const { id, role, schoolId } = session.user

  let classes: { id: number; name: string }[] = []
  let subjects: { id: number; name: string }[] = []

  let bankQuestions: {
    id: number
    questionText: string
    marks: number
    classId: number
    subjectId: number
    options: {
      id: number
      optionText: string
      optionOrder: number
      isCorrect: boolean
    }[]
  }[] = []

  let teacherAssignmentFilters: {
    classId: number
    subjectId: number
  }[] = []

  if (role === "SUPER_ADMIN") {
    const [allClasses, allSubjects] = await Promise.all([
      prisma.class.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.subject.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ])

    classes = allClasses
    subjects = allSubjects
  } else if (role === "SCHOOL_ADMIN") {
    if (!schoolId) {
      redirect("/login")
    }

    const [schoolClasses, schoolSubjects] = await Promise.all([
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
    ])

    classes = schoolClasses
    subjects = schoolSubjects
  } else if (role === "TEACHER") {
    const assignments = await prisma.teacherAssignment.findMany({
      where: {
        teacherId: Number(id),
      },
      include: {
        class: {
          select: { id: true, name: true },
        },
        subject: {
          select: { id: true, name: true },
        },
      },
    })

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

    teacherAssignmentFilters = assignments.map((item) => ({
      classId: item.class.id,
      subjectId: item.subject.id,
    }))
  } else {
    redirect("/dashboard")
  }

  const [questions, components] = await Promise.all([
    prisma.bankQuestion.findMany({
      where: {
        isActive: true,
        ...(schoolId ? { schoolId } : {}),
        ...(role === "TEACHER"
          ? {
              OR: teacherAssignmentFilters,
            }
          : {}),
      },
      select: {
        id: true,
        questionText: true,
        marks: true,
        classId: true,
        subjectId: true,
        options: {
          select: {
            id: true,
            optionText: true,
            optionOrder: true,
            isCorrect: true,
          },
          orderBy: { optionOrder: "asc" },
        },
      },
      orderBy: { id: "desc" },
    }),

    prisma.assessmentComponent.findMany({
      where: {
        isActive: true,
        session: { isCurrent: true },
        term: { isCurrent: true },
        ...(schoolId ? { schoolId } : {}),
        ...(role === "TEACHER"
          ? {
              OR: teacherAssignmentFilters,
            }
          : {}),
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
    }),
  ])

  bankQuestions = questions

  const assessmentComponents = components.map((item) => ({
    ...item,
    maxScore: Number(item.maxScore),
    weightPercentage: Number(item.weightPercentage),
  }))

  console.log("EXAM PAGE DATA:", {
    role,
    classes: classes.length,
    subjects: subjects.length,
    bankQuestions: bankQuestions.length,
    assessmentComponents: assessmentComponents.length,
    componentDetails: assessmentComponents.map((item) => ({
      id: item.id,
      name: item.name,
      classId: item.classId,
      subjectId: item.subjectId,
    })),
  })

  return (
    <div className="space-y-8 p-8">
      <div>
        <h1 className="text-3xl font-bold">Exams</h1>
        <p className="text-muted-foreground">
          Create exams, import questions and manage exam status.
        </p>
        {role === "SCHOOL_ADMIN" && (
          <Link
            href="/dashboard/exams/attempts"
            className="mt-3 inline-flex rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted"
          >
            Review abandoned / in-progress attempts
          </Link>
        )}
      </div>

      <CreateExam
        classes={classes}
        subjects={subjects}
        bankQuestions={bankQuestions}
        assessmentComponents={assessmentComponents}
      />

      <ExamTable />
    </div>
  )
}
