import type { Prisma } from "@/lib/generated/prisma/client"

/**
 * Explicitly records why a subject list was selected.
 *
 * ClassSubject represents the official class curriculum.
 * TeacherAssignment represents the subjects a particular teacher may access.
 * Callers must choose the branch appropriate to their role and task.
 */
export type SubjectSelection =
  | {
      source: "CLASS_SUBJECTS"
      records: Prisma.ClassSubjectGetPayload<{
        include: { subject: { select: { id: true; name: true } } }
      }>[]
    }
  | {
      source: "TEACHER_ASSIGNMENTS"
      records: Prisma.TeacherAssignmentGetPayload<{
        include: { subject: { select: { id: true; name: true } } }
      }>[]
    }
