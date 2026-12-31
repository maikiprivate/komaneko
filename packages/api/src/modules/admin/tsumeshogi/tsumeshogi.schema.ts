/**
 * 詰将棋 管理APIのZodスキーマ
 *
 * 詰むか・正解手順が正しいか・余詰がないかは、管理画面がアプリのソルバーで確かめてから送る。
 * サーバーでは形（SFEN の形・手数・USI の形）だけを確かめる。
 */

import { z } from 'zod'

/** 手数（1・3・5…・15。詰将棋なので奇数） */
export const moveCountSchema = z
  .number()
  .int()
  .min(1)
  .max(15)
  .refine((n) => n % 2 === 1, { message: '手数は奇数にしてください' })

/** 局面（SFEN）。盤・手番・持ち駒（手数は省略可） */
export const tsumeshogiSfenSchema = z
  .string()
  .trim()
  .regex(/^[1-9+a-zA-Z]+(\/[1-9+a-zA-Z]+){8} [bw] (-|([0-9]*[RBGSNLPrbgsnlp])+)( [0-9]+)?$/, {
    message: 'SFEN の形がちがいます',
  })

/** USI 形式の1手（"7g7f"、"7g7f+"、"P*5e"） */
export const usiMoveSchema = z.string().regex(/^([1-9][a-i][1-9][a-i]\+?|[RBGSNLP]\*[1-9][a-i])$/, {
  message: '手の形がちがいます（USI 形式）',
})

/** 公開の状態 */
export const tsumeshogiStatusSchema = z.enum(['draft', 'published', 'archived'])

/** 正解手順（空なら未入力）。手数と同じ長さ */
const solutionSchema = z.array(usiMoveSchema).max(15)

const explanationSchema = z.string().max(2000)

function refineSolutionLength(
  data: { moveCount?: number; solution?: string[] },
  ctx: z.RefinementCtx,
) {
  if (data.solution && data.solution.length > 0 && data.moveCount !== undefined) {
    if (data.solution.length !== data.moveCount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['solution'],
        message: '正解手順の手数が問題の手数と合いません',
      })
    }
  }
}

/** 一覧のクエリ */
export const listTsumeshogiQuerySchema = z.object({
  moveCount: z.coerce.number().int().min(1).max(15).optional(),
  status: tsumeshogiStatusSchema.optional(),
})

/** 作成 */
export const createTsumeshogiSchema = z
  .object({
    sfen: tsumeshogiSfenSchema,
    moveCount: moveCountSchema,
    status: tsumeshogiStatusSchema.default('draft'),
    solution: solutionSchema.default([]),
    explanation: explanationSchema.default(''),
  })
  .superRefine(refineSolutionLength)

/** 更新（送った項目だけ変える） */
export const updateTsumeshogiSchema = z
  .object({
    sfen: tsumeshogiSfenSchema.optional(),
    moveCount: moveCountSchema.optional(),
    status: tsumeshogiStatusSchema.optional(),
    solution: solutionSchema.optional(),
    explanation: explanationSchema.optional(),
  })
  .superRefine(refineSolutionLength)

/** 並べ替え（手数ごと。並べたい順の ID をすべて） */
export const reorderTsumeshogiSchema = z.object({
  moveCount: moveCountSchema,
  orderedIds: z.array(z.string().min(1)).min(1),
})

export type ListTsumeshogiQuery = z.infer<typeof listTsumeshogiQuerySchema>
export type CreateTsumeshogiInput = z.infer<typeof createTsumeshogiSchema>
export type UpdateTsumeshogiInput = z.infer<typeof updateTsumeshogiSchema>
export type ReorderTsumeshogiInput = z.infer<typeof reorderTsumeshogiSchema>
export type TsumeshogiStatus = z.infer<typeof tsumeshogiStatusSchema>
