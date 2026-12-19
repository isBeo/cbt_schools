"use server"

import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"

const route = "/dashboard/assessment-components"

async function getSchoolAdmin() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return null
  }

  return { schoolId: session.user.schoolId }
}

const DEFAULT_COMPONENTS = [
  {
    code: "FIRST_TEST",
    name: "1st Test",
    maxScore: 10,
    weightPercentage: 10,
    sortOrder: 1,
  },
  {
    code: "SECOND_TEST",
    name: "2nd Test",
    maxScore: 15,
    weightPercentage: 15,
    sortOrder: 2,
  },
  {
    code: "ASSIGNMENT",
    name: "Assignment",
    maxScore: 5,
    weightPercentage: 5,
    sortOrder: 3,
  },
  {
    code: "CLASS_ACTIVITIES",
    name: "Class Activities",
    maxScore: 10,
    weightPercentage: 10,
    sortOrder: 4,
  },
  {
    code: "Obj",
    name: "Objective",
    maxScore: 20,
    weightPercentage: 20,
    sortOrder: 5,
  },
  {
    code: "Theory",
    name: "Theory",
    maxScore: 40,
    weightPercentage: 40,
    sortOrder: 6,
  },
]

export async function createAssessmentComponent(formData: FormData) {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return { success: false, message: "You are not authorised." }
  }

  const name = String(formData.get("name") || "").trim()
  const classId = Number(formData.get("classId"))
  const subjectId = Number(formData.get("subjectId"))
  const maxScore = Number(formData.get("maxScore"))
  const weightPercentage = Number(formData.get("weightPercentage"))

  if (
    !name ||
    !Number.isInteger(classId) ||
    !Number.isInteger(subjectId) ||
    !Number.isFinite(maxScore) ||
    !Number.isFinite(weightPercentage) ||
    maxScore <= 0 ||
    weightPercentage <= 0 ||
    weightPercentage > 100
  ) {
    return { success: false, message: "Enter valid component details." }
  }

  try {
    const [currentSession, currentTerm, schoolClass, subject] =
      await Promise.all([
        prisma.academicSession.findFirst({
          where: { schoolId: admin.schoolId, isCurrent: true },
        }),
        prisma.academicTerm.findFirst({
          where: {
            schoolId: admin.schoolId,
            isCurrent: true,
            session: { isCurrent: true },
          },
        }),
        prisma.class.findFirst({
          where: { id: classId, schoolId: admin.schoolId },
        }),
        prisma.subject.findFirst({
          where: { id: subjectId, schoolId: admin.schoolId },
        }),
      ])

    if (!currentSession || !currentTerm) {
      return {
        success: false,
        message: "Set the current academic session and term first.",
      }
    }

    if (!schoolClass || !subject) {
      return {
        success: false,
        message: "Invalid class or subject selected.",
      }
    }

    if (currentTerm.sessionId !== currentSession.id) {
      return {
        success: false,
        message: "The current term does not belong to the current session.",
      }
    }

    const existing = await prisma.assessmentComponent.findMany({
      where: {
        schoolId: admin.schoolId,
        classId,
        subjectId,
        sessionId: currentSession.id,
        termId: currentTerm.id,
        isActive: true,
      },
    })

    const existingWeight = existing.reduce(
      (total, item) => total + Number(item.weightPercentage),
      0
    )

    if (existingWeight + weightPercentage > 100) {
      return {
        success: false,
        message: `The total weight cannot exceed 100%. Current total: ${existingWeight}%.`,
      }
    }

    const duplicate = existing.some(
      (item) => item.name.toLowerCase() === name.toLowerCase()
    )

    if (duplicate) {
      return {
        success: false,
        message: "This component already exists for this subject.",
      }
    }

    await prisma.assessmentComponent.create({
      data: {
        name,
        maxScore,
        weightPercentage,
        sortOrder: existing.length + 1,
        schoolId: admin.schoolId,
        classId,
        subjectId,
        sessionId: currentSession.id,
        termId: currentTerm.id,
      },
    })

    revalidatePath(route)

    return {
      success: true,
      message: "Assessment component created successfully.",
    }
  } catch (error) {
    console.error("createAssessmentComponent:", error)

    return {
      success: false,
      message: "Unable to create assessment component.",
    }
  }
}

/**
 * Creates the school's first active default assessment template.
 * Template creation is explicit and does not configure any class or subject.
 */
