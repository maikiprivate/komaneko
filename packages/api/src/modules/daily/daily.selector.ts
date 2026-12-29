/**
 * 今日の1問の選び方（純粋関数）
 *
 * - 日付（JST の "YYYY-MM-DD"）と問題のIDから決まるスコアで選ぶ（rendezvous hashing）。
 *   同じ日付・同じ候補なら、何度計算しても同じ問題になる。
 * - 候補が増えても、新しい問題がその日のいちばん高いスコアにならない限り結果は変わらない。
 *   候補が減っても、選ばれていた問題が消えない限り結果は変わらない。
 *   （候補の並び順にもよらない）
 * - 近い日に出た問題は候補から外す（全部外れてしまうときは、いちばん最近のものだけ外す）。
 *
 * 選んだ結果は DB（daily_problems）に日ごとに保存するので、あとで候補が増減しても過去の日はずれない。
 */

import { createHash } from 'node:crypto'

/** 近い日に同じ問題が出にくくするため、何日前までに出た問題を外すか */
export const RECENT_EXCLUSION_DAYS = 60

/**
 * 日付と問題IDのスコア（0 以上 2^48 未満の整数）
 */
export function dailyScore(date: string, id: string): number {
  const digest = createHash('sha256').update(`${date}:${id}`).digest()
  return digest.readUIntBE(0, 6)
}

/**
 * 候補の中から、その日の問題を1つ選ぶ
 *
 * @param date "YYYY-MM-DD"（JST）
 * @param candidateIds 問題の蓄え（ID）
 * @param recentIds 近い日に出た問題のID（新しい順）
 * @returns 選んだID。候補がなければ null
 */
export function selectDailyId(
  date: string,
  candidateIds: readonly string[],
  recentIds: readonly string[] = [],
): string | null {
  if (candidateIds.length === 0) return null

  const recentSet = new Set(recentIds)
  let pool = candidateIds.filter((id) => !recentSet.has(id))
  if (pool.length === 0) {
    // 蓄えが少なくて全部最近出ていた: いちばん最近のもの（前の日）だけ外す
    const latest = recentIds[0]
    pool = candidateIds.filter((id) => id !== latest)
    if (pool.length === 0) pool = [...candidateIds]
  }

  let best: string | null = null
  let bestScore = -1
  for (const id of pool) {
    const score = dailyScore(date, id)
    // 同じスコアなら ID の小さいほう（並び順によらず決まるように）
    if (score > bestScore || (score === bestScore && best !== null && id < best)) {
      best = id
      bestScore = score
    }
  }
  return best
}

/**
 * "YYYY-MM-DD" の n 日前の日付
 */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
