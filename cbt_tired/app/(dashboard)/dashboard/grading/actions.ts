
"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"

export type GradingScaleInput = {
  grade: string
  minPercentage: number
  maxPercentage: number
  remark: string
}

export async function saveGradingScale(rows: GradingScaleInput[]) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return { success: false, message: "You are not authorised." }
  }

  const schoolId = session.user.schoolId

  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 12) {
    return {
      success: false,
      message: "The grading scale must contain between 2 and 12 grades.",
    }
  }

  const normalised = rows.map((row) => ({
    grade: String(row.grade ?? "").trim().toUpperCase(),
    minPercentage: Number(row.minPercentage),
    maxPercentage: Number(row.maxPercentage),
    remark: String(row.remark ?? "").trim(),
  }))

  for (const row of normalised) {
    if (
      !row.grade ||
      row.grade.length > 5 ||
      !row.remark ||
      row.remark.length > 100 ||
      !Number.isFinite(row.minPercentage) ||
      !Number.isFinite(row.maxPercentage) ||
      row.minPercentage < 0 ||
      row.maxPercentage > 100 ||
      row.minPercentage > row.maxPercentage ||
      Math.abs(
        row.minPercentage * 100 -
          Math.round(row.minPercentage * 100)
      ) > 0.00001 ||
      Math.abs(
        row.maxPercentage * 100 -
          Math.round(row.maxPercentage * 100)
      ) > 0.00001
    ) {
      return {
        success: false,
        message: "Check the grade names, remarks and percentage boundaries.",
      }
    }
  }

  const gradeNames = normalised.map((row) => row.grade.toLowerCase())

  if (new Set(gradeNames).size !== gradeNames.length) {
    return {
      success: false,
      message: "Each grade name must be unique.",
    }
  }

  const sortedRows = [...normalised].sort(
    (a, b) => a.minPercentage - b.minPercentage
  )

  if (sortedRows[0].minPercentage !== 0) {
    return {
      success: false,
      message: "The first grade must start at 0%.",
    }
  }

  for (let index = 1; index < sortedRows.length; index++) {
    const previousMax = Math.round(
      sortedRows[index - 1].maxPercentage * 100
    )

    const currentMin = Math.round(
      sortedRows[index].minPercentage * 100
    )

    if (currentMin !== previousMax + 1) {
      return {
        success: false,
        message:
          "Percentage ranges must be continuous, without gaps or overlaps. For example, 0–39.99 followed by 40–49.99.",
      }
    }
  }

  if (sortedRows[sortedRows.length - 1].maxPercentage !== 100) {
    return {
      success: false,
      message: "The final grade must end at 100%.",
    }
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.gradingScale.deleteMany({
          where: { schoolId },
        })

        await tx.gradingScale.createMany({
          data: sortedRows.map((row, index) => ({
            schoolId,
            grade: row.grade,
            minPercentage: row.minPercentage,
            maxPercentage: row.maxPercentage,
            remark: row.remark,
            sortOrder: index + 1,
          })),
        })
      },
      {
        maxWait: 10000,
        timeout: 20000,
      }
    )

    revalidatePath("/dashboard/grading")
    revalidatePath("/dashboard/results")

    return {
      success: true,
      message: "Grading scale saved successfully.",
    }
  } catch (error) {
    console.error("Save grading scale error:", error)

    return {
      success: false,
      message: "Unable to save the grading scale. Please try again.",
    }
  }
}
