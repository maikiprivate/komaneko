
-- CreateTable
CREATE TABLE "daily_problem_records" (
    "id" TEXT NOT NULL,
    "learning_record_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "daily_problem_id" TEXT NOT NULL,
    "is_correct" BOOLEAN NOT NULL,

    CONSTRAINT "daily_problem_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_problems" (
    "id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "tsumeshogi_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_problems_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "daily_problem_records_learning_record_id_key" ON "daily_problem_records"("learning_record_id");

-- CreateIndex
CREATE INDEX "daily_problem_records_daily_problem_id_idx" ON "daily_problem_records"("daily_problem_id");

-- CreateIndex
CREATE UNIQUE INDEX "daily_problem_records_user_id_daily_problem_id_key" ON "daily_problem_records"("user_id", "daily_problem_id");

-- CreateIndex
CREATE UNIQUE INDEX "daily_problems_date_key" ON "daily_problems"("date");

-- CreateIndex
CREATE INDEX "daily_problems_tsumeshogi_id_idx" ON "daily_problems"("tsumeshogi_id");

-- AddForeignKey
ALTER TABLE "daily_problem_records" ADD CONSTRAINT "daily_problem_records_learning_record_id_fkey" FOREIGN KEY ("learning_record_id") REFERENCES "learning_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_problem_records" ADD CONSTRAINT "daily_problem_records_daily_problem_id_fkey" FOREIGN KEY ("daily_problem_id") REFERENCES "daily_problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_problems" ADD CONSTRAINT "daily_problems_tsumeshogi_id_fkey" FOREIGN KEY ("tsumeshogi_id") REFERENCES "tsumeshogis"("id") ON DELETE CASCADE ON UPDATE CASCADE;
