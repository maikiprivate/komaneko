/**
 * 強制アップデート（アプリの版）API 関数
 *
 * ログインの前・ゲストでも読めるように、トークンを付けない。
 * 画面を止めないように、待つのは APP_VERSION_TIMEOUT_MS まで。読めなければ null（止めない）。
 */

import type { AppPlatform, AppVersionPolicy } from '@komaneko/shared'

import { API_BASE_URL } from './config'

/** 待つ時間の上限 */
export const APP_VERSION_TIMEOUT_MS = 5000

/** 形を確かめる（おかしな値なら読めなかったのと同じに扱う） */
export function parseAppVersionPolicy(
  json: unknown,
  platform: AppPlatform,
): AppVersionPolicy | null {
  const data = (json as { data?: unknown } | null)?.data as Record<string, unknown> | undefined
  if (!data || typeof data !== 'object') return null
  const text = (value: unknown): string | null =>
    typeof value === 'string' && value !== '' ? value : null
  return {
    platform,
    minVersion: text(data.minVersion),
    recommendedVersion: text(data.recommendedVersion),
    storeUrl: text(data.storeUrl),
    message: text(data.message),
  }
}

/**
 * そのプラットフォームの決まりを読む（通信できない・エラー・時間切れは null）
 */
export async function fetchAppVersionPolicy(
  platform: AppPlatform,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = APP_VERSION_TIMEOUT_MS,
): Promise<AppVersionPolicy | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(`${API_BASE_URL}/api/app-version?platform=${platform}`, {
      method: 'GET',
      signal: controller.signal,
    })
    if (!response.ok) return null
    return parseAppVersionPolicy(await response.json(), platform)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