export async function createDefaultAssessmentTemplate() {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return { success: false, message: "You are not authorised." }
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const activeTemplate = await tx.assessmentTemplate.findFirst({
        where: { schoolId: admin.schoolId, isActive: true },
      })

      if (activeTemplate) {
        return {
          success: true,
          message: `An active assessment template already exists (Version ${activeTemplate.version}).`,
        }
      }

      const latest = await tx.assessmentTemplate.aggregate({
        where: { schoolId: admin.schoolId },
        _max: { version: true },
      })

      const template = await tx.assessmentTemplate.create({
        data: {
          name: "Default Assessment",
          version: (latest._max.version ?? 0) + 1,
          isActive: true,
          schoolId: admin.schoolId,
          components: {
            create: DEFAULT_COMPONENTS,
          },
        },
      })

      return {
        success: true,
        message: `Default assessment template Version ${template.version} created.`,
      }
    })

    revalidatePath(route)
    return result
  } catch (error) {
    console.error("createDefaultAssessmentTemplate:", error)

    return {
      success: false,
      message: "Unable to create the assessment template.",
    }
  }
}

/**
 * Applies the active template to distinct class-subject pairs found
 * in this school's teacher assignments.
 *
 * Any pair that already has assessment components is skipped.
 */
export async function applyAssessmentTemplate() {
  const admin = await getSchoolAdmin()

  if (!admin) {
    return { success: false, message: "You are not authorised." }
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const [currentSession, currentTerm, template] = await Promise.all([
          tx.academicSession.findFirst({
            where: { schoolId: admin.schoolId, isCurrent: true },
          }),
          tx.academicTerm.findFirst({
            where: {
              schoolId: admin.schoolId,
              isCurrent: true,
              session: { isCurrent: true },
            },
          }),
          tx.assessmentTemplate.findFirst({
            where: { schoolId: admin.schoolId, isActive: true },
            include: {
              components: { orderBy: { sortOrder: "asc" } },
            },
            orderBy: { version: "desc" },
          }),
        ])

        if (!currentSession || !currentTerm) {
          return {
            success: false,
            message: "Set the current academic session and term first.",
          }
        }

        if (currentTerm.sessionId !== currentSession.id) {
          return {
            success: false,
            message: "The current term does not belong to the current session.",
          }
        }

        if (!template || template.components.length === 0) {
          return {
            success: false,
            message: "Create an assessment template before applying it.",
          }
        }

        const totalWeight = template.components.reduce(
          (total, component) => total + Number(component.weightPercentage),
          0
        )

        if (Math.abs(totalWeight - 100) > 0.001) {
          return {
            success: false,
            message: `The template weights must total 100%. Current total: ${totalWeight}%.`,
          }
        }

        if (
          template.components.some(
            (component) =>
              Number(component.maxScore) <= 0 ||
              Number(component.weightPercentage) <= 0
          )
        ) {
          return {
            success: false,
            message: "The template contains invalid component values.",
          }
        }

        // Only include assignments where both records belong to this school.
        const assignments = await tx.classSubject.findMany({
          where: {
            schoolId: admin.schoolId,
            class: { schoolId: admin.schoolId },
            subject: { schoolId: admin.schoolId },
          },
          select: {
            classId: true,
            subjectId: true,
          },
        })

        if (assignments.length === 0) {
          return {
            success: false,
            message: "No class-subject teacher assignments were found.",
          }
        }

        const existing = await tx.assessmentComponent.findMany({
          where: {
            schoolId: admin.schoolId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
          },
          select: {
            classId: true,
            subjectId: true,
          },
        })

        const existingPairs = new Set(
          existing.map((item) => `${item.classId}:${item.subjectId}`)
        )

        const eligiblePairs = assignments.filter(
          (pair) => !existingPairs.has(`${pair.classId}:${pair.subjectId}`)
        )

        const skippedPairs = assignments.length - eligiblePairs.length

        if (eligiblePairs.length === 0) {
          return {
            success: true,
            createdPairs: 0,
            skippedPairs,
            message:
              "No new configurations were created. All assigned pairs already have assessment components.",
          }
        }

        const rows = eligiblePairs.flatMap((pair) =>
          template.components.map((component) => ({
            name: component.name,
            maxScore: component.maxScore,
            weightPercentage: component.weightPercentage,
            sortOrder: component.sortOrder,
            isActive: true,
            schoolId: admin.schoolId,
            classId: pair.classId,
            subjectId: pair.subjectId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
            templateComponentId: component.id,
          }))
        )

        await tx.assessmentComponent.createMany({ data: rows })

        return {
          success: true,
          createdPairs: eligiblePairs.length,
          skippedPairs,
          message: `Template applied to ${eligiblePairs.length} class-subject pair(s). ${skippedPairs} existing pair(s) skipped.`,
        }
      },
      {
        maxWait: 30_000,
        timeout: 120_000,
      }
    )

    revalidatePath(route)
    return result
  } catch (error) {
    console.error("applyAssessmentTemplate:", error)

    return {
      success: false,
      message:
        "Unable to apply the template. No partial application was intended; check the database and try again.",
    }
  }
}

