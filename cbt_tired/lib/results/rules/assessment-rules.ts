import type {
  AssessmentConfiguration,
  ObjectiveAssessmentResolution,
} from "@/lib/results/types"

/**
 * Resolve the Objective score source from the saved assessment configuration.
 *
 * For CUSTOM subjects, the active Objective component and
 * usesCbtObjective determine whether Objective is excluded, sourced from CBT,
 * or entered manually.
 */
export function resolveObjectiveAssessment(
  configuration: AssessmentConfiguration,
  objectiveComponentActive: boolean
): ObjectiveAssessmentResolution {
  switch (configuration.objectiveExamMode) {
    case "CBT":
      return {
        mode: "CBT",
        source: "CBT_RESULT",
        manualFallbackAllowed: true,
      }

    case "MANUAL":
      return {
        mode: "MANUAL",
        source: "LEARNER_ASSESSMENT_SCORE",
        manualFallbackAllowed: false,
      }

    case "NONE":
      return {
        mode: "NONE",
        source: "EXCLUDED",
        manualFallbackAllowed: false,
      }

    case "CUSTOM":
      if (!objectiveComponentActive) {
        return {
          mode: "CUSTOM",
          source: "EXCLUDED",
          manualFallbackAllowed: false,
        }
      }

      if (configuration.usesCbtObjective) {
        return {
          mode: "CUSTOM",
          source: "CBT_RESULT",
          manualFallbackAllowed: true,
        }
      }

      return {
        mode: "CUSTOM",
        source: "LEARNER_ASSESSMENT_SCORE",
        manualFallbackAllowed: false,
      }

    default: {
      const exhaustiveCheck: never = configuration
      return exhaustiveCheck
    }
  }
}
