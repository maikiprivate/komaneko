-- AlterTable
ALTER TABLE "kifus" ADD COLUMN     "gen_eval" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "gen_method" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "gen_nodes" INTEGER,
ADD COLUMN     "gen_seed" INTEGER,
ADD COLUMN     "gote_attack" TEXT,
ADD COLUMN     "sente_attack" TEXT,
ADD COLUMN     "strategy" TEXT,
ADD COLUMN     "strategy_label" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "kifus_strategy_idx" ON "kifus"("strategy");

-- CreateIndex
CREATE INDEX "kifus_sente_attack_idx" ON "kifus"("sente_attack");

-- CreateIndex
CREATE INDEX "kifus_gote_attack_idx" ON "kifus"("gote_attack");