export async function resetCurrentTermAssessments(
  confirmationPhrase: string,
  expectedSnapshot: {
    counts: {
      assessmentComponents: number
      manualExams: number
      manualScores: number
      compiledReports: number
      cbtExams: number
      reconnectableCbtExams: number
      cbtExamsRequiringReview: number
      examsLinkedOutsideCurrentComponents: number
      unassignedCbtExams: number
    }
    pairCount: number
    newComponentCount: number
    pairs: {
      classId: number
      subjectId: number
      existingComponentCount: number
      hasAssignment: boolean
      cbtExamCount: number
      cbtAllocatedMarks: number
      reconnectableCbtExamCount: number
      externallyLinkedCbtExamCount: number
      exceedsExaminationLimit: boolean
    }[]
  }
) {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return {
      success: false,
      message: "Only a school administrator can reset term assessments.",
    }
  }

  if (confirmationPhrase !== "RESET CURRENT TERM RESULTS") {
    return {
      success: false,
      message: "The confirmation phrase is incorrect.",
    }
  }

  if (!expectedSnapshot || !Array.isArray(expectedSnapshot.pairs)) {
    return {
      success: false,
      message:
        "The reset preview is invalid. Refresh the page and review it again.",
    }
  }

  const schoolId = session.user.schoolId
  const userId = Number(session.user.id)

  if (!Number.isInteger(userId) || userId <= 0) {
    return {
      success: false,
      message: "Unable to verify the administrator account.",
    }
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const [currentSession, currentTerm, template] = await Promise.all([
          tx.academicSession.findFirst({
            where: { schoolId, isCurrent: true },
          }),
          tx.academicTerm.findFirst({
            where: {
              schoolId,
              isCurrent: true,
              session: { isCurrent: true },
            },
          }),
          tx.assessmentTemplate.findFirst({
            where: { schoolId, isActive: true },
            include: {
              components: {
                orderBy: { sortOrder: "asc" },
              },
            },
            orderBy: { version: "desc" },
          }),
        ])

        if (!currentSession || !currentTerm) {
          throw new Error(
            "Configure the current academic session and term first."
          )
        }

        if (currentTerm.sessionId !== currentSession.id) {
          throw new Error(
            "The current term does not belong to the current session."
          )
        }

        const expectedTemplate = [
          { code: "FIRST_TEST", name: "1st Test", maxScore: 10, weight: 10 },
          { code: "SECOND_TEST", name: "2nd Test", maxScore: 15, weight: 15 },
          { code: "ASSIGNMENT", name: "Assignment", maxScore: 5, weight: 5 },
          {
            code: "CLASS_ACTIVITIES",
            name: "Class Activities",
            maxScore: 10,
            weight: 10,
          },
          {
            code: "EXAMINATION",
            name: "Examination",
            maxScore: 60,
            weight: 60,
          },
        ]

        if (
          !template ||
          template.components.length !== expectedTemplate.length ||
          expectedTemplate.some((item) => {
            const actual = template.components.find(
              (component) => component.code === item.code
            )

            return (
              !actual ||
              actual.name !== item.name ||
              Number(actual.maxScore) !== item.maxScore ||
              Number(actual.weightPercentage) !== item.weight
            )
          })
        ) {
          throw new Error(
            "The active template does not match the approved five-component assessment structure."
          )
        }

        const [
          assignments,
          currentComponents,
          cbtExams,
          linkedExams,
          assessmentComponentCount,
          manualExamCount,
          manualScoreCount,
          compiledReportCount,
        ] = await Promise.all([
          tx.teacherAssignment.findMany({
            where: {
              class: { schoolId },
              subject: { schoolId },
            },
            select: {
              classId: true,
              subjectId: true,
              class: { select: { name: true } },
              subject: { select: { name: true } },
            },
            distinct: ["classId", "subjectId"],
          }),

          tx.assessmentComponent.findMany({
            where: {
              schoolId,
              sessionId: currentSession.id,
              termId: currentTerm.id,
            },
            select: {
              classId: true,
              subjectId: true,
            },
          }),

          tx.exam.findMany({
            where: {
              class: { schoolId },
              subject: { schoolId },
              session: currentSession.name,
              term: currentTerm.name,
            },
            select: {
              id: true,
              totalMarks: true,
              session: true,
              term: true,
              classId: true,
              subjectId: true,
              assessmentComponentId: true,
              assessmentComponent: {
                select: {
                  id: true,
                  schoolId: true,
                  classId: true,
                  subjectId: true,
                  sessionId: true,
                  termId: true,
                },
              },
              class: { select: { name: true } },
              subject: { select: { name: true } },
            },
            orderBy: [{ classId: "asc" }, { subjectId: "asc" }, { id: "asc" }],
          }),

          // Independently find every CBT examination linked to a component
          // that this reset intends to delete.
          tx.exam.findMany({
            where: {
              assessmentComponent: {
                schoolId,
                sessionId: currentSession.id,
                termId: currentTerm.id,
              },
            },
            select: {
              id: true,
              session: true,
              term: true,
              classId: true,
              subjectId: true,
              assessmentComponentId: true,
              assessmentComponent: {
                select: {
                  id: true,
                  schoolId: true,
                  classId: true,
                  subjectId: true,
                  sessionId: true,
                  termId: true,
                },
              },
            },
          }),

          tx.assessmentComponent.count({
            where: {
              schoolId,
              sessionId: currentSession.id,
              termId: currentTerm.id,
            },
          }),

          tx.manualExam.count({
            where: {
              schoolId,
              sessionId: currentSession.id,
              termId: currentTerm.id,
            },
          }),

          tx.manualExamScore.count({
            where: {
              manualExam: {
                schoolId,
                sessionId: currentSession.id,
                termId: currentTerm.id,
              },
            },
          }),

          tx.termResult.count({
            where: {
              schoolId,
              sessionId: currentSession.id,
              termId: currentTerm.id,
            },
          }),
        ])

        // SAFETY CHECK:
        // Every exam linked to a component being deleted must also appear
        // in the current-term CBT list that will be reconnected.
        const cbtExamIds = new Set(cbtExams.map((exam) => exam.id))

        for (const linkedExam of linkedExams) {
          const linkedComponent = linkedExam.assessmentComponent

          const validLinkedRecord =
            linkedComponent !== null &&
            linkedExam.assessmentComponentId === linkedComponent.id &&
            linkedComponent.schoolId === schoolId &&
            linkedComponent.sessionId === currentSession.id &&
            linkedComponent.termId === currentTerm.id &&
            linkedComponent.classId === linkedExam.classId &&
            linkedComponent.subjectId === linkedExam.subjectId &&
            linkedExam.session === currentSession.name &&
            linkedExam.term === currentTerm.name

          if (!validLinkedRecord || !cbtExamIds.has(linkedExam.id)) {
            throw new Error(
              `Reset blocked: CBT examination ${linkedExam.id} is linked to a component being deleted but cannot be safely reconnected. Review its session, term, class, subject and component link first.`
            )
          }
        }

        const assignmentKeys = new Set(
          assignments.map(
            (assignment) => `${assignment.classId}:${assignment.subjectId}`
          )
        )

        const existingComponentCounts = new Map<string, number>()

        for (const component of currentComponents) {
          const key = `${component.classId}:${component.subjectId}`

          existingComponentCounts.set(
            key,
            (existingComponentCounts.get(key) ?? 0) + 1
          )
        }

        const pairs = new Map<
          string,
          {
            classId: number
            subjectId: number
            className: string
            subjectName: string
            examIds: number[]
            allocatedMarks: number
            reconnectableCbtExamCount: number
            externallyLinkedCbtExamCount: number
          }
        >()

        for (const assignment of assignments) {
          const key = `${assignment.classId}:${assignment.subjectId}`

          pairs.set(key, {
            classId: assignment.classId,
            subjectId: assignment.subjectId,
            className: assignment.class.name,
            subjectName: assignment.subject.name,
            examIds: [],
            allocatedMarks: 0,
            reconnectableCbtExamCount: 0,
            externallyLinkedCbtExamCount: 0,
          })
        }

        let unassignedCbtExamCount = 0

        for (const exam of cbtExams) {
          const key = `${exam.classId}:${exam.subjectId}`

          const pair = pairs.get(key) ?? {
            classId: exam.classId,
            subjectId: exam.subjectId,
            className: exam.class.name,
            subjectName: exam.subject.name,
            examIds: [],
            allocatedMarks: 0,
            reconnectableCbtExamCount: 0,
            externallyLinkedCbtExamCount: 0,
          }

          if (!assignmentKeys.has(key)) {
            unassignedCbtExamCount += 1
          }

          const linked = exam.assessmentComponent

          const validExistingLink =
            exam.assessmentComponentId === null ||
            (linked !== null &&
              linked.id === exam.assessmentComponentId &&
              linked.schoolId === schoolId &&
              linked.classId === exam.classId &&
              linked.subjectId === exam.subjectId &&
              linked.sessionId === currentSession.id &&
              linked.termId === currentTerm.id)

          if (validExistingLink) {
            pair.reconnectableCbtExamCount += 1
          } else {
            pair.externallyLinkedCbtExamCount += 1
          }

          pair.examIds.push(exam.id)
          pair.allocatedMarks += exam.totalMarks

          pairs.set(key, pair)
        }

        const pairList = [...pairs.values()]

        const overLimitPairs = pairList.filter(
          (pair) => pair.allocatedMarks > 60
        )

        const externallyLinkedCount = pairList.reduce(
          (total, pair) => total + pair.externallyLinkedCbtExamCount,
          0
        )

        const reconnectableCount = pairList.reduce(
          (total, pair) => total + pair.reconnectableCbtExamCount,
          0
        )

        const reviewCount = cbtExams.length - reconnectableCount

        if (pairList.length === 0) {
          throw new Error(
            "No teacher-assigned or CBT class-subject combinations were found. Nothing was reset."
          )
        }

        if (externallyLinkedCount > 0 || overLimitPairs.length > 0) {
          const issues = [
            externallyLinkedCount > 0
              ? `${externallyLinkedCount} CBT examination(s) have invalid component links.`
              : "",
            overLimitPairs.length > 0
              ? `${overLimitPairs.length} class-subject pair(s) exceed the 60-mark Examination allocation.`
              : "",
          ].filter(Boolean)

          throw new Error(
            `Reset blocked. ${issues.join(" ")} Resolve these issues and refresh the preview.`
          )
        }

        // Build the fresh database snapshot before making any changes.
        const actualCounts = {
          assessmentComponents: assessmentComponentCount,
          manualExams: manualExamCount,
          manualScores: manualScoreCount,
          compiledReports: compiledReportCount,
          cbtExams: cbtExams.length,
          reconnectableCbtExams: reconnectableCount,
          cbtExamsRequiringReview: reviewCount,
          examsLinkedOutsideCurrentComponents: externallyLinkedCount,
          unassignedCbtExams: unassignedCbtExamCount,
        }

        const actualPairs = pairList
          .map((pair) => ({
            classId: pair.classId,
            subjectId: pair.subjectId,
            existingComponentCount:
              existingComponentCounts.get(
                `${pair.classId}:${pair.subjectId}`
              ) ?? 0,
            hasAssignment: assignmentKeys.has(
              `${pair.classId}:${pair.subjectId}`
            ),
            cbtExamCount: pair.examIds.length,
            cbtAllocatedMarks: pair.allocatedMarks,
            reconnectableCbtExamCount: pair.reconnectableCbtExamCount,
            externallyLinkedCbtExamCount: pair.externallyLinkedCbtExamCount,
            exceedsExaminationLimit: pair.allocatedMarks > 60,
          }))
          .sort((a, b) => a.classId - b.classId || a.subjectId - b.subjectId)

        const expectedPairs = expectedSnapshot.pairs
          .map((pair) => ({
            ...pair,
          }))
          .sort((a, b) => a.classId - b.classId || a.subjectId - b.subjectId)

        const countsMatch = Object.keys(actualCounts).every((key) => {
          const countKey = key as keyof typeof actualCounts

          return actualCounts[countKey] === expectedSnapshot.counts[countKey]
        })

        const pairsMatch =
          JSON.stringify(actualPairs) === JSON.stringify(expectedPairs)

        const pairCountMatches = pairList.length === expectedSnapshot.pairCount

        const componentCountMatches =
          pairList.length * template.components.length ===
          expectedSnapshot.newComponentCount

        if (
          !countsMatch ||
          !pairsMatch ||
          !pairCountMatches ||
          !componentCountMatches
        ) {
          throw new Error(
            "Data changed since the preview was generated. Nothing was reset. Refresh the page and carefully review the updated preview before trying again."
          )
        }

        // Delete compiled reports and dependent result records.
        await tx.termResult.deleteMany({
          where: {
            schoolId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
          },
        })

        // Manual scores are removed through the ManualExamScore cascade.
        await tx.manualExam.deleteMany({
          where: {
            schoolId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
          },
        })

        // CBT links are temporarily set to null by onDelete: SetNull.
        await tx.assessmentComponent.deleteMany({
          where: {
            schoolId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
          },
        })

        // Prepare all assessment components for a single bulk insert.
        const componentRows = pairList.flatMap((pair) =>
          template.components.map((component) => ({
            name: component.name,
            maxScore: component.maxScore,
            weightPercentage: component.weightPercentage,
            sortOrder: component.sortOrder,
            isActive: true,
            schoolId,
            classId: pair.classId,
            subjectId: pair.subjectId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
            templateComponentId: component.id,
          }))
        )

        const expectedComponentCount =
          pairList.length * template.components.length

        const createdCount = await tx.assessmentComponent.createMany({
          data: componentRows,
        })

        if (createdCount.count !== expectedComponentCount) {
          throw new Error(
            "Not all assessment components were created. The reset has been cancelled."
          )
        }

        // Retrieve generated IDs so CBT examinations can be reconnected.
        const createdComponents = await tx.assessmentComponent.findMany({
          where: {
            schoolId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
            templateComponentId: {
              in: template.components.map((component) => component.id),
            },
          },
          select: {
            id: true,
            classId: true,
            subjectId: true,
            templateComponentId: true,
          },
        })

        if (createdComponents.length !== expectedComponentCount) {
          throw new Error(
            "Unable to verify all newly created assessment components. The reset has been cancelled."
          )
        }

        const examinationTemplateComponent = template.components.find(
          (component) => component.code === "EXAMINATION"
        )

        if (!examinationTemplateComponent) {
          throw new Error("The active template has no Examination component.")
        }

        const examinationComponents = new Map<string, number>()

        for (const component of createdComponents) {
          if (
            component.templateComponentId === examinationTemplateComponent.id
          ) {
            examinationComponents.set(
              `${component.classId}:${component.subjectId}`,
              component.id
            )
          }
        }

        if (examinationComponents.size !== pairList.length) {
          throw new Error(
            "Unable to verify the Examination component for every class-subject pair."
          )
        } // Reconnect the same CBT examinations. No CBT exam, question,
        // attempt, answer, Result or ResultDetail is deleted or modified.
        let reconnectedCbtExams = 0

        for (const pair of pairList) {
          if (pair.examIds.length === 0) continue

          const examinationComponentId = examinationComponents.get(
            `${pair.classId}:${pair.subjectId}`
          )

          if (!examinationComponentId) {
            throw new Error(
              `Unable to create the Examination component for ${pair.className} — ${pair.subjectName}.`
            )
          }

          const updated = await tx.exam.updateMany({
            where: {
              id: { in: pair.examIds },
              class: { schoolId },
              subject: { schoolId },
              session: currentSession.name,
              term: currentTerm.name,
            },
            data: {
              assessmentComponentId: examinationComponentId,
            },
          })

          if (updated.count !== pair.examIds.length) {
            throw new Error(
              `CBT examination records changed during reset for ${pair.className} — ${pair.subjectName}.`
            )
          }

          reconnectedCbtExams += updated.count
        }

        if (reconnectedCbtExams !== cbtExams.length) {
          throw new Error(
            "Not every CBT examination was reconnected. The reset has been cancelled."
          )
        }

        await tx.auditLog.create({
          data: {
            userId,
            schoolId,
            actorName: session.user.name ?? "School Administrator",
            actorRole: "SCHOOL_ADMIN",
            action: "RESET",
            entity: "TERM_ASSESSMENT",
            entityId: `${currentSession.id}-${currentTerm.id}`,
            description:
              `Reset term assessments for ${currentSession.name}, ` +
              `${currentTerm.name}. Applied the active template to ` +
              `${pairList.length} class-subject pairs and reconnected ` +
              `${reconnectedCbtExams} existing CBT examinations.`,
            metadata: {
              sessionId: currentSession.id,
              sessionName: currentSession.name,
              termId: currentTerm.id,
              termName: currentTerm.name,
              deletedAssessmentComponents: assessmentComponentCount,
              deletedManualExams: manualExamCount,
              deletedManualScores: manualScoreCount,
              deletedCompiledReports: compiledReportCount,
              createdAssessmentComponents:
                pairList.length * template.components.length,
              classSubjectPairCount: pairList.length,
              reconnectedCbtExams,
              preservedCbtExamIds: cbtExams.map((exam) => exam.id),
              pairs: pairList.map((pair) => ({
                classId: pair.classId,
                subjectId: pair.subjectId,
                className: pair.className,
                subjectName: pair.subjectName,
                cbtExamCount: pair.examIds.length,
                cbtAllocatedMarks: pair.allocatedMarks,
              })),
            },
          },
        })

        return {
          success: true,
          pairCount: pairList.length,
          createdComponents: pairList.length * template.components.length,
          deletedAssessmentComponents: assessmentComponentCount,
          deletedManualExams: manualExamCount,
          deletedManualScores: manualScoreCount,
          deletedCompiledReports: compiledReportCount,
          reconnectedCbtExams,
          message:
            `Reset completed. The new template was applied to ${pairList.length} ` +
            `class-subject pairs. ${reconnectedCbtExams} CBT examinations were reconnected.`,
        }
      },
      {
        isolationLevel: "Serializable",
        maxWait: 30_000,
        timeout: 120_000,
      }
    )

    if (result.success) {
      revalidatePath("/dashboard/assessment-components")
      revalidatePath("/dashboard/results")
      revalidatePath("/dashboard/results/manual-score-entry")
    }

    return result
  } catch (error) {
    console.error("resetCurrentTermAssessments:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to reset term assessments. No changes were committed.",
    }
  }
}

