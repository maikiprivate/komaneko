/**
 * 強制アップデート（アプリの版）サービス
 *
 * - 利用者（ログインなし）にはプラットフォームごとの決まりを返す。まだ決めていなければ全部 null（何も求めない）
 * - 管理者は両方の決まりを読み、1つずつ書きかえる（認可はルーターで確かめる）
 * 詳細 docs/designs/force-update.md
 */

import { APP_PLATFORMS, type AppPlatform, type AppVersionPolicy } from '@komaneko/shared'

import type {
  AppVersionRepository,
  AppVersionSettingRecord,
  AppVersionSettingValues,
} from './app-version.repository.js'

/** 管理画面に返す1つ分（まだ行がなければ updatedAt・updatedBy は null） */
export interface AdminAppVersionSetting extends AppVersionPolicy {
  updatedAt: Date | null
  updatedBy: AppVersionSettingRecord['updatedBy']
}

function emptyPolicy(platform: AppPlatform): AppVersionPolicy {
  return { platform, minVersion: null, recommendedVersion: null, storeUrl: null, message: null }
}

function toPolicy(record: AppVersionSettingRecord): AppVersionPolicy {
  return {
    platform: record.platform,
    minVersion: record.minVersion,
    recommendedVersion: record.recommendedVersion,
    storeUrl: record.storeUrl,
    message: record.message,
  }
}

function toAdmin(record: AppVersionSettingRecord): AdminAppVersionSetting {
  return { ...toPolicy(record), updatedAt: record.updatedAt, updatedBy: record.updatedBy }
}

export class AppVersionService {
  constructor(private repository: AppVersionRepository) {}

  /** 利用者向け: そのプラットフォームの決まり（なければ全部 null） */
  async getPolicy(platform: AppPlatform): Promise<AppVersionPolicy> {
    const record = await this.repository.findByPlatform(platform)
    return record ? toPolicy(record) : emptyPolicy(platform)
  }

  /** 管理者向け: ios・android の順に両方（行がなくても出す） */
  async listForAdmin(): Promise<AdminAppVersionSetting[]> {
    const records = await this.repository.findAll()
    const byPlatform = new Map(records.map((r) => [r.platform, r]))
    return APP_PLATFORMS.map((platform) => {
      const record = byPlatform.get(platform)
      return record
        ? toAdmin(record)
        : { ...emptyPolicy(platform), updatedAt: null, updatedBy: null }
    })
  }

  /** 管理者向け: 書きかえる（値の形はスキーマで確かめ済み） */
  async update(
    platform: AppPlatform,
    values: AppVersionSettingValues,
    adminUserId: string,
  ): Promise<AdminAppVersionSetting> {
    const record = await this.repository.upsert(platform, values, adminUserId)
    return toAdmin(record)
  }
}
