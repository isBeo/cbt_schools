import type {
  ObjectiveExamMode as PrismaObjectiveExamMode,
} from "@/lib/generated/prisma/client"

/**
 * The assessment mode stored by SubjectAssessmentConfiguration.
 *
 * Reuse the generated Prisma enum so the application type cannot drift
 * from the database enum.
 */
export type ObjectiveExamMode = PrismaObjectiveExamMode

/**
 * A configuration narrowed by its objective mode.
 *
 * CUSTOM deliberately keeps its additional settings configurable because
 * custom subjects may use CBT, manual Objective entry, or no Objective.
 */
export type AssessmentConfiguration =
  | {
      objectiveExamMode: "CBT"
      usesCbtObjective: true
      hasTheory: boolean
    }
  | {
      objectiveExamMode: "MANUAL"
      usesCbtObjective: false
      hasTheory: boolean
    }
  | {
      objectiveExamMode: "NONE"
      usesCbtObjective: false
      hasTheory: boolean
    }
  | {
      objectiveExamMode: "CUSTOM"
      usesCbtObjective: boolean
      hasTheory: boolean
    }

/**
 * The resolved source for a learner's Objective score.
 *
 * CBT supports the existing per-learner manual fallback only when no
 * submitted CBT result exists. MANUAL uses LearnerAssessmentScore.
 * NONE excludes Objective entirely.
 */
export type ObjectiveAssessmentResolution =
  | {
      mode: "CBT"
      source: "CBT_RESULT"
      manualFallbackAllowed: true
    }
  | {
      mode: "MANUAL"
      source: "LEARNER_ASSESSMENT_SCORE"
      manualFallbackAllowed: false
    }
  | {
      mode: "NONE"
      source: "EXCLUDED"
      manualFallbackAllowed: false
    }
  | {
      mode: "CUSTOM"
      source: "CBT_RESULT"
      manualFallbackAllowed: true
    }
  | {
      mode: "CUSTOM"
      source: "LEARNER_ASSESSMENT_SCORE"
      manualFallbackAllowed: false
    }
  | {
      mode: "CUSTOM"
      source: "EXCLUDED"
      manualFallbackAllowed: false
    }
