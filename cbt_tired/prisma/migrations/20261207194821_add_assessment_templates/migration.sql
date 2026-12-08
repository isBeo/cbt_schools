-- AlterTable
ALTER TABLE "AssessmentComponent" ADD COLUMN     "templateComponentId" INTEGER;

-- CreateTable
CREATE TABLE "AssessmentTemplate" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Default Assessment',
    "version" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "schoolId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssessmentTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentTemplateComponent" (
    "id" SERIAL NOT NULL,
    "templateId" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "maxScore" DECIMAL(8,2) NOT NULL,
    "weightPercentage" DECIMAL(5,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AssessmentTemplateComponent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssessmentTemplate_schoolId_isActive_idx" ON "AssessmentTemplate"("schoolId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentTemplate_schoolId_version_key" ON "AssessmentTemplate"("schoolId", "version");

-- CreateIndex
CREATE INDEX "AssessmentTemplateComponent_templateId_idx" ON "AssessmentTemplateComponent"("templateId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentTemplateComponent_templateId_code_key" ON "AssessmentTemplateComponent"("templateId", "code");

-- CreateIndex
CREATE INDEX "AssessmentComponent_templateComponentId_idx" ON "AssessmentComponent"("templateComponentId");

-- AddForeignKey
ALTER TABLE "AssessmentComponent" ADD CONSTRAINT "AssessmentComponent_templateComponentId_fkey" FOREIGN KEY ("templateComponentId") REFERENCES "AssessmentTemplateComponent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentTemplate" ADD CONSTRAINT "AssessmentTemplate_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "school"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentTemplateComponent" ADD CONSTRAINT "AssessmentTemplateComponent_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "AssessmentTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
