
"use server"

import { randomBytes } from "crypto"
import bcrypt from "bcryptjs"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"

type RegisterInput = {
  firstName: string
  lastName: string
  classId: number
  gender: string
  admissionNo?: string
}

const validGenders = ["Male", "Female"]

const transactionOptions = {
  maxWait: 15000,
  timeout: 30000,
}

function revalidateStudentPages() {
  revalidatePath("/dashboard/students")
  revalidatePath("/dashboard/students/archived")
  revalidatePath("/dashboard/results")
  revalidatePath("/dashboard")
}

async function getSchoolAdmin() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return null
  }

  const schoolId = Number(session.user.schoolId)
  const adminId = Number(session.user.id)

  if (
    !Number.isSafeInteger(schoolId) ||
    schoolId < 1 ||
    !Number.isSafeInteger(adminId) ||
    adminId < 1
  ) {
    return null
  }

  return {
    schoolId,
    adminId,
    adminName: session.user.name ?? "School Administrator",
  }
}

export async function registerStudent(data: RegisterInput) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return {
      success: false as const,
      message: "You are not authorized to register students.",
    }
  }

  const firstName = data.firstName.trim()
  const lastName = data.lastName.trim()
  const gender = data.gender
  const suppliedAdmissionNo = data.admissionNo?.trim() || null

  if (
    !firstName ||
    !lastName ||
    !Number.isSafeInteger(data.classId) ||
    data.classId < 1
  ) {
    return {
      success: false as const,
      message: "Please provide valid student details.",
    }
  }

  if (!validGenders.includes(gender)) {
    return {
      success: false as const,
      message: "Please select the student's gender.",
    }
  }

  const schoolId = admin.schoolId

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, code: true },
  })

  if (!school?.code?.trim()) {
    return {
      success: false as const,
      message:
        "Your school code has not been configured. Contact the system administrator.",
    }
  }

  const classRecord = await prisma.class.findFirst({
    where: {
      id: data.classId,
      schoolId,
    },
    select: { id: true, name: true },
  })

  if (!classRecord) {
    return {
      success: false as const,
      message: "The selected class does not belong to your school.",
    }
  }

  const admissionYear = new Date().getFullYear()
  const schoolCode = school.code.trim().toUpperCase()
  const temporaryPassword = randomBytes(9).toString("base64url")
  const passwordHash = await bcrypt.hash(temporaryPassword, 12)
  const fullName = `${firstName} ${lastName}`

  try {
    const student = await prisma.$transaction(
      async (tx) => {
        let admissionNo = suppliedAdmissionNo

        if (!admissionNo) {
          const sequence = await tx.$queryRaw<
            { lastSerial: number }[]
          >`
            INSERT INTO "AdmissionSequence"
              ("schoolId", "admissionYear", "lastSerial")
            VALUES
              (${schoolId}, ${admissionYear}, 1)
            ON CONFLICT ("schoolId", "admissionYear")
            DO UPDATE SET
              "lastSerial" = "AdmissionSequence"."lastSerial" + 1
            RETURNING "lastSerial"
          `

          const serial = sequence[0]?.lastSerial

          if (!serial) {
            throw new Error("Unable to generate an admission number.")
          }

          admissionNo = `${schoolCode}-${admissionYear}-${String(serial).padStart(4, "0")}`
        }

        const user = await tx.user.create({
          data: {
            name: fullName,
            email: null,
            passwordHash,
            role: "STUDENT",
            schoolId,
          },
        })

        const newStudent = await tx.student.create({
          data: {
            firstName,
            lastName,
            gender,
            admissionNo,
            admissionYear,
            schoolId,
            classId: classRecord.id,
            userId: user.id,
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            admissionNo: true,
          },
        })

        await tx.auditLog.create({
          data: {
            userId: admin.adminId,
            schoolId,
            actorName: admin.adminName,
            actorRole: "SCHOOL_ADMIN",
            action: "CREATE",
            entity: "STUDENT",
            entityId: String(newStudent.id),
            description: `Registered ${fullName} with admission number ${admissionNo} in ${classRecord.name}.`,
            metadata: {
              admissionNo,
              admissionYear,
              classId: classRecord.id,
              className: classRecord.name,
              gender,
            },
          },
        })

        return newStudent
      },
      transactionOptions
    )

    revalidateStudentPages()

    return {
      success: true as const,
      studentName: `${student.firstName} ${student.lastName}`,
      admissionNo: student.admissionNo!,
      schoolCode,
      temporaryPassword,
    }
  } catch (error) {
    console.error("Student registration failed:", error)

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return {
        success: false as const,
        message:
          "This admission number already exists in your school. Please use another one.",
      }
    }

    return {
      success: false as const,
      message: "Student registration failed. Please try again.",
    }
  }
}

