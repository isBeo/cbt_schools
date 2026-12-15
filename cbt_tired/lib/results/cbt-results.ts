
import { prisma } from "@/lib/prisma"
import type { Prisma } from "@/lib/generated/prisma/client"

export async function getCbtResults(
  where: Prisma.ResultWhereInput
) {
  const results = await prisma.result.findMany({
    where,
    select: {
      id: true,
      score: true,
      percentage: true,
      grade: true,
      generatedAt: true,
      attempt: {
        select: {
          id: true,
          status: true,
          submittedAt: true,
          student: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              admissionNo: true,
              schoolId: true,
              class: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
          exam: {
            select: {
              id: true,
              title: true,
              term: true,
              session: true,
              totalMarks: true,
              assessmentComponentId: true,
              assessmentComponent: {
                select: {
                  id: true,
                  name: true,
                  templateComponent: {
                    select: {
                      code: true,
                    },
                  },
                },
              },
              subject: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: {
      generatedAt: "desc",
    },
  })

  return results.map((result) => ({
    id: result.id,
    score: Number(result.score),
    percentage: Number(result.percentage),
    grade: result.grade,
    generatedAt: result.generatedAt,
    attempt: {
      id: result.attempt.id,
      status: result.attempt.status,
      submittedAt: result.attempt.submittedAt,
      student: result.attempt.student,
      exam: result.attempt.exam,
    },
  }))
}
