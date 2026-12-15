-- Preserve existing attempt rows while allowing a controlled sequence of retakes.
ALTER TYPE "AttemptStatus" ADD VALUE 'ABANDONED';

ALTER TABLE "ExamAttempt"
ADD COLUMN "attemptNumber" INTEGER NOT NULL DEFAULT 1;

DROP INDEX "ExamAttempt_studentId_examId_key";

CREATE UNIQUE INDEX "ExamAttempt_studentId_examId_attemptNumber_key"
ON "ExamAttempt"("studentId", "examId", "attemptNumber");

CREATE INDEX "ExamAttempt_studentId_examId_status_idx"
ON "ExamAttempt"("studentId", "examId", "status");
