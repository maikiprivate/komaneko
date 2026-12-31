-- AlterTable: 最後に使った時刻（データは消さない）
ALTER TABLE "users" ADD COLUMN "last_active_at" TIMESTAMP(3);

-- いまある記録から埋める（登録・ログイン・学習記録・飛び級・ご意見のうち、いちばん新しいもの）
UPDATE "users" AS u
SET "last_active_at" = GREATEST(
  u."created_at",
  (SELECT MAX(s."created_at") FROM "sessions" AS s WHERE s."user_id" = u."id"),
  (SELECT MAX(lr."created_at") FROM "learning_records" AS lr WHERE lr."user_id" = u."id"),
  (SELECT MAX(sa."started_at") FROM "skip_test_attempts" AS sa WHERE sa."user_id" = u."id"),
  (SELECT MAX(f."created_at") FROM "feedbacks" AS f WHERE f."user_id" = u."id")
);

-- CreateIndex
CREATE INDEX "users_created_at_idx" ON "users"("created_at");

-- CreateIndex
CREATE INDEX "users_last_active_at_idx" ON "users"("last_active_at");

-- CreateIndex
CREATE INDEX "learning_records_content_type_completed_date_idx" ON "learning_records"("content_type", "completed_date");
