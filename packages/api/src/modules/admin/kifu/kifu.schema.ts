/**
 * 参考棋譜 管理APIの Zod スキーマ
 */

import { z } from 'zod'

import { ATTACKS, CASTLES, MATCHUPS, STYLES } from './kifu.classify.js'

export const KIFU_SOURCES = ['floodgate', 'manual', 'yaneuraou'] as const
export const KIFU_RESULTS = ['sente', 'gote', 'draw', 'unknown'] as const
export const KIFU_SORTS = ['newest', 'oldest', 'longest', 'shortest'] as const

const sideSchema = z.enum(['any', 'sente', 'gote']).default('any')
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: '日付は YYYY-MM-DD' })
const optionalInt = (min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).optional()

/** 一覧の絞り込み（クエリ文字列） */
export const listKifuQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(200).default(50),
  source: z.enum(KIFU_SOURCES).optional(),
  /** 戦型と、どちらの側か（any = どちらかの側） */
  style: z.enum(STYLES).optional(),
  styleSide: sideSchema,
  matchup: z.enum(MATCHUPS).optional(),
  /** 囲いと、どちらの側か */
  castle: z.enum(CASTLES).optional(),
  castleSide: sideSchema,
  /** 攻め方と、どちらの側か */
  attack: z.enum(ATTACKS).optional(),
  attackSide: sideSchema,
  /** やねうら王で作った棋譜の戦法（key） */
  strategy: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{1,60}$/)
    .optional(),
  minMoves: optionalInt(0, 10000),
  maxMoves: optionalInt(0, 10000),
  /** レーティング（両者とも。どちらかにレーティングがない対局は、指定すると出ない） */
  minRate: optionalInt(-10000, 10000),
  maxRate: optionalInt(-10000, 10000),
  /** 対局日（日本時間）。from 以上 to 以下 */
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  result: z.enum(KIFU_RESULTS).optional(),
  /** 対局者の名前（一部でよい） */
  q: z.string().trim().max(100).optional(),
  sort: z.enum(KIFU_SORTS).default('newest'),
})
export type ListKifuQuery = z.infer<typeof listKifuQuerySchema>

/** 棋譜の文字（貼り付け・ファイルの中身） */
const kifuTextSchema = z.string().min(1).max(500_000)

export const previewKifuSchema = z.object({ text: kifuTextSchema })
export type PreviewKifuInput = z.infer<typeof previewKifuSchema>

/** 1局を取り込む（出典は必ず書く） */
export const createKifuSchema = z.object({
  text: kifuTextSchema,
  sourceNote: z.string().trim().min(1, { message: '出典を書いてください' }).max(500),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
  note: z.string().max(2000).default(''),
})
export type CreateKifuInput = z.infer<typeof createKifuSchema>
