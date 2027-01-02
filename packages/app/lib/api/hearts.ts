/**
 * ハートAPI関数
 */

import { apiRequest } from './client'

/** ハート状態レスポンス */
export interface HeartsResponse {
  count: number
  maxCount: number
  recoveryStartedAt: string // ISO8601
  /** サーバーの今の時刻（ISO8601）。古いサーバーは返さない */
  serverTime?: string
}

/** ハート消費レスポンス */
export interface ConsumeHeartsResponse {
  consumed: number
  remaining: number
  recoveryStartedAt: string // ISO8601
  /** サーバーの今の時刻（ISO8601）。古いサーバーは返さない */
  serverTime?: string
}

/**
 * ハート状態を取得
 *
 * 呼び出しタイミング: アプリ起動時（ログイン確認後）のみ
 * ホーム画面表示時やタブ切り替え時はAPIを叩かない（クライアント側で回復計算）
 */
export async function getHearts(): Promise<HeartsResponse> {
  return apiRequest<HeartsResponse>('/api/hearts')
}
