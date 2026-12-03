-- AlterTable
ALTER TABLE "Exam" ADD COLUMN     "assessmentComponentId" INTEGER;

-- AlterTable
ALTER TABLE "ManualExam" ADD COLUMN     "assessmentComponentId" INTEGER;

-- CreateTable
CREATE TABLE "AssessmentComponent" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "maxScore" DECIMAL(8,2) NOT NULL,
    "weightPercentage" DECIMAL(5,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "schoolId" INTEGER NOT NULL,
    "classId" INTEGER NOT NULL,
    "subjectId" INTEGER NOT NULL,
    "sessionId" INTEGER NOT NULL,
    "termId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssessmentComponent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssessmentComponent_schoolId_sessionId_termId_idx" ON "AssessmentComponent"("schoolId", "sessionId", "termId");

-- CreateIndex
CREATE INDEX "AssessmentComponent_classId_subjectId_idx" ON "AssessmentComponent"("classId", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentComponent_schoolId_classId_subjectId_sessionId_te_key" ON "AssessmentComponent"("schoolId", "classId", "subjectId", "sessionId", "termId", "name");

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_assessmentComponentId_fkey" FOREIGN KEY ("assessmentComponentId") REFERENCES "AssessmentComponent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentComponent" ADD CONSTRAINT "AssessmentComponent_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "school"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentComponent" ADD CONSTRAINT "AssessmentComponent_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentComponent" ADD CONSTRAINT "AssessmentComponent_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentComponent" ADD CONSTRAINT "AssessmentComponent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentComponent" ADD CONSTRAINT "AssessmentComponent_termId_fkey" FOREIGN KEY ("termId") REFERENCES "AcademicTerm"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualExam" ADD CONSTRAINT "ManualExam_assessmentComponentId_fkey" FOREIGN KEY ("assessmentComponentId") REFERENCES "AssessmentComponent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
