/**
 * ハート回復計算ユーティリティ
 *
 * サーバーと同じロジックでクライアント側で回復を計算する。
 * APIコールを減らしパフォーマンスを向上させる。
 *
 * 端末の時計はサーバーとずれていることがある。サーバーは答えに今の時刻（serverTime）を入れるので、
 * 受け取ったときの端末の時刻との差（clockOffsetMs）を覚えておき、「サーバーの今」で数える。
 * 画面に出す時刻（nextRecoveryAt・fullAt）は端末の時計に直して返す（Date.now() と比べてよい）。
 */

import type { HeartsResponse } from '../api/hearts'

/** 1ハート回復に必要な時間（ミリ秒）- サーバー側と同じ値を維持すること */
export const RECOVERY_INTERVAL_MS = 60 * 60 * 1000 // 1時間

/** 1ハート回復に必要な時間（分）。画面の説明に使う */
export const RECOVERY_INTERVAL_MINUTES = RECOVERY_INTERVAL_MS / (60 * 1000)

/** デフォルトの最大ハート数 - サーバー側と同じ値を維持すること */
export const DEFAULT_MAX_HEARTS = 10

/** 計算結果の型 */
export interface HeartsCalculation {
  /** 現在のハート数（回復計算後） */
  current: number
  /** 最大ハート数 */
  max: number
  /** 次の回復までの分数（MAXなら0） */
  nextRecoveryMinutes: number
  /** MAXかどうか */
  isFull: boolean
  /** 次の1つが回復する時刻（端末の時計のミリ秒。MAXなら null） */
  nextRecoveryAt: number | null
  /** 満タンになる時刻（端末の時計のミリ秒。MAXなら null） */
  fullAt: number | null
}

/**
 * サーバーの時刻と端末の時刻の差（サーバー − 端末、ミリ秒）
 *
 * serverTime がない（古いサーバー）・読めないときは null
 */
export function clockOffsetFrom(serverTime: string | undefined, receivedAt: number): number | null {
  if (!serverTime) return null
  const server = new Date(serverTime).getTime()
  if (Number.isNaN(server)) return null
  return server - receivedAt
}

/**
 * APIレスポンスから現在のハート状態を計算する
 *
 * @param data APIレスポンス
 * @param now 現在時刻（端末の時計。テスト用にオプショナル）
 * @param clockOffsetMs サーバーの時刻 − 端末の時刻（clockOffsetFrom）。わからなければ 0
 * @returns 計算結果
 */
export function calculateHearts(
  data: HeartsResponse,
  now: Date = new Date(),
  clockOffsetMs = 0,
): HeartsCalculation {
  const recoveryStartTime = new Date(data.recoveryStartedAt).getTime()

  // 無効な日付の場合は回復なしとして扱う
  if (Number.isNaN(recoveryStartTime)) {
    return {
      current: Math.min(data.count, data.maxCount),
      max: data.maxCount,
      nextRecoveryMinutes: 0,
      isFull: data.count >= data.maxCount,
      nextRecoveryAt: null,
      fullAt: null,
    }
  }

  // サーバーの時計での「今」
  const serverNow = now.getTime() + clockOffsetMs
  // 時計のずれが直せないとき（古いサーバー）、回復を始めた時刻が「これから」に見えることがある。
  // そのまま割ると -1 回復（10 が 9 に、次の回復まで1時間1分）に見えるので、0 より前にはしない
  const msSinceStart = Math.max(0, serverNow - recoveryStartTime)

  // 回復したハート数を計算
  const recovered = Math.floor(msSinceStart / RECOVERY_INTERVAL_MS)
  const current = Math.min(data.count + recovered, data.maxCount)
  const isFull = current >= data.maxCount

  if (isFull) {
    return {
      current,
      max: data.maxCount,
      nextRecoveryMinutes: 0,
      isFull,
      nextRecoveryAt: null,
      fullAt: null,
    }
  }

  // 次の回復・満タンの時刻（端末の時計に直す）。始まりが未来に見えるときは、今から1時間ごと
  const start = Math.min(recoveryStartTime, serverNow) - clockOffsetMs
  const nextRecoveryAt = start + (recovered + 1) * RECOVERY_INTERVAL_MS
  const fullAt = start + (data.maxCount - data.count) * RECOVERY_INTERVAL_MS
  const msUntilNextRecovery = nextRecoveryAt - now.getTime()

  return {
    current,
    max: data.maxCount,
    nextRecoveryMinutes: Math.max(1, Math.ceil(msUntilNextRecovery / (60 * 1000))),
    isFull,
    nextRecoveryAt,
    fullAt,
  }
}

/** 2つの計算結果が画面に出すものとして同じか（1秒ごとに数え直しても、変わったときだけ描き直す） */
export function sameHearts(a: HeartsCalculation | null, b: HeartsCalculation | null): boolean {
  if (a === null || b === null) return a === b
  return (
    a.current === b.current &&
    a.max === b.max &&
    a.isFull === b.isFull &&
    a.nextRecoveryMinutes === b.nextRecoveryMinutes &&
    a.nextRecoveryAt === b.nextRecoveryAt &&
    a.fullAt === b.fullAt
  )
}

/**
 * ハートが required つになる時刻（端末の時計のミリ秒）
 *
 * もう足りている・満タンでも足りない（required が最大より多い）ときは null
 */
export function heartsAvailableAt(hearts: HeartsCalculation, required: number): number | null {
  if (hearts.current >= required || hearts.nextRecoveryAt === null || required > hearts.max) {
    return null
  }
  return hearts.nextRecoveryAt + (required - hearts.current - 1) * RECOVERY_INTERVAL_MS
}

/** 残りの秒数（ミリ秒から。切り上げ、0 より小さくしない） */
export function remainingSeconds(at: number, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((at - now) / 1000))
}

/** 秒を「12:34」（1時間より長いときは「1:02:03」）にする（次の回復までの数え下げ） */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(sec).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/** 秒を「1時間40分」にする（分は切り上げ。満タンまでの時間など） */
export function formatDurationSeconds(seconds: number): string {
  return formatRecoveryTime(Math.max(1, Math.ceil(seconds / 60)))
}

/**
 * 分を「◯時間◯分」形式に変換
 */
export function formatRecoveryTime(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}分`
  }
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  return mins > 0 ? `${hours}時間${mins}分` : `${hours}時間`
}
