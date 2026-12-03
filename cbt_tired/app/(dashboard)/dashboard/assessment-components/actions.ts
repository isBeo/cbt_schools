"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"

const route = "/dashboard/assessment-components"

async function getSchoolAdmin() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return null
  }

  return {
    schoolId: session.user.schoolId,
  }
}

export async function createAssessmentComponent(formData: FormData) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return { success: false, message: "You are not authorised." }
  }

  const name = String(formData.get("name") || "").trim()
  const classId = Number(formData.get("classId"))
  const subjectId = Number(formData.get("subjectId"))
  const maxScore = Number(formData.get("maxScore"))
  const weightPercentage = Number(formData.get("weightPercentage"))

  if (
    !name ||
    !Number.isInteger(classId) ||
    !Number.isInteger(subjectId) ||
    !Number.isFinite(maxScore) ||
    !Number.isFinite(weightPercentage) ||
    maxScore <= 0 ||
    weightPercentage <= 0 ||
    weightPercentage > 100
  ) {
    return { success: false, message: "Enter valid component details." }
  }

  try {
    const [currentSession, currentTerm, schoolClass, subject] =
      await Promise.all([
        prisma.academicSession.findFirst({
          where: { schoolId: admin.schoolId, isCurrent: true },
        }),
        prisma.academicTerm.findFirst({
          where: {
            schoolId: admin.schoolId,
            isCurrent: true,
            session: { isCurrent: true },
          },
        }),
        prisma.class.findFirst({
          where: { id: classId, schoolId: admin.schoolId },
        }),
        prisma.subject.findFirst({
          where: { id: subjectId, schoolId: admin.schoolId },
        }),
      ])

    if (!currentSession || !currentTerm) {
      return {
        success: false,
        message: "Set the current academic session and term first.",
      }
    }

    if (!schoolClass || !subject) {
      return {
        success: false,
        message: "Invalid class or subject selected.",
      }
    }

    if (currentTerm.sessionId !== currentSession.id) {
      return {
        success: false,
        message: "The current term does not belong to the current session.",
      }
    }

    const existing = await prisma.assessmentComponent.findMany({
      where: {
        schoolId: admin.schoolId,
        classId,
        subjectId,
        sessionId: currentSession.id,
        termId: currentTerm.id,
        isActive: true,
      },
    })

    const existingWeight = existing.reduce(
      (total, item) => total + Number(item.weightPercentage),
      0
    )

    if (existingWeight + weightPercentage > 100) {
      return {
        success: false,
        message: `The total weight cannot exceed 100%. Current total: ${existingWeight}%.`,
      }
    }

    const duplicate = existing.some(
      (item) => item.name.toLowerCase() === name.toLowerCase()
    )

    if (duplicate) {
      return {
        success: false,
        message: "This component already exists for this subject.",
      }
    }

    await prisma.assessmentComponent.create({
      data: {
        name,
        maxScore,
        weightPercentage,
        sortOrder: existing.length + 1,
        schoolId: admin.schoolId,
        classId,
        subjectId,
        sessionId: currentSession.id,
        termId: currentTerm.id,
      },
    })

    revalidatePath(route)

    return {
      success: true,
      message: "Assessment component created successfully.",
    }
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to create assessment component.",
    }
  }
}