export async function migrateAssessmentComponentsToObjectiveTheory() {
  const session = await auth()

  if (
    !session?.user ||
    session.user.role !== "SCHOOL_ADMIN" ||
    !session.user.schoolId
  ) {
    return {
      success: false,
      message: "Only a school administrator can perform this migration.",
    }
  }

  const schoolId = session.user.schoolId
  const userId = Number(session.user.id)

  if (!Number.isInteger(userId) || userId <= 0) {
    return {
      success: false,
      message: "Unable to verify the administrator account.",
    }
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const [currentSession, currentTerm, template] = await Promise.all([
          tx.academicSession.findFirst({
            where: { schoolId, isCurrent: true },
          }),
          tx.academicTerm.findFirst({
            where: {
              schoolId,
              isCurrent: true,
              session: { isCurrent: true },
            },
          }),
          tx.assessmentTemplate.findFirst({
            where: { schoolId, isActive: true },
            include: {
              components: true,
            },
            orderBy: { version: "desc" },
          }),
        ])

        if (!currentSession || !currentTerm) {
          throw new Error("The current academic session and term are required.")
        }

        if (currentTerm.sessionId !== currentSession.id) {
          throw new Error(
            "The current term does not belong to the current session."
          )
        }

        if (!template) {
          throw new Error("No active assessment template was found.")
        }

        const expectedTemplate = [
          { code: "FIRST_TEST", name: "1st Test", max: 10, weight: 10 },
          { code: "SECOND_TEST", name: "2nd Test", max: 15, weight: 15 },
          { code: "ASSIGNMENT", name: "Assignment", max: 5, weight: 5 },
          {
            code: "CLASS_ACTIVITIES",
            name: "Class Activities",
            max: 10,
            weight: 10,
          },
          { code: "Obj", name: "Objective", max: 20, weight: 20 },
          { code: "Theory", name: "Theory", max: 40, weight: 40 },
        ]

        if (
          template.components.length !== expectedTemplate.length ||
          expectedTemplate.some((expected) => {
            const actual = template.components.find(
              (component) => component.code === expected.code
            )

            return (
              !actual ||
              actual.name !== expected.name ||
              Number(actual.maxScore) !== expected.max ||
              Number(actual.weightPercentage) !== expected.weight
            )
          })
        ) {
          throw new Error(
            "The active template does not match the approved six-component structure."
          )
        }

        const objectiveTemplate = template.components.find(
          (component) => component.code === "Obj"
        )

        const theoryTemplate = template.components.find(
          (component) => component.code === "Theory"
        )

        if (!objectiveTemplate || !theoryTemplate) {
          throw new Error(
            "Objective or Theory template configuration is missing."
          )
        }

        const oldComponents = await tx.assessmentComponent.findMany({
          where: {
            schoolId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
            name: "Examination",
          },
          select: {
            id: true,
            classId: true,
            subjectId: true,
            templateComponentId: true,
            maxScore: true,
            weightPercentage: true,
            isActive: true,
          },
        })

        if (oldComponents.length !== 77) {
          throw new Error(
            `Expected 77 existing Examination components, but found ${oldComponents.length}. No changes were made.`
          )
        }

        const pairKeys = new Set(
          oldComponents.map(
            (component) => `${component.classId}:${component.subjectId}`
          )
        )

        if (pairKeys.size !== 77) {
          throw new Error(
            "The existing Examination components do not represent 77 unique class-subject pairs."
          )
        }

        if (
          oldComponents.some(
            (component) =>
              component.templateComponentId !== objectiveTemplate.id ||
              Number(component.maxScore) !== 60 ||
              Number(component.weightPercentage) !== 60 ||
              !component.isActive
          )
        ) {
          throw new Error(
            "Some existing Examination components differ from the verified configuration. Migration cancelled."
          )
        }

        const componentIds = oldComponents.map((component) => component.id)

        const [manualExamCount, savedResultCount, linkedExams] =
          await Promise.all([
            tx.manualExam.count({
              where: {
                assessmentComponentId: { in: componentIds },
              },
            }),
            tx.termComponentResult.count({
              where: {
                assessmentComponentId: { in: componentIds },
              },
            }),
            tx.exam.findMany({
              where: {
                assessmentComponentId: { in: componentIds },
              },
              include: {
                questions: {
                  select: {
                    questionType: true,
                  },
                },
              },
            }),
          ])

        if (manualExamCount !== 0 || savedResultCount !== 0) {
          throw new Error(
            "Manual examinations or saved component results now exist. This migration requires a fresh review."
          )
        }

        if (linkedExams.length !== 66) {
          throw new Error(
            `Expected 66 linked CBT examinations, but found ${linkedExams.length}. Migration cancelled for safety.`
          )
        }

        const componentById = new Map(
          oldComponents.map((component) => [component.id, component])
        )

        for (const exam of linkedExams) {
          const component = componentById.get(exam.assessmentComponentId!)

          if (
            !component ||
            component.classId !== exam.classId ||
            component.subjectId !== exam.subjectId
          ) {
            throw new Error(
              `CBT examination ${exam.id} is linked to an unexpected component.`
            )
          }

          if (
            exam.questions.length === 0 ||
            exam.questions.some(
              (question) => question.questionType !== "OBJECTIVE"
            )
          ) {
            throw new Error(
              `CBT examination ${exam.id} contains missing or non-objective questions. Migration cancelled.`
            )
          }
        }

        const pairConditions = oldComponents.map((component) => ({
          classId: component.classId,
          subjectId: component.subjectId,
        }))

        const existingConflicts = await tx.assessmentComponent.findMany({
          where: {
            schoolId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
            OR: pairConditions,
            name: { in: ["Objective", "Theory"] },
          },
          select: {
            id: true,
            classId: true,
            subjectId: true,
            name: true,
          },
        })

        if (existingConflicts.length > 0) {
          throw new Error(
            "Objective or Theory components already exist for one or more class-subject pairs. Migration cancelled."
          )
        }

        const updated = await tx.assessmentComponent.updateMany({
          where: {
            id: { in: componentIds },
            schoolId,
            sessionId: currentSession.id,
            termId: currentTerm.id,
            name: "Examination",
          },
          data: {
            name: "Objective",
            maxScore: 20,
            weightPercentage: 20,
            sortOrder: 5,
            templateComponentId: objectiveTemplate.id,
          },
        })

        if (updated.count !== 77) {
          throw new Error(
            `Expected to update 77 Objective components, but updated ${updated.count}.`
          )
        }

        const theoryRows = oldComponents.map((component) => ({
          name: "Theory",
          maxScore: 40,
          weightPercentage: 40,
          sortOrder: 6,
          isActive: true,
          schoolId,
          classId: component.classId,
          subjectId: component.subjectId,
          sessionId: currentSession.id,
          termId: currentTerm.id,
          templateComponentId: theoryTemplate.id,
        }))

        const created = await tx.assessmentComponent.createMany({
          data: theoryRows,
        })

        if (created.count !== 77) {
          throw new Error(
            `Expected to create 77 Theory components, but created ${created.count}.`
          )
        }

        await tx.auditLog.create({
          data: {
            userId,
            schoolId,
            actorName: session.user.name ?? "School Administrator",
            actorRole: "SCHOOL_ADMIN",
            action: "MIGRATE",
            entity: "TERM_ASSESSMENT_COMPONENTS",
            entityId: `${currentSession.id}-${currentTerm.id}`,
            description:
              `Migrated the ${currentTerm.name} assessment structure for ${currentSession.name}. ` +
              "Converted 77 existing Examination components into Objective components and created 77 Theory components. " +
              "Existing CBT examination links were preserved.",
            metadata: {
              sessionId: currentSession.id,
              sessionName: currentSession.name,
              termId: currentTerm.id,
              termName: currentTerm.name,
              convertedObjectiveComponents: updated.count,
              createdTheoryComponents: created.count,
              preservedCbtExams: linkedExams.length,
              preservedCbtExamIds: linkedExams.map((exam) => exam.id),
              preservedComponentIds: componentIds,
            },
          },
        })

        return {
          success: true,
          updatedComponents: updated.count,
          createdComponents: created.count,
          preservedCbtExams: linkedExams.length,
          message:
            "Assessment migration completed. Existing Objective component IDs and CBT examination links were preserved.",
        }
      },
      {
        isolationLevel: "Serializable",
        maxWait: 30_000,
        timeout: 120_000,
      }
    )

    if (result.success) {
      revalidatePath("/dashboard/assessment-components")
      revalidatePath("/dashboard/results")
      revalidatePath("/dashboard/results/manual-score-entry")
    }

    return result
  } catch (error) {
    console.error("migrateAssessmentComponentsToObjectiveTheory:", error)

    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "Assessment migration failed. No changes were committed.",
    }
  }
}
