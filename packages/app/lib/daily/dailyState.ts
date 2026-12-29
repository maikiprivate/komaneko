/**
 * 今日の1問の日付と、ホームのカードの出し方（純粋関数）
 */

import type { DailyProblem } from '../api/daily'

/** 日本時間のオフセット（ミリ秒） */
const JST_OFFSET_MS = 9 * 60 * 60 * 1000

/**
 * 日本時間（Asia/Tokyo）の日付（YYYY-MM-DD）。今日の1問は日本時間の0時に入れ替わる
 */
export function getJstDateString(now: Date = new Date()): string {
  return new Date(now.getTime() + JST_OFFSET_MS).toISOString().slice(0, 10)
}

/** 持っている今日の1問が、今の日付のものか */
export function isDailyProblemCurrent(problem: DailyProblem | null, now: Date = new Date()) {
  return problem !== null && problem.date === getJstDateString(now)
}

/** ホームのカードの状態 */
export type DailyCardState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; title: string; sub: string }
  | { status: 'done'; title: string; sub: string; isCorrect: boolean }

/** 手数の表示（今日の1問の種類が増えたらここに足す） */
function problemLabel(problem: DailyProblem): string {
  if (problem.contentType === 'tsumeshogi' && problem.tsumeshogi) {
    return `${problem.tsumeshogi.moveCount}手詰め`
  }
  return '1問'
}

/**
 * ホームのカードの状態を決める
 */
export function getDailyCardState(
  problem: DailyProblem | null,
  options: { isLoading: boolean; hasError: boolean },
): DailyCardState {
  if (!problem) {
    if (options.hasError) return { status: 'error' }
    return { status: 'loading' }
  }
  const label = problemLabel(problem)
  if (problem.result) {
    return {
      status: 'done',
      isCorrect: problem.result.isCorrect,
      title: problem.result.isCorrect ? '今日は解いたにゃ！' : '今日の1問はおしまい',
      sub: problem.result.isCorrect
        ? `${label} ・ また明日あそぼうにゃ`
        : `${label} ・ 明日またちょうせんにゃ`,
    }
  }
  return {
    status: 'ready',
    title: `${label}にちょうせん`,
    sub: 'ハートなし ・ 毎日0時に入れ替わる',
  }
}
