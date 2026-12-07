
import DeleteExam from "./delete_exam"
import ExamStatusAction from "./exam_status_action"
import AssignAssessmentComponent from "./assign_assessment_component"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

import Link from "next/link"

export default async function ExamTable() {
  const session = await auth()

  if (!session?.user) {
    redirect("/login")
  }

  const { id, role, schoolId } = session.user

  let where = {}

  if (role === "SUPER_ADMIN") {
    // Super Admin can see every school's exams.
  } else if (role === "SCHOOL_ADMIN") {
    if (!schoolId) {
      redirect("/dashboard")
    }

    where = {
      class: {
        is: {
          schoolId,
        },
      },
    }
  } else if (role === "TEACHER") {
    const teacherId = Number(id)

    if (!Number.isInteger(teacherId) || !schoolId) {
      redirect("/dashboard")
    }

    const assignments = await prisma.teacherAssignment.findMany({
      where: {
        teacherId,
        class: {
          schoolId,
        },
      },
      select: {
        classId: true,
        subjectId: true,
      },
    })

    where = {
      OR: assignments.map((assignment) => ({
        classId: assignment.classId,
        subjectId: assignment.subjectId,
      })),
    }
  } else {
    redirect("/dashboard")
  }

  const exams = await prisma.exam.findMany({
    where,
    include: {
      subject: true,
      class: true,
      assessmentComponent: {
        select: {
          id: true,
          name: true,
        },
      },
      _count: {
        select: {
          questions: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  })

  // Load components from all academic periods for this school.
  // Legacy exams must not be limited to the current term.
  const assessmentComponents =
    role === "SCHOOL_ADMIN" && schoolId && exams.length > 0
      ? await prisma.assessmentComponent.findMany({
          where: {
            schoolId,
            isActive: true,
            classId: {
              in: [...new Set(exams.map((exam) => exam.classId))],
            },
            subjectId: {
              in: [...new Set(exams.map((exam) => exam.subjectId))],
            },
          },
          include: {
            session: {
              select: { name: true },
            },
            term: {
              select: { name: true },
            },
          },
          orderBy: [
            { sessionId: "desc" },
            { termId: "asc" },
            { sortOrder: "asc" },
          ],
        })
      : []

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Title</TableHead>
          <TableHead>Subject</TableHead>
          <TableHead>Class</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Assessment Component</TableHead>
          <TableHead className="w-[320px]">Actions</TableHead>
        </TableRow>
      </TableHeader>

      <TableBody>
        {exams.length === 0 ? (
          <TableRow>
            <TableCell
              colSpan={6}
              className="py-8 text-center text-muted-foreground"
            >
              No exams found.
            </TableCell>
          </TableRow>
        ) : (
          exams.map((exam) => {
            const matchingComponents = assessmentComponents
              .filter(
                (component) =>
                  component.classId === exam.classId &&
                  component.subjectId === exam.subjectId &&
                  component.session.name === exam.session &&
                  component.term.name === exam.term
              )
              .map((component) => ({
                id: component.id,
                name: component.name,
                maxScore: Number(component.maxScore),
                sessionName: component.session.name,
                termName: component.term.name,
              }))

            return (
              <TableRow key={exam.id}>
                <TableCell className="font-medium">
                  {exam.title}
                </TableCell>

                <TableCell>{exam.subject.name}</TableCell>

                <TableCell>{exam.class.name}</TableCell>

                <TableCell>
                  <Badge variant="secondary">{exam.status}</Badge>
                </TableCell>

                <TableCell>
                  {role === "SCHOOL_ADMIN" ? (
                    <AssignAssessmentComponent
                      examId={exam.id}
                      currentComponentId={
                        exam.assessmentComponentId
                      }
                      currentComponentName={
                        exam.assessmentComponent?.name ?? null
                      }
                      components={matchingComponents}
                    />
                  ) : (
                    exam.assessmentComponent?.name ?? (
                      <span className="text-xs text-muted-foreground">
                        Not assigned
                      </span>
                    )
                  )}
                </TableCell>

                <TableCell>
                  <div className="flex flex-wrap items-center gap-2">
                    {/* DRAFT EXAM */}
                    {exam.status === "DRAFT" && (
                      <>
                        <Link
                          href={`/dashboard/exams/${exam.id}/questions`}
                        >
                          <Button size="sm" variant="secondary">
                            Manage Questions
                          </Button>
                        </Link>

                        <ExamStatusAction
                          examId={exam.id}
                          action="publish"
                        />

                        {(role === "SUPER_ADMIN" ||
                          role === "SCHOOL_ADMIN") && (
                          <DeleteExam
                            examId={exam.id}
                            examTitle={exam.title}
                          />
                        )}
                      </>
                    )}

                    {/* PUBLISHED EXAM */}
                    {exam.status === "PUBLISHED" && (
                      <>
                        <Badge variant="default">
                          {exam._count.questions} Questions Ready
                        </Badge>

                        {exam._count.questions > 0 ? (
                          <ExamStatusAction
                            examId={exam.id}
                            action="activate"
                          />
                        ) : (
                          <Button size="sm" disabled>
                            No Questions Available
                          </Button>
                        )}

                        <ExamStatusAction
                          examId={exam.id}
                          action="draft"
                        />
                      </>
                    )}

                    {/* ACTIVE EXAM */}
                    {exam.status === "ACTIVE" && (
                      <ExamStatusAction
                        examId={exam.id}
                        action="close"
                      />
                    )}

                    {/* CLOSED EXAM */}
                    {exam.status === "CLOSED" && (
                      <ExamStatusAction
                        examId={exam.id}
                        action="activate"
                      />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            )
          })
        )}
      </TableBody>
    </Table>
  )
}
