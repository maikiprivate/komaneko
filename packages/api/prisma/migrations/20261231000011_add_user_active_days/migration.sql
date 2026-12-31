-- CreateTable: 使った日（データは消さない）
CREATE TABLE "user_active_days" (
    "user_id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_active_days_pkey" PRIMARY KEY ("user_id","date")
);

-- CreateIndex
CREATE INDEX "user_active_days_date_idx" ON "user_active_days"("date");

-- AddForeignKey
ALTER TABLE "user_active_days" ADD CONSTRAINT "user_active_days_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- いまある記録から埋める（登録・ログイン・学習記録・飛び級・ご意見・最後に使った時刻の、日本時間の日付）
INSERT INTO "user_active_days" ("user_id", "date")
SELECT DISTINCT t."user_id", to_char((t."at" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM-DD')
FROM (
  SELECT "id" AS "user_id", "created_at" AS "at" FROM "users"
  UNION ALL SELECT "id", "last_active_at" FROM "users" WHERE "last_active_at" IS NOT NULL
  UNION ALL SELECT "user_id", "created_at" FROM "sessions"
  UNION ALL SELECT "user_id", "created_at" FROM "learning_records"
  UNION ALL SELECT "user_id", "started_at" FROM "skip_test_attempts"
  UNION ALL SELECT "user_id", "created_at" FROM "feedbacks"
) AS t
ON CONFLICT DO NOTHING;
