
"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { registerStudent } from "@/app/actions/student"

type SchoolClass = {
  id: number
  name: string
}

export default function CreateStudent({
  classes,
}: {
  classes: SchoolClass[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [gender, setGender] = useState("")
  const [classId, setClassId] = useState("")
  const [admissionNo, setAdmissionNo] = useState("")
  const [message, setMessage] = useState("")
  const [isError, setIsError] = useState(false)

  const [credentials, setCredentials] = useState<{
    studentName: string
    admissionNo: string
    schoolCode: string
    temporaryPassword: string
  } | null>(null)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage("")
    setCredentials(null)

    if (!classId) {
      setMessage("Please select a class.")
      setIsError(true)
      return
    }

    if (!gender) {
      setMessage("Please select the student's gender.")
      setIsError(true)
      return
    }

    startTransition(async () => {
      const result = await registerStudent({
        firstName,
        lastName,
        gender,
        classId: Number(classId),
        admissionNo: admissionNo.trim() || undefined,
      })

      if (!result.success) {
        setMessage(result.message)
        setIsError(true)
        return
      }

      setMessage("Student registered successfully.")
      setIsError(false)

      setCredentials({
        studentName: result.studentName,
        admissionNo: result.admissionNo,
        schoolCode: result.schoolCode,
        temporaryPassword: result.temporaryPassword,
      })

      setFirstName("")
      setLastName("")
      setGender("")
      setClassId("")
      setAdmissionNo("")

      router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border p-5">
      <div>
        <h2 className="text-lg font-semibold">Register a Student</h2>
        <p className="text-sm text-muted-foreground">
          Create a student record and login credentials.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="student-first-name" className="text-sm font-medium">
            First Name
          </label>
          <input
            id="student-first-name"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            placeholder="Enter first name"
            required
            className="w-full rounded-md border bg-background px-3 py-2"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="student-last-name" className="text-sm font-medium">
            Last Name
          </label>
          <input
            id="student-last-name"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            placeholder="Enter last name"
            required
            className="w-full rounded-md border bg-background px-3 py-2"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="student-gender" className="text-sm font-medium">
            Gender
          </label>
          <select
            id="student-gender"
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            required
            className="w-full rounded-md border bg-background px-3 py-2"
          >
            <option value="">Select gender</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="student-class" className="text-sm font-medium">
            Class
          </label>
          <select
            id="student-class"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            required
            className="w-full rounded-md border bg-background px-3 py-2"
          >
            <option value="">Select class</option>
            {classes.map((schoolClass) => (
              <option key={schoolClass.id} value={schoolClass.id}>
                {schoolClass.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1 sm:col-span-2">
          <label htmlFor="student-admission-no" className="text-sm font-medium">
            Admission Number (Optional)
          </label>
          <input
            id="student-admission-no"
            value={admissionNo}
            onChange={(e) => setAdmissionNo(e.target.value)}
            placeholder="Auto-generated if empty"
            className="w-full rounded-md border bg-background px-3 py-2"
          />
        </div>
      </div>

      {message && (
        <p
          className={
            isError ? "text-sm text-red-600" : "text-sm text-green-600"
          }
        >
          {message}
        </p>
      )}

      {credentials && (
        <div className="space-y-2 rounded-md border border-green-500/30 bg-green-500/5 p-4">
          <h3 className="font-semibold">Student Login Credentials</h3>
          <p className="text-sm">
            Give these credentials to the student and keep a secure record.
          </p>

          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <p>
              <strong>Student:</strong> {credentials.studentName}
            </p>
            <p>
              <strong>School Code:</strong> {credentials.schoolCode}
            </p>
            <p>
              <strong>Admission Number:</strong> {credentials.admissionNo}
            </p>
            <p>
              <strong>Temporary Password:</strong>{" "}
              {credentials.temporaryPassword}
            </p>
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending || classes.length === 0}
        className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
      >
        {isPending ? "Registering..." : "Register Student"}
      </button>

      {classes.length === 0 && (
        <p className="text-sm text-amber-600">
          Create a class before registering students.
        </p>
      )}
    </form>
  )
}
