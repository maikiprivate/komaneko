-- CreateTable: 強制アップデートの決まり（iPhone・Android ごと）。表を足すだけで、今の行は書き換えない。
-- 行がないうちは、アプリに何も求めない（今のアプリはそのまま使える）。
CREATE TABLE "app_version_settings" (
    "platform" TEXT NOT NULL,
    "min_version" TEXT,
    "recommended_version" TEXT,
    "store_url" TEXT,
    "message" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_id" TEXT,

    CONSTRAINT "app_version_settings_pkey" PRIMARY KEY ("platform")
);

-- AddForeignKey
ALTER TABLE "app_version_settings" ADD CONSTRAINT "app_version_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