export async function updateStudentGender(
  studentId: number,
  gender: string
) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return {
      success: false,
      message: "You are not authorized to update student records.",
    }
  }

  if (
    !Number.isSafeInteger(studentId) ||
    studentId < 1 ||
    !validGenders.includes(gender)
  ) {
    return {
      success: false,
      message: "Please provide valid student details.",
    }
  }

  try {
    const student = await prisma.student.findFirst({
      where: {
        id: studentId,
        schoolId: admin.schoolId,
        isArchived: false,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        gender: true,
      },
    })

    if (!student) {
      return {
        success: false,
        message: "Active student not found in your school.",
      }
    }

    await prisma.$transaction(
      async (tx) => {
        await tx.student.update({
          where: { id: student.id },
          data: { gender },
        })

        await tx.auditLog.create({
          data: {
            userId: admin.adminId,
            schoolId: admin.schoolId,
            actorName: admin.adminName,
            actorRole: "SCHOOL_ADMIN",
            action: "UPDATE",
            entity: "STUDENT",
            entityId: String(student.id),
            description: `Updated gender for ${student.firstName} ${student.lastName}.`,
            metadata: {
              previousGender: student.gender,
              newGender: gender,
            },
          },
        })
      },
      transactionOptions
    )

    revalidateStudentPages()

    return {
      success: true,
      message: "Student gender updated successfully.",
    }
  } catch (error) {
    console.error("Update student gender error:", error)

    return {
      success: false,
      message: "Unable to update student gender. Please try again.",
    }
  }
}

export async function archiveStudent(
  studentId: number,
  reason?: string
) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return {
      success: false,
      message: "You are not authorized to archive students.",
    }
  }

  if (!Number.isSafeInteger(studentId) || studentId < 1) {
    return {
      success: false,
      message: "Invalid student selected.",
    }
  }

  const archiveReason =
    reason?.trim().slice(0, 500) ||
    "Archived by school administrator."

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const student = await tx.student.findFirst({
          where: {
            id: studentId,
            schoolId: admin.schoolId,
            isArchived: false,
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            admissionNo: true,
            userId: true,
          },
        })

        if (!student) {
          throw new Error("Active student not found in your school.")
        }

        if (student.userId) {
          const user = await tx.user.findUnique({
            where: { id: student.userId },
            select: {
              id: true,
              role: true,
              schoolId: true,
            },
          })

          if (
            !user ||
            user.role !== "STUDENT" ||
            user.schoolId !== admin.schoolId
          ) {
            throw new Error(
              "The student's login account could not be verified. No changes were made."
            )
          }
        }

        await tx.student.update({
          where: { id: student.id },
          data: {
            isArchived: true,
            archivedAt: new Date(),
            archiveReason,
            archivedById: admin.adminId,
          },
        })

        await tx.auditLog.create({
          data: {
            userId: admin.adminId,
            schoolId: admin.schoolId,
            actorName: admin.adminName,
            actorRole: "SCHOOL_ADMIN",
            action: "ARCHIVE",
            entity: "STUDENT",
            entityId: String(student.id),
            description: `Archived ${student.firstName} ${student.lastName} (${student.admissionNo ?? "No admission number"}).`,
            metadata: {
              studentId: student.id,
              admissionNo: student.admissionNo,
              reason: archiveReason,
            },
          },
        })

        return {
          studentName: `${student.firstName} ${student.lastName}`,
        }
      },
      transactionOptions
    )

    revalidateStudentPages()

    return {
      success: true,
      message: `${result.studentName} was archived successfully.`,
    }
  } catch (error) {
    console.error("Archive student error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to archive this student. Please try again.",
    }
  }
}

