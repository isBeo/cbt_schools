
"use server"

import { auth } from "@/auth"
import { Prisma } from "@/lib/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"

export async function assignExamAssessmentComponent(
  examId: number,
  componentId: number
) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return {
      success: false,
      message: "Only a School Administrator can assign assessment components.",
    }
  }

  if (
    !Number.isInteger(examId) ||
    examId <= 0 ||
    !Number.isInteger(componentId) ||
    componentId <= 0
  ) {
    return {
      success: false,
      message: "Invalid examination or assessment component.",
    }
  }

  const schoolId = session.user.schoolId
  const userId = Number(session.user.id)

  try {
    await prisma.$transaction(
      async (tx) => {
        const exam = await tx.exam.findFirst({
          where: {
            id: examId,
            class: { schoolId },
          },
          include: {
            class: { select: { schoolId: true, name: true } },
            subject: { select: { name: true } },
          },
        })

        if (!exam) {
          throw new Error("Examination not found in your school.")
        }

        if (exam.assessmentComponentId === componentId) {
          return
        }

        if (exam.assessmentComponentId !== null) {
          throw new Error(
            "This examination is already assigned to another assessment component."
          )
        }

        const component = await tx.assessmentComponent.findFirst({
          where: {
            id: componentId,
            schoolId,
            classId: exam.classId,
            subjectId: exam.subjectId,
            isActive: true,
            session: { name: exam.session },
            term: { name: exam.term },
          },
        })

        if (!component) {
          throw new Error(
            "The selected component does not match this examination's school, class, subject, session and term."
          )
        }

        const [cbtUsage, manualUsage] = await Promise.all([
          tx.exam.aggregate({
            where: {
              assessmentComponentId: component.id,
              id: { not: exam.id },
            },
            _sum: { totalMarks: true },
          }),
          tx.manualExam.aggregate({
            where: {
              assessmentComponentId: component.id,
            },
            _sum: { totalMarks: true },
          }),
        ])

        const usedMarks =
          Number(cbtUsage._sum.totalMarks ?? 0) +
          Number(manualUsage._sum.totalMarks ?? 0)

        const remainingMarks = Number(component.maxScore) - usedMarks

        if (exam.totalMarks > remainingMarks) {
          throw new Error(
            `Only ${Math.max(0, remainingMarks)} marks remain in ${component.name}. This examination is worth ${exam.totalMarks} marks.`
          )
        }

        await tx.exam.update({
          where: { id: exam.id },
          data: {
            assessmentComponentId: component.id,
          },
        })

        await tx.auditLog.create({
          data: {
            userId: Number.isInteger(userId) ? userId : null,
            schoolId,
            actorName: session.user.name ?? "School Administrator",
            actorRole: "SCHOOL_ADMIN",
            action: "UPDATE",
            entity: "EXAM_ASSESSMENT_COMPONENT",
            entityId: String(exam.id),
            description: `Assigned ${exam.title} to assessment component ${component.name}.`,
            metadata: {
              examId: exam.id,
              examTitle: exam.title,
              componentId: component.id,
              componentName: component.name,
              totalMarks: exam.totalMarks,
              className: exam.class.name,
              subjectName: exam.subject.name,
              session: exam.session,
              term: exam.term,
            },
          },
        })
      },
      {
        maxWait: 15000,
        timeout: 60000,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    )

    revalidatePath("/dashboard/exams")
    revalidatePath("/dashboard/results")

    return {
      success: true,
      message: "Assessment component assigned successfully.",
    }
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to assign the assessment component.",
    }
  }
}
