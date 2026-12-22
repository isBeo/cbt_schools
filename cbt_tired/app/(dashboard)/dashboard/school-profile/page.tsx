
import { redirect } from "next/navigation"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { SchoolLogoUpload } from "./components/school-logo-upload"
import { SchoolReportAccentPicker } from "./components/school-report-accent-picker"

export default async function SchoolProfilePage() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    redirect("/dashboard")
  }

  const schoolId = Number(session.user.schoolId)

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: {
      name: true,
      address: true,
      code: true,
      logoUrl: true,
      reportAccentColor: true,
    },
  })

  if (!school) {
    redirect("/dashboard")
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">School Profile</h1>
        <p className="text-sm text-muted-foreground">
          Manage your school's identity and branding.
        </p>
      </div>

      <div className="rounded-xl border bg-card p-6">
        <h2 className="mb-4 text-lg font-semibold">School Information</h2>

        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted-foreground">School Name</dt>
            <dd className="font-medium">{school.name}</dd>
          </div>

          <div>
            <dt className="text-sm text-muted-foreground">School Code</dt>
            <dd className="font-medium">{school.code || "Not configured"}</dd>
          </div>

          <div className="sm:col-span-2">
            <dt className="text-sm text-muted-foreground">Address</dt>
            <dd className="font-medium">{school.address || "Not provided"}</dd>
          </div>
        </dl>
      </div>

      <SchoolLogoUpload currentLogoUrl={school.logoUrl} />

      <SchoolReportAccentPicker currentColor={school.reportAccentColor} />
    </div>
  )
}