export async function restoreStudent(studentId: number) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return {
      success: false,
      message: "You are not authorized to restore students.",
    }
  }

  if (!Number.isSafeInteger(studentId) || studentId < 1) {
    return {
      success: false,
      message: "Invalid student selected.",
    }
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const student = await tx.student.findFirst({
          where: {
            id: studentId,
            schoolId: admin.schoolId,
            isArchived: true,
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            admissionNo: true,
            userId: true,
          },
        })

        if (!student) {
          throw new Error("Archived student not found in your school.")
        }

        if (student.userId) {
          const user = await tx.user.findUnique({
            where: { id: student.userId },
            select: {
              id: true,
              role: true,
              schoolId: true,
            },
          })

          if (
            !user ||
            user.role !== "STUDENT" ||
            user.schoolId !== admin.schoolId
          ) {
            throw new Error(
              "The student's login account could not be verified. Restoration was cancelled."
            )
          }
        }

        await tx.student.update({
          where: { id: student.id },
          data: {
            isArchived: false,
            archivedAt: null,
            archiveReason: null,
            archivedById: null,
          },
        })

        await tx.auditLog.create({
          data: {
            userId: admin.adminId,
            schoolId: admin.schoolId,
            actorName: admin.adminName,
            actorRole: "SCHOOL_ADMIN",
            action: "RESTORE",
            entity: "STUDENT",
            entityId: String(student.id),
            description: `Restored ${student.firstName} ${student.lastName} (${student.admissionNo ?? "No admission number"}).`,
            metadata: {
              studentId: student.id,
              admissionNo: student.admissionNo,
            },
          },
        })

        return {
          studentName: `${student.firstName} ${student.lastName}`,
        }
      },
      transactionOptions
    )

    revalidateStudentPages()

    return {
      success: true,
      message: `${result.studentName} was restored successfully.`,
    }
  } catch (error) {
    console.error("Restore student error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to restore this student. Please try again.",
    }
  }
}



