import type {
  ClassSubject,
  TeacherAssignment,
} from "@/lib/generated/prisma/client"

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
      records: ClassSubject[]
    }
  | {
      source: "TEACHER_ASSIGNMENTS"
      records: TeacherAssignment[]
    }
