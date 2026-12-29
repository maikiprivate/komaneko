/**
 * 今日の1問 API 関数
 */

import { apiRequest } from './client'

/** 今日の1問の種類（将来: 受けの次の一手などが増える） */
export type DailyContentType = 'tsumeshogi'

/** 今日の1問 */
export interface DailyProblem {
  id: string
  /** 日本時間の日付（YYYY-MM-DD） */
  date: string
  contentType: DailyContentType
  tsumeshogi: {
    id: string
    sfen: string
    moveCount: number
    problemNumber: number
  } | null
  /** 自分の解答（まだなら null） */
  result: { isCorrect: boolean } | null
}

/** 解答の記録レスポンス */
export interface RecordDailyResponse {
  /** すでに記録があって、今回は記録されなかった */
  alreadyRecorded: boolean
  result: { isCorrect: boolean }
  streak: {
    currentCount: number
    longestCount: number
    updated: boolean
    isNewRecord: boolean
  }
  completedDates: string[]
}

/** 今日の1問を取得 */
export async function getDailyProblem(): Promise<DailyProblem> {
  return apiRequest<DailyProblem>('/api/daily/today')
}

/** 解答を記録（ハートは使わない。1日1回だけ記録される） */
export async function recordDailyProblem(request: {
  dailyProblemId: string
  isCorrect: boolean
}): Promise<RecordDailyResponse> {
  return apiRequest<RecordDailyResponse>('/api/daily/record', {
    method: 'POST',
    body: request,
  })
}
