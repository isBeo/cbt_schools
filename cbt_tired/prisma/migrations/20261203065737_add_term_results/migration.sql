-- CreateEnum
CREATE TYPE "TermResultStatus" AS ENUM ('DRAFT', 'FINALIZED');

-- CreateTable
CREATE TABLE "TermResult" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "classId" INTEGER NOT NULL,
    "sessionId" INTEGER NOT NULL,
    "termId" INTEGER NOT NULL,
    "totalScore" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "totalPossible" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "averagePercentage" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "position" INTEGER,
    "classPopulation" INTEGER NOT NULL DEFAULT 0,
    "status" "TermResultStatus" NOT NULL DEFAULT 'DRAFT',
    "calculatedAt" TIMESTAMP(3),
    "finalizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TermResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TermSubjectResult" (
    "id" SERIAL NOT NULL,
    "termResultId" INTEGER NOT NULL,
    "subjectId" INTEGER NOT NULL,
    "totalScore" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "percentage" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "grade" TEXT NOT NULL,
    "remark" TEXT NOT NULL,
    "highestScore" DECIMAL(10,2),
    "lowestScore" DECIMAL(10,2),
    "classAverage" DECIMAL(10,2),
    "position" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TermSubjectResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TermComponentResult" (
    "id" SERIAL NOT NULL,
    "termSubjectResultId" INTEGER NOT NULL,
    "assessmentComponentId" INTEGER,
    "componentName" TEXT NOT NULL,
    "maxScore" DECIMAL(8,2) NOT NULL,
    "weightPercentage" DECIMAL(5,2) NOT NULL,
    "earnedMarks" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "allocatedMarks" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "normalizedScore" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "weightedScore" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TermComponentResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TermResult_schoolId_sessionId_termId_classId_idx" ON "TermResult"("schoolId", "sessionId", "termId", "classId");

-- CreateIndex
CREATE INDEX "TermResult_studentId_idx" ON "TermResult"("studentId");

-- CreateIndex
CREATE INDEX "TermResult_status_idx" ON "TermResult"("status");

-- CreateIndex
CREATE UNIQUE INDEX "TermResult_studentId_sessionId_termId_key" ON "TermResult"("studentId", "sessionId", "termId");

-- CreateIndex
CREATE INDEX "TermSubjectResult_subjectId_idx" ON "TermSubjectResult"("subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "TermSubjectResult_termResultId_subjectId_key" ON "TermSubjectResult"("termResultId", "subjectId");

-- CreateIndex
CREATE INDEX "TermComponentResult_assessmentComponentId_idx" ON "TermComponentResult"("assessmentComponentId");

-- CreateIndex
CREATE UNIQUE INDEX "TermComponentResult_termSubjectResultId_assessmentComponent_key" ON "TermComponentResult"("termSubjectResultId", "assessmentComponentId");

-- AddForeignKey
ALTER TABLE "TermResult" ADD CONSTRAINT "TermResult_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "school"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermResult" ADD CONSTRAINT "TermResult_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermResult" ADD CONSTRAINT "TermResult_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermResult" ADD CONSTRAINT "TermResult_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermResult" ADD CONSTRAINT "TermResult_termId_fkey" FOREIGN KEY ("termId") REFERENCES "AcademicTerm"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermSubjectResult" ADD CONSTRAINT "TermSubjectResult_termResultId_fkey" FOREIGN KEY ("termResultId") REFERENCES "TermResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermSubjectResult" ADD CONSTRAINT "TermSubjectResult_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermComponentResult" ADD CONSTRAINT "TermComponentResult_termSubjectResultId_fkey" FOREIGN KEY ("termSubjectResultId") REFERENCES "TermSubjectResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermComponentResult" ADD CONSTRAINT "TermComponentResult_assessmentComponentId_fkey" FOREIGN KEY ("assessmentComponentId") REFERENCES "AssessmentComponent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
