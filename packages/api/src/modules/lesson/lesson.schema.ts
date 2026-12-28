/**
 * レッスンAPI用Zodスキーマ
 */

import { z } from 'zod'

/**
 * 問題ごとの試行記録
 */
export const problemAttemptSchema = z.object({
  problemId: z.string().min(1, '問題IDは必須です'),
  problemIndex: z.number().int().min(0),
  isCorrect: z.boolean(),
  usedHint: z.boolean(),
  usedSolution: z.boolean(),
})

export type ProblemAttemptInput = z.infer<typeof problemAttemptSchema>

/**
 * レッスン完了記録リクエスト
 */
export const recordLessonSchema = z.object({
  lessonId: z.string().min(1, 'レッスンIDは必須です'),
  /** 指す問題ごとの記録（説明とクイズだけのレッスンは空） */
  problems: z.array(problemAttemptSchema),
  completionSeconds: z.number().int().min(0).optional(),
})

export type RecordLessonInput = z.infer<typeof recordLessonSchema>
