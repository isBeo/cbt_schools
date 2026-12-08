
"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { uploadStudentPhoto } from "../actions"
import ArchiveStudent from "./delete_student"

type Student = {
  id: number
  firstName: string
  lastName: string
  admissionNo: string | null
  admissionYear: number | null
  gender: string | null
  photoUrl: string | null
  createdAt: Date
  class: {
    name: string
  }
}

export default function StudentsTable({
  students,
}: {
  students: Student[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [uploadingId, setUploadingId] = useState<number | null>(null)
  const [message, setMessage] = useState("")

  function handlePhotoUpload(studentId: number, file: File) {
    setMessage("")
    setUploadingId(studentId)

    const formData = new FormData()
    formData.append("studentId", String(studentId))
    formData.append("file", file)

    startTransition(async () => {
      try {
        const result = await uploadStudentPhoto(formData)
        setMessage(result.message)

        if (result.success) {
          router.refresh()
        }
      } finally {
        setUploadingId(null)
      }
    })
  }

  if (students.length === 0) {
    return (
      <div className="rounded-lg border p-6 text-center">
        <p className="font-medium">No active students registered yet.</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Register your first student using the form above.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {message && (
        <p className="text-sm text-muted-foreground">{message}</p>
      )}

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
              <th className="px-4 py-3">Date Registered</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>

          <tbody>
            {students.map((student, index) => (
              <tr key={student.id} className="border-b last:border-0">
                <td className="px-4 py-3">{index + 1}</td>

                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    {student.photoUrl ? (
                      <img
                        src={student.photoUrl}
                        alt={`${student.firstName} ${student.lastName}`}
                        className="h-10 w-10 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-xs">
                        {student.firstName.charAt(0)}
                        {student.lastName.charAt(0)}
                      </div>
                    )}

                    <label className="cursor-pointer text-xs text-primary hover:underline">
                      {uploadingId === student.id ? "Uploading..." : "Upload"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={isPending}
                        onChange={(e) => {
                          const file = e.currentTarget.files?.[0]
                          e.currentTarget.value = ""

                          if (file) {
                            handlePhotoUpload(student.id, file)
                          }
                        }}
                      />
                    </label>
                  </div>
                </td>

                <td className="px-4 py-3 font-medium">
                  {student.firstName} {student.lastName}
                </td>

                <td className="px-4 py-3">
                  {student.admissionNo ?? "—"}
                </td>

                <td className="px-4 py-3">{student.class.name}</td>
                <td className="px-4 py-3">{student.gender ?? "—"}</td>

                <td className="px-4 py-3">
                  {new Date(student.createdAt).toLocaleDateString("en-NG")}
                </td>

                <td className="px-4 py-3">
                  <ArchiveStudent
                    studentId={student.id}
                    studentName={`${student.firstName} ${student.lastName}`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
