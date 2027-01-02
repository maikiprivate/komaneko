/**
 * 第1章「駒とルール」の応用・実戦の局面の置き場（komaRulesBank.json）と、その読み方
 *
 * 局面は komaRulesMine.ts が、やねうら王で読んで選ぶ（両方の玉があり、正解がほかのどの手より200点以上よく、
 * 正解で負けない。手順は ▲正解 △相手の最善 ▲次の正解 の3手）。問題作り（patterns/komaRulesApplied.ts）は
 * ここを読むだけなので、やねうら王がない Mac でも同じ問題ができる。
 *
 * 第1章は、習う順に使える駒とルールが増える。局面ごとに「どの段階から出せるか」（stage）を、局面と手順から決める:
 * - A: 玉・歩・香・桂（ユニット「歩・香・桂」）
 * - B: ＋金・銀（ユニット「金・銀」）
 * - C: ＋飛車・角（ユニット「飛車・角」と練習: 駒の動き）
 * - D: ＋持ち駒を打つ（ユニット「取る・打つ」）
 * - E: ＋成る（ユニット「成る・成らない」）
 * - F: ＋王手（ユニット「反則」の王手から）
 * 手順（正解の3手と、解説に書くまぎれの手順）に、まだ習っていない駒・打つ手・成る手・王手が出る局面は、その段階では使わない。
 * このファイルは chubanBank.ts（第5章）と同じ形で、第1章の作業がほかの章のファイルにさわらないよう別に置いた。
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../../src/lib/shogi/rules'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Player, Position } from '../../../src/lib/shogi/types'
import { legalMoves } from '../board'

export const BANK_PATH = join(import.meta.dirname, 'komaRulesBank.json')

/** 考え方（どんな手を教えるか） */
export const CONCEPTS = [
  /** タダの駒を取る（取り返される高い駒がまぎれ） */
  'tada',
  /** 取り返されても得な取り方（安い駒で高い駒を取る） */
  'koukan',
  /** ねらわれた駒を逃がす */
  'nigeru',
  /** 盤の駒で両取り */
  'ryoutori',
  /** 持ち駒を打って両取り */
  'uchiFork',
  /** 飛車を成りこむ（龍を作る） */
  'nari',
  /** 角を成りこむ（馬を作る） */
  'uma',
  /** と金を作る */
  'tokin',
  /** 王手をかわす */
  'oute',
  /** 序盤の局面で、相手のミスをとがめる（初形から数手の局面） */
  'joban',
] as const
export type Concept = (typeof CONCEPTS)[number]

export const STAGES = ['A', 'B', 'C', 'D', 'E', 'F'] as const
export type Stage = (typeof STAGES)[number]

const ALL: PieceType[] = [
  'ou',
  'fu',
  'kyo',
  'kei',
  'kin',
  'gin',
  'hi',
  'kaku',
  'to',
  'narikyo',
  'narikei',
  'narigin',
  'uma',
  'ryu',
]

/** 段階ごとに盤に出してよい駒（成駒は E から） */
const STAGE_PIECES: Record<Stage, PieceType[]> = {
  A: ['ou', 'fu', 'kyo', 'kei'],
  B: ['ou', 'fu', 'kyo', 'kei', 'kin', 'gin'],
  C: ['ou', 'fu', 'kyo', 'kei', 'kin', 'gin', 'hi', 'kaku'],
  D: ['ou', 'fu', 'kyo', 'kei', 'kin', 'gin', 'hi', 'kaku'],
  E: ALL,
  F: ALL,
}
export const stagePieces = (s: Stage): PieceType[] => STAGE_PIECES[s]
export const stageIndex = (s: Stage) => STAGES.indexOf(s)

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
export function allEntries(): BankEntry[] {
  bank ??= JSON.parse(readFileSync(BANK_PATH, 'utf8')) as BankEntry[]
  return bank
}
export function bankEntries(concept: Concept): BankEntry[] {
  return allEntries().filter((e) => e.concept === concept)
}

/** 駒の点数（第1章のスライド「駒の点数」と同じ。成駒は元の駒、と金は歩、馬・龍は角・飛車） */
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

