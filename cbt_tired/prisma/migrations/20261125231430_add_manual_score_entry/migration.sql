-- CreateEnum
CREATE TYPE "ManualExamStatus" AS ENUM ('DRAFT', 'FINALIZED');

-- CreateTable
CREATE TABLE "ManualExam" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "totalMarks" INTEGER NOT NULL,
    "status" "ManualExamStatus" NOT NULL DEFAULT 'DRAFT',
    "schoolId" INTEGER NOT NULL,
    "classId" INTEGER NOT NULL,
    "subjectId" INTEGER NOT NULL,
    "sessionId" INTEGER NOT NULL,
    "termId" INTEGER NOT NULL,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManualExam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ManualExamScore" (
    "id" SERIAL NOT NULL,
    "manualExamId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "score" DECIMAL(65,30) NOT NULL,
    "enteredById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManualExamScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ManualExam_schoolId_sessionId_termId_idx" ON "ManualExam"("schoolId", "sessionId", "termId");

-- CreateIndex
CREATE INDEX "ManualExam_classId_subjectId_idx" ON "ManualExam"("classId", "subjectId");

-- CreateIndex
CREATE INDEX "ManualExam_createdById_idx" ON "ManualExam"("createdById");

-- CreateIndex
CREATE INDEX "ManualExamScore_studentId_idx" ON "ManualExamScore"("studentId");

-- CreateIndex
CREATE INDEX "ManualExamScore_enteredById_idx" ON "ManualExamScore"("enteredById");

-- CreateIndex
CREATE UNIQUE INDEX "ManualExamScore_manualExamId_studentId_key" ON "ManualExamScore"("manualExamId", "studentId");

-- AddForeignKey
ALTER TABLE "ManualExam" ADD CONSTRAINT "ManualExam_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "school"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualExam" ADD CONSTRAINT "ManualExam_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualExam" ADD CONSTRAINT "ManualExam_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualExam" ADD CONSTRAINT "ManualExam_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AcademicSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualExam" ADD CONSTRAINT "ManualExam_termId_fkey" FOREIGN KEY ("termId") REFERENCES "AcademicTerm"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualExam" ADD CONSTRAINT "ManualExam_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualExamScore" ADD CONSTRAINT "ManualExamScore_manualExamId_fkey" FOREIGN KEY ("manualExamId") REFERENCES "ManualExam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualExamScore" ADD CONSTRAINT "ManualExamScore_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ManualExamScore" ADD CONSTRAINT "ManualExamScore_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
