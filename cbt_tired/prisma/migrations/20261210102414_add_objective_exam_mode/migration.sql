-- CreateEnum
CREATE TYPE "ObjectiveExamMode" AS ENUM ('CBT', 'MANUAL', 'NONE');

-- Add the new mode, preserving the existing default as MANUAL.
ALTER TABLE "SubjectAssessmentConfiguration"
ADD COLUMN "objectiveExamMode" "ObjectiveExamMode" NOT NULL DEFAULT 'MANUAL';

-- Preserve existing CBT configuration.
UPDATE "SubjectAssessmentConfiguration"
SET "objectiveExamMode" = 'CBT'
WHERE "usesCbtObjective" = true;