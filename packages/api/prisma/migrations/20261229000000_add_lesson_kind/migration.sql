-- AlterTable: レッスンの種類（normal / review）。今のレッスンはすべて normal
ALTER TABLE "lessons" ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'normal';
