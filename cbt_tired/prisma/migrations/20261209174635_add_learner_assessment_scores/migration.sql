-- CreateTable
CREATE TABLE "LearnerAssessmentScore" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "classId" INTEGER NOT NULL,
    "subjectId" INTEGER NOT NULL,
    "sessionId" INTEGER NOT NULL,
    "termId" INTEGER NOT NULL,
    "assessmentComponentId" INTEGER NOT NULL,
    "score" DECIMAL(8,2) NOT NULL,
    "enteredById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearnerAssessmentScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LearnerAssessmentScore_schoolId_classId_subjectId_sessionId_idx" ON "LearnerAssessmentScore"("schoolId", "classId", "subjectId", "sessionId", "termId");

-- CreateIndex
CREATE INDEX "LearnerAssessmentScore_studentId_idx" ON "LearnerAssessmentScore"("studentId");

-- CreateIndex
CREATE INDEX "LearnerAssessmentScore_assessmentComponentId_idx" ON "LearnerAssessmentScore"("assessmentComponentId");

-- CreateIndex
CREATE INDEX "LearnerAssessmentScore_enteredById_idx" ON "LearnerAssessmentScore"("enteredById");

-- CreateIndex
CREATE UNIQUE INDEX "LearnerAssessmentScore_studentId_assessmentComponentId_key" ON "LearnerAssessmentScore"("studentId", "assessmentComponentId");

-- AddForeignKey
ALTER TABLE "LearnerAssessmentScore" ADD CONSTRAINT "LearnerAssessmentScore_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "school"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerAssessmentScore" ADD CONSTRAINT "LearnerAssessmentScore_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerAssessmentScore" ADD CONSTRAINT "LearnerAssessmentScore_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerAssessmentScore" ADD CONSTRAINT "LearnerAssessmentScore_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerAssessmentScore" ADD CONSTRAINT "LearnerAssessmentScore_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerAssessmentScore" ADD CONSTRAINT "LearnerAssessmentScore_termId_fkey" FOREIGN KEY ("termId") REFERENCES "AcademicTerm"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerAssessmentScore" ADD CONSTRAINT "LearnerAssessmentScore_assessmentComponentId_fkey" FOREIGN KEY ("assessmentComponentId") REFERENCES "AssessmentComponent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearnerAssessmentScore" ADD CONSTRAINT "LearnerAssessmentScore_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
