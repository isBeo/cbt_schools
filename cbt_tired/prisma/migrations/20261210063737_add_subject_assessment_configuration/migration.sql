-- CreateTable
CREATE TABLE "SubjectAssessmentConfiguration" (
    "id" SERIAL NOT NULL,
    "hasTheory" BOOLEAN NOT NULL DEFAULT true,
    "schoolId" INTEGER NOT NULL,
    "classId" INTEGER NOT NULL,
    "subjectId" INTEGER NOT NULL,
    "sessionId" INTEGER NOT NULL,
    "termId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubjectAssessmentConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubjectAssessmentConfiguration_schoolId_sessionId_termId_idx" ON "SubjectAssessmentConfiguration"("schoolId", "sessionId", "termId");

-- CreateIndex
CREATE INDEX "SubjectAssessmentConfiguration_classId_subjectId_idx" ON "SubjectAssessmentConfiguration"("classId", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "SubjectAssessmentConfiguration_schoolId_classId_subjectId_s_key" ON "SubjectAssessmentConfiguration"("schoolId", "classId", "subjectId", "sessionId", "termId");

-- AddForeignKey
ALTER TABLE "SubjectAssessmentConfiguration" ADD CONSTRAINT "SubjectAssessmentConfiguration_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "school"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectAssessmentConfiguration" ADD CONSTRAINT "SubjectAssessmentConfiguration_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectAssessmentConfiguration" ADD CONSTRAINT "SubjectAssessmentConfiguration_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectAssessmentConfiguration" ADD CONSTRAINT "SubjectAssessmentConfiguration_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectAssessmentConfiguration" ADD CONSTRAINT "SubjectAssessmentConfiguration_termId_fkey" FOREIGN KEY ("termId") REFERENCES "AcademicTerm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
