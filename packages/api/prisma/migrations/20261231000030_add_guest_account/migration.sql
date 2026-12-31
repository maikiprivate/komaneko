-- ログインなしで始める（ゲストのアカウント）。docs/designs/guest-account.md
-- 列は増やさない。今のユーザーには何も変わらない。

-- 念のため、メールアドレスのある人（登録した人）はゲストでないとそろえる
UPDATE "users" SET "is_anonymous" = false WHERE "email" IS NOT NULL AND "is_anonymous" = true;

-- ゲストは作るときにはっきり true を入れた人だけにする（書き忘れで本物の人がゲストに見えないように）
ALTER TABLE "users" ALTER COLUMN "is_anonymous" SET DEFAULT false;

-- 残ったゲストを探す（掃除のスクリプト）・管理画面で絞り込む
CREATE INDEX "users_is_anonymous_last_active_at_idx" ON "users"("is_anonymous", "last_active_at");
