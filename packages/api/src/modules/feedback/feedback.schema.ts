/**
 * ご意見 API 用 Zod スキーマと型
 */

import {
  FEEDBACK_KINDS,
  FEEDBACK_MESSAGE_MAX_LENGTH,
  FEEDBACK_RATINGS,
  checkFeedbackMessage,
} from '@komaneko/shared'
import { z } from 'zod'

/** 1人が1時間に送れるご意見の数（送りすぎを防ぐ） */
export const FEEDBACK_HOURLY_LIMIT = 20

/** 1つの接続元から1分に送れる数（ルートのレート制限） */
export const FEEDBACK_PER_MINUTE_LIMIT = 10

/** 本文（前後の空白を落とす。上限は絵文字も1文字と数える） */
function messageSchema(required: boolean) {
  // 送られてくる文字列そのものにも大まかな上限をかけておく（巨大なリクエストを弾く）
  return z
    .string()
    .max(FEEDBACK_MESSAGE_MAX_LENGTH * 4)
    .transform((value, ctx) => {
      const result = checkFeedbackMessage(value, required)
      if (!result.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            result.reason === 'empty'
              ? '本文を入力してください'
              : `本文は${FEEDBACK_MESSAGE_MAX_LENGTH}文字までです`,
        })
        return z.NEVER
      }
      return result.message
    })
}

const clientInfo = {
  appVersion: z.string().max(32).optional(),
  platform: z.enum(['ios', 'android', 'web']).optional(),
}

/**
 * ご意見の送信リクエスト
 * - general: 設定画面から。本文が必須
 * - lesson: レッスンのあと。評価が必須、ひとことは任意
 */
export const submitFeedbackSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('general'),
    message: messageSchema(true),
    ...clientInfo,
  }),
  z.object({
    kind: z.literal('lesson'),
    lessonId: z.string().min(1, 'レッスンIDは必須です').max(64),
    rating: z.enum(FEEDBACK_RATINGS),
    message: messageSchema(false).optional().default(''),
    ...clientInfo,
  }),
])

export type SubmitFeedbackInput = z.infer<typeof submitFeedbackSchema>

/** 送ってから書き足せる時間（ミリ秒） */
export const FEEDBACK_EDITABLE_MS = 60 * 60 * 1000

/**
 * 送ったご意見への書き足し（レッスンのあとの「ひとこと」、評価の付け直し）
 */
export const updateFeedbackSchema = z
  .object({
    rating: z.enum(FEEDBACK_RATINGS).optional(),
    message: messageSchema(false).optional(),
  })
  .refine((v) => v.rating !== undefined || v.message !== undefined, {
    message: '評価か本文のどちらかを送ってください',
  })

export type UpdateFeedbackInput = z.infer<typeof updateFeedbackSchema>

/**
 * 管理画面の一覧の絞り込み（クエリ）
 */
export const listFeedbackQuerySchema = z.object({
  kind: z.enum(FEEDBACK_KINDS).optional(),
  rating: z.enum(FEEDBACK_RATINGS).optional(),
  lessonId: z.string().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export type ListFeedbackQuery = z.infer<typeof listFeedbackQuerySchema>
