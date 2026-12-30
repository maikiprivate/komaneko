-- 駒塾の飛び級テスト（docs/designs/lesson-skip.md）
-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "skip_test_enabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "skip_test_problems" (
    "id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "sfen" TEXT NOT NULL,
    "player_turn" TEXT NOT NULL DEFAULT 'black',
    "move_tree" JSONB NOT NULL,
    "instruction" TEXT NOT NULL DEFAULT '',
    "pattern_id" TEXT NOT NULL DEFAULT '',
    "difficulty" INTEGER NOT NULL DEFAULT 2,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "skip_test_problems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skip_test_attempts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "problem_ids" JSONB NOT NULL,
    "answers" JSONB NOT NULL DEFAULT '[]',
    "answered_count" INTEGER NOT NULL DEFAULT 0,
    "correct_count" INTEGER NOT NULL DEFAULT 0,
    "hearts_consumed" INTEGER NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "learning_record_id" TEXT,

    CONSTRAINT "skip_test_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_skip_unlocks" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "attempt_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_skip_unlocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "skip_test_problems_course_id_idx" ON "skip_test_problems"("course_id");

-- CreateIndex
CREATE UNIQUE INDEX "skip_test_problems_course_id_sfen_key" ON "skip_test_problems"("course_id", "sfen");

-- CreateIndex
CREATE UNIQUE INDEX "skip_test_attempts_learning_record_id_key" ON "skip_test_attempts"("learning_record_id");

-- CreateIndex
CREATE INDEX "skip_test_attempts_started_at_idx" ON "skip_test_attempts"("started_at");

-- CreateIndex
CREATE INDEX "skip_test_attempts_course_id_started_at_idx" ON "skip_test_attempts"("course_id", "started_at");

-- CreateIndex
CREATE INDEX "skip_test_attempts_status_started_at_idx" ON "skip_test_attempts"("status", "started_at");

-- CreateIndex
CREATE UNIQUE INDEX "skip_test_attempts_user_id_course_id_date_key" ON "skip_test_attempts"("user_id", "course_id", "date");

-- CreateIndex
CREATE INDEX "lesson_skip_unlocks_course_id_idx" ON "lesson_skip_unlocks"("course_id");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_skip_unlocks_user_id_course_id_key" ON "lesson_skip_unlocks"("user_id", "course_id");

-- AddForeignKey
ALTER TABLE "skip_test_problems" ADD CONSTRAINT "skip_test_problems_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skip_test_attempts" ADD CONSTRAINT "skip_test_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skip_test_attempts" ADD CONSTRAINT "skip_test_attempts_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "skip_test_attempts" ADD CONSTRAINT "skip_test_attempts_learning_record_id_fkey" FOREIGN KEY ("learning_record_id") REFERENCES "learning_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_skip_unlocks" ADD CONSTRAINT "lesson_skip_unlocks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_skip_unlocks" ADD CONSTRAINT "lesson_skip_unlocks_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- 公開時の対象: 入門 第1〜3章（駒とルール・王手と詰み・損をしない）。あとで管理画面の「飛び級」で切り替える
UPDATE "courses" SET "skip_test_enabled" = true WHERE "title" IN ('駒とルール', '王手と詰み', '損をしない');
