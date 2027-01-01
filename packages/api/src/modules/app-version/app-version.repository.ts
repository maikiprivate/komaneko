/**
 * 強制アップデート（アプリの版）リポジトリ
 */

import type { AppPlatform } from '@komaneko/shared'
import type { PrismaClient } from '@prisma/client'

/** DB の1行（変えた管理者の名前つき） */
export interface AppVersionSettingRecord {
  platform: AppPlatform
  minVersion: string | null
  recommendedVersion: string | null
  storeUrl: string | null
  message: string | null
  updatedAt: Date
  updatedBy: { id: string; username: string | null; email: string | null } | null
}

export interface AppVersionSettingValues {
  minVersion: string | null
  recommendedVersion: string | null
  storeUrl: string | null
  message: string | null
}

export interface AppVersionRepository {
  /** そのプラットフォームの行（なければ null） */
  findByPlatform(platform: AppPlatform): Promise<AppVersionSettingRecord | null>
  /** 全部の行 */
  findAll(): Promise<AppVersionSettingRecord[]>
  /** 行を作るか書きかえる */
  upsert(
    platform: AppPlatform,
    values: AppVersionSettingValues,
    updatedById: string,
  ): Promise<AppVersionSettingRecord>
}

const include = { updatedBy: { select: { id: true, username: true, email: true } } } as const

type Row = {
  platform: string
  minVersion: string | null
  recommendedVersion: string | null
  storeUrl: string | null
  message: string | null
  updatedAt: Date
  updatedBy: { id: string; username: string | null; email: string | null } | null
}

function toRecord(row: Row): AppVersionSettingRecord {
  return {
    platform: row.platform as AppPlatform,
    minVersion: row.minVersion,
    recommendedVersion: row.recommendedVersion,
    storeUrl: row.storeUrl,
    message: row.message,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  }
}

export function createAppVersionRepository(prisma: PrismaClient): AppVersionRepository {
  return {
    async findByPlatform(platform) {
      const row = await prisma.appVersionSetting.findUnique({ where: { platform }, include })
      return row ? toRecord(row) : null
    },

    async findAll() {
      const rows = await prisma.appVersionSetting.findMany({ include })
      return rows.map(toRecord)
    },

    async upsert(platform, values, updatedById) {
      const row = await prisma.appVersionSetting.upsert({
        where: { platform },
        create: { platform, ...values, updatedById },
        update: { ...values, updatedById },
        include,
      })
      return toRecord(row)
    },
  }
}