/** 局面の盤と持ち駒に出る駒の種類 */
function typesIn(st: BoardState): Set<PieceType> {
  const out = new Set<PieceType>()
  for (const row of st.board) for (const p of row) if (p) out.add(p.type)
  for (const side of ['sente', 'gote'] as const)
    for (const [t, n] of Object.entries(st.capturedPieces[side])) if (n) out.add(t as PieceType)
  return out
}

/** 手順を指して、出てくる駒・打つ手・成る手・王手を集める（指せない手があれば null） */
function featuresOf(sfen: string, moves: string[]) {
  let st = parseSfen(sfen)
  const types = typesIn(st)
  const hand =
    Object.values(st.capturedPieces.sente).some((n) => !!n) ||
    Object.values(st.capturedPieces.gote).some((n) => !!n)
  let drop = false
  let promote = false
  let check = isCheck(st.board, 'sente') || isCheck(st.board, 'gote')
  // 自分の番の局面で、成る手を選べる（成る・成らないの選択が出る）なら、成るを習ってから
  const canPromote = (x: BoardState) =>
    legalMoves({ ...x, turn: 'sente' }, 'sente').some((m) => m.sfen.endsWith('+'))
  let promoteChoice = canPromote(st)
  for (const [i, usi] of moves.entries()) {
    const player: Player = i % 2 === 0 ? 'sente' : 'gote'
    const m = parseUsi(usi)
    const next = applyUsi(st, usi, player)
    if (!next) return null
    if (m.drop) drop = true
    // 成る手と、成れるのに成らない手（棋譜に「不成」と出る）は、成るを習ってから
    const piece = m.from ? st.board[m.from.row][m.from.col]?.type : undefined
    const zone = (p: Position) => (player === 'sente' ? p.row <= 2 : p.row >= 6)
    if (m.promote) promote = true
    else if (
      m.from &&
      piece &&
      ['fu', 'kyo', 'kei', 'gin', 'kaku', 'hi'].includes(piece) &&
      (zone(m.from) || zone(m.to))
    )
      promote = true
    if (isCheck(next.board, player === 'sente' ? 'gote' : 'sente')) check = true
    for (const t of typesIn(next)) types.add(t)
    st = next
    if (player === 'gote' && i < moves.length - 1 && canPromote(st)) promoteChoice = true
  }
  return { types, hand, drop, promote: promote || promoteChoice, check }
}

/** 解説に書くまぎれの手順（まぎれの手と、相手の読み筋の3手） */
export const decoyMoves = (e: BankEntry): string[] =>
  e.decoy ? [e.decoy.move, ...e.decoy.pv.slice(0, 3)] : []

/** 局面と手順（正解・まぎれ）に出てくる駒の種類 */
export function entryTypes(e: BankEntry): Set<PieceType> {
  const a = featuresOf(e.sfen, e.line)
  const d = e.decoy ? featuresOf(e.sfen, decoyMoves(e)) : null
  return new Set([...(a?.types ?? []), ...(d?.types ?? [])])
}

/**
 * 局面を出せるいちばん早い段階（正解の手順と、まぎれの手順の両方で見る）。出せなければ null
 */
export function stageOf(e: Pick<BankEntry, 'sfen' | 'line' | 'decoy'>): Stage | null {
  const a = featuresOf(e.sfen, e.line)
  const d = e.decoy ? featuresOf(e.sfen, decoyMoves(e as BankEntry)) : null
  if (!a || (e.decoy && !d)) return null
  const types = new Set([...a.types, ...(d?.types ?? [])])
  const drop = a.drop || a.hand || !!d?.drop
  const promote = a.promote || !!d?.promote
  const check = a.check || !!d?.check
  const piecesOk = (s: Stage) => [...types].every((t) => STAGE_PIECES[s].includes(t))
  if (check) return 'F'
  if (promote || !piecesOk('D')) return piecesOk('E') ? 'E' : null
  if (drop) return 'D'
  for (const s of ['A', 'B', 'C'] as const) if (piecesOk(s)) return s
  return null
}

/** 難しさの確かめの候補の手の数（王手されている局面は、かわす手が少ないので 4。第2章のかわし方は 2〜8） */
export function minCandidatesOf(concept: Concept): number | undefined {
  return concept === 'oute' ? 4 : undefined
}
