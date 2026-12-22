"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { uploadImage } from "@/lib/cloudinary"
import { revalidatePath } from "next/cache"

const MAX_FILE_SIZE = 2 * 1024 * 1024

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"]

export async function uploadSchoolLogo(formData: FormData) {
  try {
    const session = await auth()

    if (
      !session?.user ||
      session.user.role !== "SCHOOL_ADMIN" ||
      !session.user.schoolId
    ) {
      return {
        success: false,
        message: "You are not authorized to upload a school logo.",
      }
    }

    const schoolId = Number(session.user.schoolId)
    const file = formData.get("file")

    if (!(file instanceof File) || file.size === 0) {
      return {
        success: false,
        message: "Please select a logo image.",
      }
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return {
        success: false,
        message: "Only JPG, PNG and WebP images are allowed.",
      }
    }

    if (file.size > MAX_FILE_SIZE) {
      return {
        success: false,
        message: "The logo must not exceed 2 MB.",
      }
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true },
    })

    if (!school) {
      return {
        success: false,
        message: "School record not found.",
      }
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    const uploadedImage = await uploadImage({
      buffer,
      folder: "ace-schools/school-logos",
      publicId: `school-${schoolId}-logo`,
    })

    await prisma.school.update({
      where: { id: schoolId },
      data: {
        logoUrl: uploadedImage.secureUrl,
      },
    })

    revalidatePath("/dashboard")
    revalidatePath("/dashboard/school-profile")
    revalidatePath("/dashboard/results/term-reports/[termResultId]", "page")

    return {
      success: true,
      message: "School logo uploaded successfully.",
      url: uploadedImage.secureUrl,
    }
  } catch (error) {
    console.error("School logo upload error:", error)

    return {
      success: false,
      message: "Unable to upload school logo. Please try again.",
    }
  }
}

export async function updateSchoolReportAccentColor(color: string) {
  try {
    const session = await auth()

    if (
      !session?.user ||
      session.user.role !== "SCHOOL_ADMIN" ||
      !session.user.schoolId
    ) {
      return {
        success: false,
        message: "You are not authorized to update school branding.",
      }
    }

    if (typeof color !== "string" || !/^#[0-9A-Fa-f]{6}$/.test(color)) {
      return {
        success: false,
        message: "Choose a valid six-digit hexadecimal colour.",
      }
    }

    const schoolId = Number(session.user.schoolId)

    if (!Number.isSafeInteger(schoolId) || schoolId <= 0) {
      return {
        success: false,
        message: "Invalid school account.",
      }
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true },
    })

    if (!school) {
      return {
        success: false,
        message: "School record not found.",
      }
    }

    await prisma.school.update({
      where: { id: schoolId },
      data: { reportAccentColor: color.toUpperCase() },
    })

    revalidatePath("/dashboard/school-profile")
    revalidatePath("/dashboard/results/term-reports/[termResultId]", "page")

    return {
      success: true,
      message: "Report accent colour saved successfully.",
    }
  } catch (error) {
    console.error("School report accent colour update error:", error)

    return {
      success: false,
      message: "Unable to save the report accent colour. Please try again.",
    }
  }
}
