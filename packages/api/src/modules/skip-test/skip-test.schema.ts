/**
 * 飛び級テスト API 用 Zod スキーマと型
 */

import { SKIP_TEST_STATUSES } from '@komaneko/shared'
import { z } from 'zod'

import { moveTreeSchema, sfenMoveSchema, sfenSchema } from '../admin/lesson/lesson.schema.js'

/** テストを始める */
export const startSkipTestSchema = z.object({
  courseId: z.string().min(1, '章のIDは必須です').max(64),
})
export type StartSkipTestInput = z.infer<typeof startSkipTestSchema>

/**
 * 1問の答え（指した手を送る）
 *
 * moves はその問題で自分が指した手（古い順）。2手以上の問題では、相手の応手のあとに続きの手を足して送り直す
 */
export const answerSkipTestSchema = z.object({
  problemIndex: z.number().int().min(0).max(99),
  moves: z.array(sfenMoveSchema).min(1).max(8),
})
export type AnswerSkipTestInput = z.infer<typeof answerSkipTestSchema>

// =============================================================================
// 管理者用
// =============================================================================

/** 飛び級テストの対象にするか */
export const setSkipTestEnabledSchema = z.object({
  enabled: z.boolean(),
})

/** 結果の一覧のクエリ */
export const listSkipTestAttemptsQuerySchema = z.object({
  courseId: z.string().min(1).max(64).optional(),
  status: z.enum(SKIP_TEST_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})
export type ListSkipTestAttemptsQuery = z.infer<typeof listSkipTestAttemptsQuerySchema>

/** 取り込みの1問 */
export const skipTestExportProblemSchema = z.object({
  order: z.number().int().min(1),
  sfen: sfenSchema,
  playerTurn: z.enum(['black', 'white']).default('black'),
  moveTree: moveTreeSchema.refine((v) => Array.isArray(v) && v.length > 0, {
    message: '正解の手順がありません',
  }),
  instruction: z.string().max(500).default(''),
  patternId: z.string().max(100).default(''),
  difficulty: z.number().int().min(1).max(3).default(2),
})

/**
 * 飛び級テストの問題の取り込み形式（skipTestExport）
 *
 * レッスン自動生成（packages/admin/scripts/lesson-autogen/skipTest.ts）が出す。
 * 章はコースの名前（title）で探す。取り込むと、その章の問題を入れ替える
 */
export const skipTestExportSchema = z.object({
  meta: z.object({
    version: z.string(),
    exportedAt: z.string(),
    type: z.literal('skipTest'),
    count: z.number(),
  }),
  items: z
    .array(
      z.object({
        courseTitle: z.string().min(1).max(200),
        problems: z.array(skipTestExportProblemSchema).min(1).max(500),
      }),
    )
    .min(1)
    .max(50),
})
export type SkipTestExport = z.infer<typeof skipTestExportSchema>

/** 取り込みのクエリ（?dryRun=true で書き込まずに差分だけ）。知らない値は 400 */
export const skipTestImportQuerySchema = z.object({
  dryRun: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => v === 'true' || v === '1'),
})
