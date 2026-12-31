-- 詰将棋に正解手順と解説文を足す（いまある問題はそのまま。手順は空、解説は空文字）
ALTER TABLE "tsumeshogis" ADD COLUMN "solution" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "tsumeshogis" ADD COLUMN "explanation" TEXT NOT NULL DEFAULT '';
