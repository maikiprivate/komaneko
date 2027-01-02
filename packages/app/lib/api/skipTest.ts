/**
 * 飛び級テスト API 関数
 *
 * 正解の手順は受け取らない。指した手を送って、サーバーに判定してもらう。
 * 詳細: docs/designs/lesson-skip.md
 */

import type { SkipTestStatus } from '@komaneko/shared'

import { apiRequest } from './client'

/** テストの決まり */
export interface SkipTestRules {
  questionCount: number
  passCount: number
  heartCost: number
  timeLimitMinutes: number
}

/** 章ごとの飛び級テストの状態 */
export interface SkipTestCourse {
  courseId: string
  title: string
  order: number
  /** 問題がそろっていて受けられる */
  available: boolean
  /** 飛び級で開いている */
  unlocked: boolean
  /** 今日の受験（なければ null） */
  today: {
    attemptId: string
    status: SkipTestStatus
    answeredCount: number
    correctCount: number
  } | null
}

export interface SkipTestCourses {
  rules: SkipTestRules
  courses: SkipTestCourse[]
}

/** 出題（正解の手順は含まない） */
export interface SkipTestQuestion {
  index: number
  sfen: string
  playerTurn: 'black' | 'white' | string
  instruction: string
}

/** 始めたテスト */
export interface StartedSkipTest {
  attemptId: string
  courseId: string
  courseTitle: string
  date: string
  startedAt: string
  rules: SkipTestRules
  problems: SkipTestQuestion[]
  hearts: { consumed: number; remaining: number; recoveryStartedAt: string; serverTime?: string }
}

/** テストの結果 */
export interface SkipTestOutcome {
  status: 'passed' | 'failed'
  passed: boolean
  correctCount: number
  answeredCount: number
  unlockedCourseIds: string[]
  streak: {
    currentCount: number
    longestCount: number
    updated: boolean
    isNewRecord: boolean
  } | null
}

/** 1問の判定 */
export interface SkipTestAnswerResponse {
  result: 'correct' | 'wrong' | 'continue'
  /** 相手の応手（continue のとき。correct でも手順が相手の手で終わるときにある）。pass は指さない */
  reply?: string
  /** 次の自分の手番の指示文（continue のとき、手順に書いてあれば） */
  instruction?: string
  answeredCount: number
  correctCount: number
  /** 最後の問題に答えたときの結果 */
  outcome: SkipTestOutcome | null
}

/** 飛び級テストの対象の章と、自分の状態 */
export async function getSkipTestCourses(): Promise<SkipTestCourses> {
  return apiRequest<SkipTestCourses>('/api/skip-test/courses')
}

/** テストを始める（ハートを使う。1日1回） */
export async function startSkipTest(courseId: string): Promise<StartedSkipTest> {
  return apiRequest<StartedSkipTest>('/api/skip-test/start', {
    method: 'POST',
    body: { courseId },
  })
}

/** 1問に答える（その問題で自分が指した手を、古い順にすべて送る） */
export async function answerSkipTest(
  attemptId: string,
  problemIndex: number,
  moves: string[],
): Promise<SkipTestAnswerResponse> {
  return apiRequest<SkipTestAnswerResponse>(`/api/skip-test/attempts/${attemptId}/answer`, {
    method: 'POST',
    body: { problemIndex, moves },
  })
}

/** 途中でやめる（不合格） */
export async function abandonSkipTest(attemptId: string): Promise<SkipTestOutcome> {
  return apiRequest<SkipTestOutcome>(`/api/skip-test/attempts/${attemptId}/abandon`, {
    method: 'POST',
  })
}
