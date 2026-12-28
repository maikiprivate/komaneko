-- AlterTable: レッスンのステップの種類（move / slide / quiz）と中身。今の問題はすべて move
ALTER TABLE "lesson_problems" ADD COLUMN     "type" TEXT NOT NULL DEFAULT 'move',
ADD COLUMN     "content" JSONB;
