
"use client"

import RestoreStudent from "./restore_student"
import PermanentlyDeleteStudent from "./permanently_delete_student"

type Student = {
  id: number
  firstName: string
  lastName: string
  admissionNo: string | null
  gender: string | null
  photoUrl: string | null
  archivedAt: Date | null
  archiveReason: string | null
  class: {
    name: string
  }
}

export default function ArchivedStudentsTable({
  students,
}: {
  students: Student[]
}) {
  if (students.length === 0) {
    return (
      <div className="rounded-lg border p-6 text-center">
        <p className="font-medium">No archived students.</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Students you archive will appear here.
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-left text-sm">
        <thead className="border-b bg-muted">
          <tr>
            <th className="px-4 py-3">S/N</th>
            <th className="px-4 py-3">Photograph</th>
            <th className="px-4 py-3">Student Name</th>
            <th className="px-4 py-3">Admission Number</th>
            <th className="px-4 py-3">Class</th>
            <th className="px-4 py-3">Gender</th>
            <th className="px-4 py-3">Date Archived</th>
            <th className="px-4 py-3">Reason</th>
            <th className="px-4 py-3">Actions</th>
          </tr>
        </thead>

        <tbody>
          {students.map((student, index) => {
            const studentName =
              `${student.firstName} ${student.lastName}`

            return (
              <tr key={student.id} className="border-b last:border-0">
                <td className="px-4 py-3">{index + 1}</td>

                <td className="px-4 py-3">
                  {student.photoUrl ? (
                    <img
                      src={student.photoUrl}
                      alt={studentName}
                      className="h-10 w-10 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-xs">
                      {student.firstName.charAt(0)}
                      {student.lastName.charAt(0)}
                    </div>
                  )}
                </td>

                <td className="px-4 py-3 font-medium">
                  {studentName}
                </td>

                <td className="px-4 py-3">
                  {student.admissionNo ?? "—"}
                </td>

                <td className="px-4 py-3">{student.class.name}</td>

                <td className="px-4 py-3">
                  {student.gender ?? "—"}
                </td>

                <td className="px-4 py-3">
                  {student.archivedAt
                    ? new Date(student.archivedAt).toLocaleDateString("en-NG")
                    : "—"}
                </td>

                <td className="max-w-56 px-4 py-3">
                  <span className="line-clamp-2">
                    {student.archiveReason ?? "No reason provided"}
                  </span>
                </td>

                <td className="min-w-64 space-y-3 px-4 py-3">
                  <RestoreStudent
                    studentId={student.id}
                    studentName={studentName}
                  />

                  <PermanentlyDeleteStudent
                    studentId={student.id}
                    studentName={studentName}
                    admissionNo={student.admissionNo}
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
