
"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { uploadImage } from "@/lib/cloudinary"
import { revalidatePath } from "next/cache"

const MAX_FILE_SIZE = 2 * 1024 * 1024

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
]

export async function uploadStudentPhoto(formData: FormData) {
  try {
    const session = await auth()

    if (
      !session?.user ||
      session.user.role !== "SCHOOL_ADMIN" ||
      !session.user.schoolId
    ) {
      return {
        success: false,
        message: "You are not authorized to upload student photographs.",
      }
    }

    const schoolId = Number(session.user.schoolId)
    const studentId = Number(formData.get("studentId"))
    const file = formData.get("file")

    if (!Number.isInteger(studentId) || studentId <= 0) {
      return {
        success: false,
        message: "Invalid student selected.",
      }
    }

    if (!(file instanceof File) || file.size === 0) {
      return {
        success: false,
        message: "Please select a photograph.",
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
        message: "The photograph must not exceed 2 MB.",
      }
    }

    // Confirm that this student belongs to the administrator's school.
    const student = await prisma.student.findFirst({
      where: {
        id: studentId,
        schoolId,
      },
      select: {
        id: true,
      },
    })

    if (!student) {
      return {
        success: false,
        message: "Student not found in your school.",
      }
    }

    const buffer = Buffer.from(await file.arrayBuffer())

    const uploadedImage = await uploadImage({
      buffer,
      folder: `ace-schools/student-photos/school-${schoolId}`,
      publicId: `student-${studentId}-passport`,
    })

    await prisma.student.update({
      where: {
        id: studentId,
      },
      data: {
        photoUrl: uploadedImage.secureUrl,
      },
    })

    revalidatePath("/dashboard/students")
    revalidatePath("/dashboard/results/term-reports/[termResultId]", "page")

    return {
      success: true,
      message: "Student photograph uploaded successfully.",
      url: uploadedImage.secureUrl,
    }
  } catch (error) {
    console.error("Student photograph upload error:", error)

    return {
      success: false,
      message: "Unable to upload student photograph. Please try again.",
    }
  }
}