export async function permanentlyDeleteStudent(
  studentId: number,
  confirmationAdmissionNo: string
) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return {
      success: false,
      message: "You are not authorized to permanently delete students.",
    }
  }

  if (
    !Number.isSafeInteger(studentId) ||
    studentId < 1 ||
    typeof confirmationAdmissionNo !== "string" ||
    !confirmationAdmissionNo.trim()
  ) {
    return {
      success: false,
      message: "Please provide valid deletion confirmation details.",
    }
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const student = await tx.student.findFirst({
          where: {
            id: studentId,
            schoolId: admin.schoolId,
            isArchived: true,
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            admissionNo: true,
            userId: true,
            schoolId: true,
            classId: true,
          },
        })

        if (!student) {
          throw new Error(
            "Archived student not found in your school. Only archived students can be permanently deleted."
          )
        }

        if (
          !student.admissionNo ||
          confirmationAdmissionNo.trim() !== student.admissionNo
        ) {
          throw new Error(
            "The admission number does not match. No records were deleted."
          )
        }

        let studentUserId: number | null = null

        if (student.userId) {
          const user = await tx.user.findUnique({
            where: { id: student.userId },
            select: {
              id: true,
              role: true,
              schoolId: true,
            },
          })

          if (
            !user ||
            user.role !== "STUDENT" ||
            user.schoolId !== admin.schoolId
          ) {
            throw new Error(
              "The student's login account could not be verified. Deletion was cancelled."
            )
          }

          studentUserId = user.id

          // Never delete an account that also performs other school duties.
          const [
            createdQuestions,
            parentLinks,
            teacherAssignments,
            createdManualExams,
            enteredManualScores,
          ] = await Promise.all([
            tx.bankQuestion.count({
              where: { createdById: user.id },
            }),
            tx.parentStudent.count({
              where: { parentId: user.id },
            }),
            tx.teacherAssignment.count({
              where: { teacherId: user.id },
            }),
            tx.manualExam.count({
              where: { createdById: user.id },
            }),
            tx.manualExamScore.count({
              where: { enteredById: user.id },
            }),
          ])

          if (
            createdQuestions > 0 ||
            parentLinks > 0 ||
            teacherAssignments > 0 ||
            createdManualExams > 0 ||
            enteredManualScores > 0
          ) {
            throw new Error(
              "This student's login account is also linked to other school responsibilities. Those records must be reassigned or resolved before permanent deletion."
            )
          }
        }

        const attempts = await tx.examAttempt.findMany({
          where: { studentId: student.id },
          select: {
            id: true,
            result: {
              select: { id: true },
            },
          },
        })

        const attemptIds = attempts.map((attempt) => attempt.id)

        const resultIds = attempts.flatMap((attempt) =>
          attempt.result ? [attempt.result.id] : []
        )

        // Remove only this student's CBT response records.
        if (attemptIds.length > 0) {
          await tx.studentAnswer.deleteMany({
            where: { attemptId: { in: attemptIds } },
          })
        }

        if (resultIds.length > 0) {
          await tx.resultDetail.deleteMany({
            where: { resultId: { in: resultIds } },
          })

          await tx.result.deleteMany({
            where: { id: { in: resultIds } },
          })
        }

        if (attemptIds.length > 0) {
          await tx.examAttempt.deleteMany({
            where: { id: { in: attemptIds } },
          })
        }

        const manualScores = await tx.manualExamScore.deleteMany({
          where: { studentId: student.id },
        })

        // TermSubjectResult and TermComponentResult are deleted by cascade.
        const termResults = await tx.termResult.deleteMany({
          where: { studentId: student.id },
        })

        // Preserve parent accounts; remove only their links to this student.
        const parentLinks = await tx.parentStudent.deleteMany({
          where: { studentId: student.id },
        })

        // Preserve the administrator's audit history of this student.
        // Also detach any audit entries created by the student's login.
        if (studentUserId) {
          await tx.auditLog.updateMany({
            where: { userId: studentUserId },
            data: { userId: null },
          })
        }

        await tx.student.delete({
          where: { id: student.id },
        })

        if (studentUserId) {
          await tx.user.delete({
            where: { id: studentUserId },
          })
        }

        const studentName = `${student.firstName} ${student.lastName}`

        // This audit entry identifies the administrator as the actor.
        await tx.auditLog.create({
          data: {
            userId: admin.adminId,
            schoolId: admin.schoolId,
            actorName: admin.adminName,
            actorRole: "SCHOOL_ADMIN",
            action: "DELETE",
            entity: "STUDENT",
            entityId: String(student.id),
            description: `Permanently deleted ${studentName} (${student.admissionNo}).`,
            metadata: {
              studentId: student.id,
              studentName,
              admissionNo: student.admissionNo,
              classId: student.classId,
              deletedBy: admin.adminName,
              deletedStudentUserId: studentUserId,
              deletedRecords: {
                examAttempts: attempts.length,
                results: resultIds.length,
                manualExamScores: manualScores.count,
                termResults: termResults.count,
                parentLinks: parentLinks.count,
              },
            },
          },
        })

        return {
          studentName,
          admissionNo: student.admissionNo,
          deletedRecords: {
            examAttempts: attempts.length,
            results: resultIds.length,
            manualExamScores: manualScores.count,
            termResults: termResults.count,
          },
        }
      },
      transactionOptions
    )

    revalidateStudentPages()

    return {
      success: true,
      message: `${result.studentName} (${result.admissionNo}) was permanently deleted.`,
    }
  } catch (error) {
    console.error("Permanent student deletion error:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to permanently delete this student. Please try again.",
    }
  }
}
