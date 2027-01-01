/**
 * 強制アップデート（アプリの版の決まり）
 *
 * API・アプリ・管理画面で同じ決まりを使う。詳細 docs/designs/force-update.md
 * - 最低バージョン（minVersion）より古い: 使えない（required）
 * - 推奨バージョン（recommendedVersion）より古い: 閉じられるお知らせ（recommended）
 * - どちらも決めていない・版が読めない: 何もしない（none）
 */

import { compareVersions, isValidVersion } from '../utils/version.js'

/** 版を決めるプラットフォーム */
export const APP_PLATFORMS = ['ios', 'android'] as const
export type AppPlatform = (typeof APP_PLATFORMS)[number]

/** プラットフォームの表示名 */
export const APP_PLATFORM_LABELS: Record<AppPlatform, string> = {
  ios: 'iPhone',
  android: 'Android',
}

/** 表示する文の長さの上限（文字数） */
export const APP_VERSION_MESSAGE_MAX_LENGTH = 200

/** ストアの URL の長さの上限（文字数） */
export const APP_STORE_URL_MAX_LENGTH = 500

/** 版の区切りの数の上限（1.2.3.4 まで） */
export const APP_VERSION_MAX_PARTS = 4

/** Android のストアの URL（管理画面で入れていないとき） */
export const DEFAULT_PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.komaneko.app'

/** プラットフォームごとの版の決まり（公開 API の形） */
export interface AppVersionPolicy {
  platform: AppPlatform
  minVersion: string | null
  recommendedVersion: string | null
  storeUrl: string | null
  message: string | null
}

export type AppUpdateStatus = 'required' | 'recommended' | 'none'

export function isAppPlatform(value: unknown): value is AppPlatform {
  return typeof value === 'string' && (APP_PLATFORMS as readonly string[]).includes(value)
}

/**
 * 管理画面で決められる版の形か（1〜4つの数字を点でつなぐ。先頭の0なし）
 * isValidVersion より少しきびしい（区切りの数に上限がある）
 */
export function isAppVersionString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    isValidVersion(value) &&
    value.split('.').length <= APP_VERSION_MAX_PARTS
  )
}

/**
 * 今の版で、どうするかを決める
 *
 * 安全側に倒す: 今の版・決めた版が読めなければ、その決まりは無いものとする（止めない）
 */
export function decideAppUpdate(
  currentVersion: string | null | undefined,
  policy: Pick<AppVersionPolicy, 'minVersion' | 'recommendedVersion'> | null | undefined,
): AppUpdateStatus {
  if (!policy || !currentVersion || !isValidVersion(currentVersion)) return 'none'
  const { minVersion, recommendedVersion } = policy
  if (minVersion && isValidVersion(minVersion) && compareVersions(currentVersion, minVersion) < 0) {
    return 'required'
  }
  if (
    recommendedVersion &&
    isValidVersion(recommendedVersion) &&
    compareVersions(currentVersion, recommendedVersion) < 0
  ) {
    return 'recommended'
  }
  return 'none'
}

/**
 * 最低と推奨の組み合わせのまちがい（なければ null）
 * 推奨は最低以上にする（推奨が最低より低いと、推奨のお知らせが出る場面がない）
 */
export function appVersionPolicyError(
  minVersion: string | null,
  recommendedVersion: string | null,
): string | null {
  if (minVersion !== null && !isAppVersionString(minVersion)) {
    return '最低バージョンは 1.2.3 のように数字と点で書いてください'
  }
  if (recommendedVersion !== null && !isAppVersionString(recommendedVersion)) {
    return '推奨バージョンは 1.2.3 のように数字と点で書いてください'
  }
  if (
    minVersion !== null &&
    recommendedVersion !== null &&
    compareVersions(recommendedVersion, minVersion) < 0
  ) {
    return '推奨バージョンは最低バージョン以上にしてください'
  }
  return null
}
