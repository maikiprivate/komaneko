/**
 * 強制アップデート（アプリの版）管理APIクライアント
 */

import type { AppPlatform, AppVersionPolicy } from '@komaneko/shared'

import { apiRequest } from './client'

/** 管理画面で読む1つ分（まだ決めていなければ updatedAt・updatedBy は null） */
export interface AppVersionSetting extends AppVersionPolicy {
  updatedAt: string | null
  updatedBy: { id: string; username: string | null; email: string | null } | null
}

export type AppVersionSettingInput = Omit<AppVersionPolicy, 'platform'>

/** iPhone・Android の決まり */
export async function getAppVersionSettings(): Promise<AppVersionSetting[]> {
  return apiRequest<AppVersionSetting[]>('/api/admin/app-version')
}

/** 1つのプラットフォームの決まりをまとめて書く（null で消す） */
export async function updateAppVersionSetting(
  platform: AppPlatform,
  input: AppVersionSettingInput,
): Promise<AppVersionSetting> {
  return apiRequest<AppVersionSetting>(`/api/admin/app-version/${platform}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}
