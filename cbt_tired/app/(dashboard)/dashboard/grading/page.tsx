
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import GradingScaleForm from "./components/grading_scale_form"

export default async function GradingPage() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return (
      <div className="rounded-xl border p-6">
        <h1 className="text-xl font-semibold">Grading Configuration</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This page is available to School Administrators.
        </p>
      </div>
    )
  }

  const gradingScales = await prisma.gradingScale.findMany({
    where: { schoolId: session.user.schoolId },
    orderBy: { sortOrder: "asc" },
  })

  const initialRows = gradingScales.map((item) => ({
    grade: item.grade,
    minPercentage: Number(item.minPercentage),
    maxPercentage: Number(item.maxPercentage),
    remark: item.remark,
  }))

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Grading Configuration</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Configure the grades and remarks used when calculating student
          examination and term results.
        </p>
      </div>

      {initialRows.length === 0 ? (
        <div className="rounded-xl border p-5">
          <p className="text-sm text-muted-foreground">
            No grading scale has been configured for this school yet.
          </p>
        </div>
      ) : (
        <GradingScaleForm initialRows={initialRows} />
      )}
    </div>
  )
}
