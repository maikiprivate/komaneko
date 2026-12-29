/**
 * 今日の1問 API 用 Zod スキーマと型
 */

import { z } from 'zod'

/** 今日の1問の種類（将来: 受けの次の一手などを足す） */
export const dailyContentTypes = ['tsumeshogi'] as const
export type DailyContentType = (typeof dailyContentTypes)[number]

/** 今日の1問の蓄えにする詰将棋の手数（短いものだけ） */
export const DAILY_TSUMESHOGI_MOVE_COUNTS = [1, 3] as const

/**
 * 解答の記録リクエスト
 */
export const recordDailySchema = z.object({
  dailyProblemId: z.string().min(1, '問題IDは必須です'),
  isCorrect: z.boolean(),
})

export type RecordDailyInput = z.infer<typeof recordDailySchema>
