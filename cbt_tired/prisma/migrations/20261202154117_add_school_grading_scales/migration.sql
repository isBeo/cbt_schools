-- CreateTable
CREATE TABLE "GradingScale" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "grade" TEXT NOT NULL,
    "minPercentage" DECIMAL(5,2) NOT NULL,
    "maxPercentage" DECIMAL(5,2) NOT NULL,
    "remark" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GradingScale_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GradingScale_schoolId_sortOrder_idx" ON "GradingScale"("schoolId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "GradingScale_schoolId_grade_key" ON "GradingScale"("schoolId", "grade");

-- AddForeignKey
ALTER TABLE "GradingScale" ADD CONSTRAINT "GradingScale_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "school"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed the default grading scale for all existing schools
INSERT INTO "GradingScale"
    ("schoolId", "grade", "minPercentage", "maxPercentage", "remark", "sortOrder", "updatedAt")
SELECT
    s."id",
    g."grade",
    g."minPercentage",
    g."maxPercentage",
    g."remark",
    g."sortOrder",
    CURRENT_TIMESTAMP
FROM "school" s
CROSS JOIN (
    VALUES
        ('A', 80.00, 100.00, 'Excellent', 1),
        ('B', 70.00, 79.99, 'Very Good', 2),
        ('C', 60.00, 69.99, 'Good', 3),
        ('D', 50.00, 59.99, 'Pass', 4),
        ('E', 40.00, 49.99, 'Fair', 5),
        ('F', 0.00, 39.99, 'Fail', 6)
) AS g("grade", "minPercentage", "maxPercentage", "remark", "sortOrder");
