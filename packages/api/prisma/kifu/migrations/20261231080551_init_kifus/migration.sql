-- CreateTable
CREATE TABLE "kifus" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "source_ref" TEXT,
    "source_note" TEXT NOT NULL DEFAULT '',
    "start_sfen" TEXT NOT NULL,
    "moves" TEXT[],
    "move_count" INTEGER NOT NULL,
    "result" TEXT NOT NULL,
    "end_reason" TEXT NOT NULL DEFAULT '',
    "sente_name" TEXT NOT NULL DEFAULT '',
    "gote_name" TEXT NOT NULL DEFAULT '',
    "sente_rate" INTEGER,
    "gote_rate" INTEGER,
    "played_at" TIMESTAMP(3),
    "sente_style" TEXT,
    "gote_style" TEXT,
    "matchup" TEXT,
    "sente_castle" TEXT,
    "gote_castle" TEXT,
    "sente_castle_ply" INTEGER,
    "gote_castle_ply" INTEGER,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kifus_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "kifus_source_ref_key" ON "kifus"("source_ref");

-- CreateIndex
CREATE INDEX "kifus_played_at_idx" ON "kifus"("played_at");

-- CreateIndex
CREATE INDEX "kifus_move_count_idx" ON "kifus"("move_count");

-- CreateIndex
CREATE INDEX "kifus_sente_style_gote_style_idx" ON "kifus"("sente_style", "gote_style");

-- CreateIndex
CREATE INDEX "kifus_sente_castle_idx" ON "kifus"("sente_castle");

-- CreateIndex
CREATE INDEX "kifus_gote_castle_idx" ON "kifus"("gote_castle");

-- CreateIndex
CREATE INDEX "kifus_result_idx" ON "kifus"("result");
