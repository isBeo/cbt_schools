ALTER TABLE "Exam"
ADD COLUMN "replacedByExamId" INTEGER;

CREATE UNIQUE INDEX "Exam_replacedByExamId_key"
ON "Exam"("replacedByExamId");

ALTER TABLE "Exam"
ADD CONSTRAINT "Exam_replacedByExamId_fkey"
FOREIGN KEY ("replacedByExamId")
REFERENCES "Exam"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;
