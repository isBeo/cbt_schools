import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { notFound, redirect } from "next/navigation"
import PrintReportButton from "../../components/print_report_button"
import { buildReportRows } from "@/lib/results/term-report"
import TermReportSheet from "../_components/term-report-sheet"

type PageProps = {
  params: Promise<{
    termResultId: string
  }>
}

export default async function TermReportPage({ params }: PageProps) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    redirect("/dashboard")
  }

  const { termResultId: rawId } = await params
  const termResultId = Number(rawId)
  const schoolId = Number(session.user.schoolId)

  if (!Number.isInteger(termResultId) || termResultId <= 0) {
    notFound()
  }

  // Scoped to the administrator's school: another school's result is a 404.
  const result = await prisma.termResult.findFirst({
    where: {
      id: termResultId,
      schoolId,
    },
    include: {
      school: {
        select: {
          name: true,
          address: true,
          code: true,
          logoUrl: true,
          reportAccentColor: true,
        },
      },
      student: {
        select: {
          firstName: true,
          lastName: true,
          admissionNo: true,
          photoUrl: true,
        },
      },
      class: {
        select: {
          name: true,
        },
      },
      session: {
        select: {
          name: true,
        },
      },
      term: {
        select: {
          name: true,
        },
      },
      subjectResults: {
        include: {
          subject: {
            select: {
              id: true,
              name: true,
            },
          },
          // Saved calculation snapshots. The linked component is read only to
          // verify the snapshot's identity and learn its template code
          // (CA vs Exam); no marks come from it.
          componentResults: {
            include: {
              assessmentComponent: {
                select: {
                  name: true,
                  maxScore: true,
                  weightPercentage: true,
                  isActive: true,
                  templateComponent: {
                    select: {
                      code: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  })

  if (!result) {
    notFound()
  }

  const gradingScale = await prisma.gradingScale.findMany({
    where: {
      schoolId,
    },
    orderBy: {
      sortOrder: "asc",
    },
    select: {
      grade: true,
      minPercentage: true,
      maxPercentage: true,
      remark: true,
    },
  })

  const learnerName =
    `${result.student.firstName} ${result.student.lastName}`.trim()

  const rows = buildReportRows(
    result.subjectResults.map((subject) => ({
      id: subject.id,
      subjectName: subject.subject.name,
      percentage: subject.percentage,
      grade: subject.grade,
      position: subject.position,
      components: subject.componentResults.map((component) => ({
        componentName: component.componentName,
        maxScore: component.maxScore,
        weightPercentage: component.weightPercentage,
        weightedScore: component.weightedScore,
        link: component.assessmentComponent
          ? {
              name: component.assessmentComponent.name,
              maxScore: component.assessmentComponent.maxScore,
              weightPercentage: component.assessmentComponent.weightPercentage,
              isActive: component.assessmentComponent.isActive,
              templateCode:
                component.assessmentComponent.templateComponent?.code ?? null,
            }
          : null,
      })),
    }))
  )

  const flaggedSubjects = rows.filter(
    (row) => row.report.unplaced.length > 0 || row.report.mismatch
  )

  return (
    <main className="tr-page">
      <div className="tr-toolbar">
        <div>
          <h1>Student Term Report</h1>
          <p>{learnerName}</p>
        </div>

        <PrintReportButton />
      </div>

      {flaggedSubjects.length > 0 && (
        <div role="alert" className="tr-alert">
          <strong>Review before issuing this report:</strong>{" "}
          {flaggedSubjects.map((row) => row.subjectName).join(", ")}. Some saved
          components could not be placed in CA or Exam (a custom component with
          no CA/Exam designation, or a component edited or deleted after
          calculation), or the saved components do not add up to the saved
          Average. Nothing is hidden: the details are listed in the notes on the
          report itself.
        </div>
      )}

      <TermReportSheet
        school={result.school}
        student={{
          name: learnerName,
          admissionNo: result.student.admissionNo,
          photoUrl: result.student.photoUrl,
        }}
        className={result.class.name}
        sessionName={result.session.name}
        termName={result.term.name}
        rows={rows}
        overallAverage={result.averagePercentage}
        overallPosition={result.position}
        classPopulation={result.classPopulation}
        isFinalized={result.status === "FINALIZED"}
        finalizedOn={
          result.finalizedAt
            ? result.finalizedAt.toLocaleDateString("en-GB")
            : null
        }
        gradingScale={gradingScale}
      />
    </main>
  )
}
