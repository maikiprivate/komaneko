/**
 * 第5章「中盤の戦い方」の応用・実戦の局面の置き場（chubanBank.json）と、その読み方
 *
 * 局面は chubanMine.ts が、やねうら王で読んで選ぶ（両方の玉があり、正解がほかのどの手より200点以上よく、
 * 正解で負けない。手順は ▲正解 △相手の最善 ▲次の正解 の3手）。問題作り（patterns/chubanApplied.ts）は
 * ここを読むだけなので、やねうら王がない Mac でも同じ問題ができる。
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import type { BoardState, PieceType, Player, Position } from '../../../src/lib/shogi/types'
import { legalMoves } from '../board'

export const BANK_PATH = join(import.meta.dirname, 'chubanBank.json')

/** 考え方（どんな手を教えるか） */
export const CONCEPTS = [
  'junban',
  'honmono',
  'uchiFork',
  'tokin',
  'tataki',
  'tare',
  'tsukisute',
  'nari',
  'mise',
  'ryoutori',
] as const
export type Concept = (typeof CONCEPTS)[number]

export interface BankEntry {
  concept: Concept
  sfen: string
  /** ▲正解 △相手の最善 ▲次の正解（USI） */
  line: string[]
  /** 正解だけを読んだ点数（先手から見て） */
  answer: number
  /** 正解でない手だけを読んだ、いちばんよい手 */
  other: { move: string; score: number } | null
  /** 3手目の正解だけを読んだ点数 */
  answer2: number
  other2: { move: string; score: number } | null
  /** 相手の応手（相手から見た点数。second は2番目の手） */
  reply: { move: string; score: number; second: number | null }
  /** はじめの局面の読み筋 */
  pv: string[]
  /** まぎれの手と、そのあとの相手の最善の読み筋（pv[0] は相手の手）。score は先手から見て */
  decoy: { move: string; pv: string[]; score: number } | null
  nodes: number
  /** 使わない理由（やねうら王の点検で「要確認」になった局面など）。段の分け方には数える */
  skip?: string
}

let bank: BankEntry[] | null = null
export function bankEntries(concept: Concept): BankEntry[] {
  bank ??= JSON.parse(readFileSync(BANK_PATH, 'utf8')) as BankEntry[]
  return bank.filter((e) => e.concept === concept)
}

/** 駒の点数（第3章・第5章のスライドと同じ。成駒は元の駒、と金は歩、馬・龍は角・飛車） */
export const VALUE: Record<PieceType, number> = {
  fu: 1,
  kyo: 3,
  kei: 4,
  gin: 5,
  kin: 6,
  kaku: 8,
  hi: 10,
  ou: 100,
  to: 1,
  narikyo: 3,
  narikei: 4,
  narigin: 5,
  uma: 8,
  ryu: 10,
}

const DROP: Record<string, PieceType> = {
  P: 'fu',
  L: 'kyo',
  N: 'kei',
  S: 'gin',
  G: 'kin',
  B: 'kaku',
  R: 'hi',
}

const sqOf = (file: string, rank: string): Position => ({
  row: rank.charCodeAt(0) - 97,
  col: 9 - Number(file),
})

/** USI の手を、動かす元・行き先・打つ駒・成るかに分ける */
export function parseUsi(usi: string): {
  from?: Position
  to: Position
  drop?: PieceType
  promote: boolean
} {
  if (usi[1] === '*') return { to: sqOf(usi[2], usi[3]), drop: DROP[usi[0]], promote: false }
  return {
    from: sqOf(usi[0], usi[1]),
    to: sqOf(usi[2], usi[3]),
    promote: usi.endsWith('+'),
  }
}

/** 局面に USI の手を指す（合法でなければ null） */
export function applyUsi(state: BoardState, usi: string, player: Player): BoardState | null {
  const turn = { ...state, turn: player } as BoardState
  const m = legalMoves(turn, player).find((x) => x.sfen === usi)
  if (!m) return null
  return applyMove(turn, m.move)
}
