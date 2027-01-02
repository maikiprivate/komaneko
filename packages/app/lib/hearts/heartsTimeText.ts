/**
 * ハートの回復までの時間の文（シート・足りないときの画面で使う）
 *
 * 純粋関数。now は端末の時計のミリ秒（HeartsCalculation の時刻と同じ時計）。
 */

import {
  type HeartsCalculation,
  RECOVERY_INTERVAL_MINUTES,
  formatCountdown,
  formatDurationSeconds,
  formatRecoveryTime,
  heartsAvailableAt,
  remainingSeconds,
} from './heartsUtils'

/** 「ハートは1時間で1つ回復するにゃ」 */
export const HEARTS_RECOVERY_RULE = `ハートは${formatRecoveryTime(RECOVERY_INTERVAL_MINUTES)}で1つ回復するにゃ`

/** ハートのシートに出す時間 */
export interface HeartsTimeInfo {
  /** 次の1つの回復まで「12:34」。満タンなら null */
  nextRecovery: string | null
  /** 満タンまで「1時間40分」。満タンなら null */
  untilFull: string | null
}

export function heartsTimeInfo(hearts: HeartsCalculation, now: number): HeartsTimeInfo {
  if (hearts.isFull || hearts.nextRecoveryAt === null || hearts.fullAt === null) {
    return { nextRecovery: null, untilFull: null }
  }
  return {
    nextRecovery: formatCountdown(remainingSeconds(hearts.nextRecoveryAt, now)),
    untilFull: formatDurationSeconds(remainingSeconds(hearts.fullAt, now)),
  }
}

/**
 * ハートが足りないときの、あとどれくらいで required つになるか
 *
 * 足りている・わからないときは null
 */
export function heartsWaitText(
  hearts: HeartsCalculation,
  required: number,
  now: number,
): string | null {
  const at = heartsAvailableAt(hearts, required)
  if (at === null) return null
  const seconds = remainingSeconds(at, now)
  // 次の1つで足りるなら秒まで、もっと先なら「◯時間◯分」
  const needed = required - hearts.current
  return needed <= 1
    ? `あと ${formatCountdown(seconds)} で1つ回復するにゃ`
    : `あと ${formatDurationSeconds(seconds)} で${required}つになるにゃ`
}
