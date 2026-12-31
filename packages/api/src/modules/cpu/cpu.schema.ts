/**
 * サーバーの CPU API 用 Zod スキーマ
 */

import { z } from 'zod'

import { SERVER_CPU_LEVEL_IDS } from './cpu.levels.js'

/** 1つの接続元から1分に聞ける数（1局で1分に60手も指すことはない） */
export const CPU_PER_MINUTE_LIMIT = 60

/** 1局の手数の上限（これより長い対局は受けない） */
export const CPU_MAX_MOVES = 600

/** USI の指し手（"7g7f" "2b3c+" "P*5e"） */
export const USI_MOVE_PATTERN = /^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/

export const cpuMoveSchema = z.object({
  level: z.enum(SERVER_CPU_LEVEL_IDS),
  /** はじめの局面（SFEN）。省略すると平手の初期局面 */
  sfen: z.string().max(200).optional(),
  /** はじめの局面からの指し手（USI） */
  moves: z.array(z.string().regex(USI_MOVE_PATTERN)).max(CPU_MAX_MOVES),
})

export type CpuMoveInput = z.infer<typeof cpuMoveSchema>
