-- コース・セクション・レッスンの変わらない目印（key）と、消したレッスンの控え（docs/designs/admin-safety.md）
-- いまの行は key = id にする（取り込みのとき key で照らし合わせられるように）

-- AlterTable
ALTER TABLE "courses" ADD COLUMN "key" TEXT;
ALTER TABLE "sections" ADD COLUMN "key" TEXT;
ALTER TABLE "lessons" ADD COLUMN "key" TEXT;

UPDATE "courses" SET "key" = "id" WHERE "key" IS NULL;
UPDATE "sections" SET "key" = "id" WHERE "key" IS NULL;
UPDATE "lessons" SET "key" = "id" WHERE "key" IS NULL;

ALTER TABLE "courses" ALTER COLUMN "key" SET NOT NULL;
ALTER TABLE "sections" ALTER COLUMN "key" SET NOT NULL;
ALTER TABLE "lessons" ALTER COLUMN "key" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "courses_key_key" ON "courses"("key");
CREATE UNIQUE INDEX "sections_key_key" ON "sections"("key");
CREATE UNIQUE INDEX "lessons_key_key" ON "lessons"("key");

-- CreateTable
CREATE TABLE "lesson_tombstones" (
    "lesson_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "deleted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_tombstones_pkey" PRIMARY KEY ("lesson_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lesson_tombstones_key_key" ON "lesson_tombstones"("key");
