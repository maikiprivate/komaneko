-- AlterTable: レッスンの完了で使うハートの数（管理画面で決める）。
-- 今のレッスンはすべて NULL（自動: 指す問題のない座学・おさらいは0、ほかは1）なので、動きは今と同じ。
-- 列を足すだけで、今の行は書き換えない。
ALTER TABLE "lessons" ADD COLUMN "heart_cost" INTEGER;
