import { getCbtResults } from "@/lib/results/cbt-results"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import type { Prisma } from "@/lib/generated/prisma/client"
import { NextResponse } from "next/server"

export const dynamic = "force-dynamic"
export const revalidate = 0

function parseId(value: string | null) {
  if (!value) return undefined

  const id = Number(value)

  return Number.isSafeInteger(id) && id > 0 ? id : undefined
}

export async function GET(request: Request) {
  try {
    const session = await auth()

    if (!session?.user?.role) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      )
    }

    const { role, schoolId, id } = session.user
    const params = new URL(request.url).searchParams

    const requestedClassId = parseId(params.get("classId"))
    const requestedSubjectId = parseId(params.get("subjectId"))
    const requestedExamId = parseId(params.get("examId"))

    let classes: { id: number; name: string }[] = []
    let subjects: { id: number; name: string }[] = []

    let resultWhere: Prisma.ResultWhereInput = {}
    const examScopeConditions: Prisma.ExamWhereInput[] = []

    let assignments: {
      classId: number
      subjectId: number
      class: { id: number; name: string }
      subject: { id: number; name: string }
    }[] = []

    let hasTeacherAssignments = true

    if (role === "SUPER_ADMIN") {
      classes = await prisma.class.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      })
    } else if (role === "SCHOOL_ADMIN") {
      if (!schoolId) {
        return NextResponse.json(
          { error: "School account is not properly configured." },
          { status: 403 }
        )
      }

      classes = await prisma.class.findMany({
        where: { schoolId },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      })

      resultWhere = {
        attempt: {
          student: { schoolId },
        },
      }

      examScopeConditions.push({
        class: { schoolId },
      })
    } else if (role === "TEACHER") {
      if (!schoolId) {
        return NextResponse.json(
          { error: "Teacher account is not properly configured." },
          { status: 403 }
        )
      }

      const teacherId = Number(id)

      if (!Number.isSafeInteger(teacherId) || teacherId <= 0) {
        return NextResponse.json(
          { error: "Invalid teacher account." },
          { status: 403 }
        )
      }

      assignments = await prisma.teacherAssignment.findMany({
        where: {
          teacherId,
          class: { schoolId },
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

      classes = Array.from(
        new Map(assignments.map((item) => [item.classId, item.class])).values()
      ).sort((a, b) => a.name.localeCompare(b.name))

      subjects = Array.from(
        new Map(
          assignments.map((item) => [item.subjectId, item.subject])
        ).values()
      ).sort((a, b) => a.name.localeCompare(b.name))

      hasTeacherAssignments = assignments.length > 0

      resultWhere = {
        attempt: {
          student: { schoolId },
          exam: {
            OR: assignments.map((item) => ({
              classId: item.classId,
              subjectId: item.subjectId,
            })),
          },
        },
      }

      if (hasTeacherAssignments) {
        examScopeConditions.push({
          OR: assignments.map((item) => ({
            classId: item.classId,
            subjectId: item.subjectId,
          })),
        })
      }
    } else {
      return NextResponse.json(
        { error: "You are not authorised to view examination results." },
        { status: 403 }
      )
    }

    const validClassId =
      requestedClassId && classes.some((item) => item.id === requestedClassId)
        ? requestedClassId
        : undefined

    if (role !== "TEACHER") {
      const subjectConditions = [...examScopeConditions]

      if (validClassId) {
        subjectConditions.push({ classId: validClassId })
      }

      const availableSubjects = await prisma.exam.findMany({
        where: subjectConditions.length > 0 ? { AND: subjectConditions } : {},
        select: {
          subject: {
            select: { id: true, name: true },
          },
        },
        distinct: ["subjectId"],
      })

      subjects = availableSubjects
        .map((item) => item.subject)
        .sort((a, b) => a.name.localeCompare(b.name))
    } else if (validClassId) {
      subjects = Array.from(
        new Map(
          assignments
            .filter((item) => item.classId === validClassId)
            .map((item) => [item.subjectId, item.subject])
        ).values()
      ).sort((a, b) => a.name.localeCompare(b.name))
    }

    const validSubjectId =
      requestedSubjectId &&
      subjects.some((item) => item.id === requestedSubjectId)
        ? requestedSubjectId
        : undefined

    const examConditions = [...examScopeConditions]

    if (validClassId) {
      examConditions.push({ classId: validClassId })
    }

    if (validSubjectId) {
      examConditions.push({ subjectId: validSubjectId })
    }

    const availableExams = hasTeacherAssignments
      ? await prisma.exam.findMany({
          where: examConditions.length > 0 ? { AND: examConditions } : {},
          select: {
            id: true,
            title: true,
            subject: {
              select: { id: true, name: true },
            },
          },
          orderBy: { title: "asc" },
        })
      : []

    const validExamId =
      requestedExamId &&
      availableExams.some((item) => item.id === requestedExamId)
        ? requestedExamId
        : undefined

    const additionalFilters: Prisma.ResultWhereInput[] = []

    if (validClassId) {
      additionalFilters.push({
        attempt: {
          exam: { classId: validClassId },
        },
      })
    }

    if (validSubjectId) {
      additionalFilters.push({
        attempt: {
          exam: { subjectId: validSubjectId },
        },
      })
    }

    if (validExamId) {
      additionalFilters.push({
        attempt: {
          exam: { id: validExamId },
        },
      })
    }

    const finalWhere: Prisma.ResultWhereInput =
      additionalFilters.length > 0
        ? { AND: [resultWhere, ...additionalFilters] }
        : resultWhere

    const results = hasTeacherAssignments ? await getCbtResults(finalWhere) : []
    const schoolIds = [
      ...new Set(results.map((result) => result.attempt.student.schoolId)),
    ]

    const gradingScales = schoolIds.length
      ? await prisma.gradingScale.findMany({
          where: {
            schoolId: { in: schoolIds },
          },
          orderBy: [
            { schoolId: "asc" },
            { minPercentage: "desc" },
            { sortOrder: "asc" },
          ],
          select: {
            schoolId: true,
            grade: true,
            minPercentage: true,
            maxPercentage: true,
            remark: true,
          },
        })
      : []

    const gradeThemeIndexes = new Map<number, Map<string, number>>()

    for (const scale of gradingScales) {
      if (!gradeThemeIndexes.has(scale.schoolId)) {
        gradeThemeIndexes.set(scale.schoolId, new Map())
      }

      const schoolGrades = gradeThemeIndexes.get(scale.schoolId)!

      if (!schoolGrades.has(scale.grade)) {
        schoolGrades.set(scale.grade, schoolGrades.size)
      }
    }
    return NextResponse.json(
      {
        classes,
        subjects,
        exams: availableExams,
        results: results.map((result) => ({
          id: result.id,
          gradeColorIndex:
            gradeThemeIndexes
              .get(result.attempt.student.schoolId)
              ?.get(result.grade) ?? null,

          gradeRemark:
            gradingScales.find(
              (scale) =>
                scale.schoolId === result.attempt.student.schoolId &&
                scale.grade === result.grade
            )?.remark ?? null,
          score: result.score,
          percentage: result.percentage,
          grade: result.grade,
          generatedAt: result.generatedAt.toISOString(),
          attempt: {
            student: {
              firstName: result.attempt.student.firstName,
              lastName: result.attempt.student.lastName,
              admissionNo: result.attempt.student.admissionNo,
              class: {
                name: result.attempt.student.class.name,
              },
            },
            exam: {
              title: result.attempt.exam.title,
              totalMarks: result.attempt.exam.totalMarks,
              subject: {
                name: result.attempt.exam.subject.name,
              },
            },
          },
        })),
      },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
        },
      }
    )
  } catch (error) {
    console.error("CBT results API error:", error)

    return NextResponse.json(
      { error: "Unable to load examination results." },
      { status: 500 }
    )
  }
}
