/**
 * 強制アップデートの状態（純粋な関数だけ）
 *
 * - 読めたら、今の版と決まりで required / recommended / none を決める
 * - 読めなかったら（通信できない・エラー）、今の状態をそのままにする（止めないし、消しもしない）
 * - 推奨のお知らせは端末の日付で1日1回まで
 * 詳細 docs/designs/force-update.md
 */

import {
  type AppPlatform,
  type AppUpdateStatus,
  type AppVersionPolicy,
  DEFAULT_PLAY_STORE_URL,
  decideAppUpdate,
} from '@komaneko/shared'

export interface AppUpdateState {
  status: AppUpdateStatus
  policy: AppVersionPolicy | null
}

export const INITIAL_APP_UPDATE_STATE: AppUpdateState = { status: 'none', policy: null }

/** 前面に戻るたびに読むが、この間隔より短ければ読まない */
export const APP_UPDATE_CHECK_INTERVAL_MS = 30 * 1000

/** 読んだ結果から次の状態を決める（policy が null なら読めなかった） */
export function nextAppUpdateState(
  previous: AppUpdateState,
  currentVersion: string | null,
  policy: AppVersionPolicy | null,
): AppUpdateState {
  if (!policy) return previous
  return { status: decideAppUpdate(currentVersion, policy), policy }
}

/** 前に読んだ時刻から、いま読むか */
export function shouldCheckNow(lastCheckedAt: number | null, now: number): boolean {
  return lastCheckedAt === null || now - lastCheckedAt >= APP_UPDATE_CHECK_INTERVAL_MS
}

/** 端末の日付（YYYY-MM-DD） */
export function localDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 推奨のお知らせを今日出すか（最後に出した日が今日でなければ出す） */
export function shouldShowRecommendToday(lastShownDate: string | null, now: Date): boolean {
  return lastShownDate !== localDateKey(now)
}

/**
 * ストアを開く URL（管理画面で入れていなければ、Android は Play の URL。iPhone は null）
 */
export function resolveStoreUrl(
  platform: AppPlatform,
  storeUrl: string | null | undefined,
): string | null {
  if (storeUrl) return storeUrl
  return platform === 'android' ? DEFAULT_PLAY_STORE_URL : null
}
