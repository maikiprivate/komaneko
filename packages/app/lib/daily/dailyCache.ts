/**
 * 今日の1問のキャッシュ（メモリ）
 *
 * ホームに戻るたびに API を呼ばないよう、その日の問題を持っておく。
 * 日付（日本時間）が変わったら持っているものは使わない。
 */

import type { DailyProblem } from '../api/daily'
import { isDailyProblemCurrent } from './dailyState'

let cached: DailyProblem | null = null

export function getCachedDailyProblem(now: Date = new Date()): DailyProblem | null {
  return isDailyProblemCurrent(cached, now) ? cached : null
}

export function setCachedDailyProblem(problem: DailyProblem): void {
  cached = problem
}

/** 解き終えたら、カードを「今日は解いた」にするために結果を入れる */
export function setCachedDailyResult(dailyProblemId: string, result: { isCorrect: boolean }) {
  if (cached && cached.id === dailyProblemId) {
    cached = { ...cached, result }
  }
}

export function clearDailyCache(): void {
  cached = null
}
