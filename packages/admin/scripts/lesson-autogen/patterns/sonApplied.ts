/**
 * コース「損をしない」（入門 第3章）の応用・実戦の型（docs/plans/lesson-volume-up.md。第2章 outeTsumiApplied.ts と同じ作り方）
 *
 * 5つの決まり（オーナー決定）:
 * 1. 指示文で答え（駒・向き・マス）を言わない。何をねらうか（得をする・ねらいを防ぐ・詰ます）だけ言う
 * 2. 応用からは玉を置く（遠くの隅に、金・銀・歩で守った相手の玉。自分の玉も遠くの隅）。実戦は囲いの形
 * 3. 相手の応手をつける（取り合い・両取りは ▲ → △ → ▲ の3手。受けは1手で、相手の次の手を解説に棋譜で書く）
 * 4. 正解は、駒の損得の読み（4手＋取り合い）で、ほかのどの手より歩2枚分以上よい手が1つ。
 *    さいごにやねうら王（content-audit/yaneuraou/son.ts）で、正解がほかのどの手よりも150点以上よく、正解で負けにならない局面だけを使う。
 *    3手の問題は、相手の応手がやねうら王でも最善に近く（100点以内）、3手目も同じ基準で1つに決まる
 * 5. 解説に理由を書く。相手の次の手は棋譜（△○○）で書き、まぎれの手は何をされるか（△○○と◯を取られる）と点数の差し引きを書く
 *
 * 正解が2つ（同じ手の成・不成）のときは、どちらも指示文に合い、解説は「成っても成らなくてもよい」と書く。3手の問題では2つにしない。
 */

import type { MoveHint } from '@komaneko/shared'
import * as positionNs from '../../../../app/lib/cpu/engine/position'
import { isCheck } from '../../../src/lib/shogi/rules'
import type { CapturedPieces, PieceType, Position } from '../../../src/lib/shogi/types'
import {
  encodeUsi,
  moveKey,
  parseSfen as parseAppSfen,
  toJapanese,
  toUsi,
} from '../../content-audit/engine'
import {
  fromState,
  rootScores,
  legalMoves as searchMoves,
  senteMaterial,
} from '../../content-audit/matSearch'
import {
  SON_MARGIN as ENGINE_MARGIN,
  SON_WON,
  type SonRead,
  readSon,
  sonJudge,
} from '../../content-audit/yaneuraou/son'
import { isMate } from '../../content-audit/yaneuraou/usi'
import { unwrap } from '../appLogic'
import { type Placement, inBoard, samePos, squareName } from '../board'
import type { LegalMove, Level, Pattern, PatternContext, Sampled, Step } from '../generator'
import type { Rng } from '../rng'
import { soundIssues, soundnessEnabled } from '../soundness'
import { PIECE_LABEL } from './rule'
import { withinSet } from './winningPatterns'

const S = 'sente' as const
const G = 'gote' as const
const position = unwrap(positionNs, 'SearchPosition')
type SearchPosition = positionNs.SearchPosition

// =============================================================================
// 駒の損得の読み
// =============================================================================

/** 読む手数（根の手を含む。その先は取り合いだけ読む） */
export const SON_DEPTH = 2
/** 正解が、2番目の手よりこれだけよい（歩2枚分） */
export const SON_MARGIN = 2

/** 探索の駒の種類（0〜14）の名前と価値（歩 = 1。成駒は元の駒） */
const NAME = [
  '',
  '歩',
  '香',
  '桂',
  '銀',
  '金',
  '角',
  '飛車',
  '玉',
  'と金',
  '成香',
  '成桂',
  '成銀',
  '馬',
  '龍',
]
const VALUE = [0, 1, 3, 4, 5, 6, 8, 10, 0, 1, 3, 4, 5, 8, 10]
/**
 * 解説で言う駒の点数（アプリの駒の価値 app/lib/shogi/pieceValue.ts と同じ。成った駒は、と金7・成香6・成桂6・成銀6・馬10・龍12）。
 * 読み（VALUE）は、成った駒を取ると元の駒の持ち駒になる数え方。解説の差し引きは、この点数で数える
 */
const DISPLAY = [0, 1, 3, 4, 5, 6, 8, 10, 0, 7, 6, 6, 6, 10, 12]

const posOf = (sfen: string): SearchPosition => fromState({ ...parseAppSfen(sfen), turn: 'sente' })
const keyOfUsi = (usi: string) => moveKey(encodeUsi(usi))
const moveTo = (m: number) => position.moveTo(m)

interface Scores {
  /** 手のかぎ（成・不成は同じ） → 点（先手から見た駒の損得。詰みは ±1000 前後） */
  byKey: Map<string, number>
  base: number
}

const scoreCache = new Map<string, Scores>()

/** 根の手ごとの点（先手から見た値）。sfen は先手の番の局面 */
function scoresOf(sfen: string, prefix: string[] = []): Scores {
  const k = `${sfen}|${prefix.join(' ')}`
  const hit = scoreCache.get(k)
  if (hit) return hit
  const pos = posOf(sfen)
  for (const m of prefix) pos.doMove(encodeUsi(m))
  const sign = pos.side === 0 ? 1 : -1
  const byKey = new Map<string, number>()
  for (const [m, s] of rootScores(pos, SON_DEPTH, 2_000_000)) {
    const key = moveKey(m)
    byKey.set(key, Math.max(byKey.get(key) ?? Number.NEGATIVE_INFINITY, s))
  }
  const out = { byKey, base: sign * senteMaterial(pos) }
  scoreCache.set(k, out)
  return out
}

/** 手番の側から見て、いちばんよい手（かぎ）と点、2番目の点 */
function bestOf(sc: Scores): { key: string; best: number; second: number; count: number } {
  let key = ''
  let best = Number.NEGATIVE_INFINITY
  for (const [k, s] of sc.byKey)
    if (s > best) {
      best = s
      key = k
    }
  const count = [...sc.byKey.values()].filter((s) => s === best).length
  const second = Math.max(
    Number.NEGATIVE_INFINITY,
    ...[...sc.byKey].filter(([k]) => k !== key).map(([, s]) => s),
  )
  return { key, best, second, count }
}

/** 局面（prefix のあと）の手番の側の、かぎが key の手（成・不成の両方） */
function movesOfKey(sfen: string, prefix: string[], key: string): string[] {
  const pos = posOf(sfen)
  for (const m of prefix) pos.doMove(encodeUsi(m))
  return searchMoves(pos)
    .filter((m) => moveKey(m) === key)
    .map((m) => toUsi(m))
}

const qbufs = Array.from({ length: 16 }, () => new Int32Array(700))
const qscratch = new Int32Array(700)

/** 取り合いだけの読み（取らずに止めてもよい）。手番の側から見た駒の損得と、読み筋 */
function qsearch(
  pos: SearchPosition,
  alpha0: number,
  beta: number,
  ply: number,
  pv: number[],
): number {
  const stand = (pos.side === 0 ? 1 : -1) * senteMaterial(pos)
  pv.length = 0
  // 点検の静止探索（matSearch の quiesce）と同じく8手まで。成る手も読む
  if (ply >= 8) return stand
  if (stand >= beta) return stand
  let best = stand
  let alpha = Math.max(alpha0, stand)
  const buf = qbufs[ply]
  const n = pos.generate(buf, true)
  const moves = Array.from(buf.subarray(0, n)).sort(
    (a, b) => VALUE[pos.board[moveTo(b)] & 15] - VALUE[pos.board[moveTo(a)] & 15],
  )
  const child: number[] = []
  for (const m of moves) {
    pos.doMove(m)
    if (!pos.wasLegal(m, qscratch)) {
      pos.undoMove(m)
      continue
    }
    const sc = -qsearch(pos, -beta, -alpha, ply + 1, child)
    pos.undoMove(m)
    if (sc > best) {
      best = sc
      pv.length = 0
      pv.push(m, ...child)
      if (sc > alpha) alpha = sc
      if (alpha >= beta) break
    }
  }
  return best
}

/** 取り合いの読み筋（prefix のあと、取る手だけ。取らずに止める所まで） */
function captureLine(sfen: string, prefix: string[], max = 8): string[] {
  const pos = posOf(sfen)
  for (const m of prefix) pos.doMove(encodeUsi(m))
  const pv: number[] = []
  qsearch(pos, -100000, 100000, 0, pv)
  const out: string[] = []
  const done: number[] = []
  for (const m of pv.slice(0, max)) {
    out.push(toUsi(m))
    pos.doMove(m)
    done.push(m)
  }
  for (let i = done.length - 1; i >= 0; i--) pos.undoMove(done[i])
  return out
}

/**
 * 先手が指したあと（後手の番）の読み筋: 後手のいちばんよい手（1手読んで、その先は取り合い）と、そのあとの取り合い。
 * 根を2手読んだ点（scoresOf）と、読み筋の駒の損得が同じになる
 */
function tailLine(sfen: string, prefix: string[]): string[] {
  const pos = posOf(sfen)
  for (const m of prefix) pos.doMove(encodeUsi(m))
  let bm = 0
  let bs = Number.NEGATIVE_INFINITY
  let bcap = false
  for (const [m, v] of rootScores(pos, 1, 2_000_000)) {
    const cap = !!pos.board[moveTo(m)]
    if (v > bs || (v === bs && cap && !bcap)) [bm, bs, bcap] = [m, v, cap]
  }
  if (!Number.isFinite(bs)) return []
  const r = toUsi(bm)
  const rest = captureLine(sfen, [...prefix, r])
  if (!bcap && rest.length === 0) return []
  return [r, ...rest]
}

/** 手順の棋譜（▲△つき。同じマスなら「同」）と、取った駒・取られた駒（先手から見て） */
function describe(
  sfen: string,
  prefix: string[],
  moves: string[],
): { kifu: string[]; gained: number[]; lost: number[]; net: number; mat: number } {
  const pos = posOf(sfen)
  let prevTo = -1
  for (const m of prefix) {
    const mv = encodeUsi(m)
    prevTo = moveTo(mv)
    pos.doMove(mv)
  }
  const kifu: string[] = []
  const gained: number[] = []
  const lost: number[] = []
  const done: number[] = []
  const mat0 = senteMaterial(pos)
  for (const u of moves) {
    const mv = encodeUsi(u)
    const mark = pos.side === 0 ? '▲' : '△'
    const ja = toJapanese(pos, mv)
    const to = moveTo(mv)
    const text = to === prevTo && !position.isDrop(mv) ? `同${ja.slice(2)}` : ja
    kifu.push(`${mark}${text}`)
    const cap = pos.board[to]
    if (cap) (pos.side === 0 ? gained : lost).push(cap & 15)
    prevTo = to
    pos.doMove(mv)
    done.push(mv)
  }
  const mat = senteMaterial(pos) - mat0
  for (let i = done.length - 1; i >= 0; i--) pos.undoMove(done[i])
  const sum = (xs: number[]) => xs.reduce((a, c) => a + DISPLAY[c], 0)
  // net は取った駒の点 − 取られた駒の点（解説で言う数）。mat は読みの点（取った駒は持ち駒にもなるので、ほぼ2倍）
  return { kifu, gained, lost, net: sum(gained) - sum(lost), mat }
}

const names = (xs: number[]) => xs.map((c) => NAME[c]).join('と')
const points = (xs: number[]) => xs.reduce((a, c) => a + DISPLAY[c], 0)

/** 差し引きの言い方（「金6点を取って、銀5点を取られる。差し引き1点の得」） */
function tally(gained: number[], lost: number[]): string {
  const g = points(gained)
  const l = points(lost)
  if (gained.length === 0 && lost.length === 0) return '駒の損得はないにゃ。'
  if (lost.length === 0) return `${names(gained)}の${g}点をタダで取れるにゃ。`
  if (gained.length === 0) return `${names(lost)}の${l}点を取られるだけにゃ。`
  const net = g - l
  const verdict = net > 0 ? `${net}点の得` : net < 0 ? `${-net}点の損` : '損得なし'
  return `${names(gained)}で${g}点を取って、${names(lost)}で${l}点を取られるから、差し引き${verdict}にゃ。`
}

// =============================================================================
// 局面の部品
// =============================================================================

const at = (file: number, rank: number): Position => ({ row: rank - 1, col: 9 - file })
const sqOf = (row: number, col: number): Position => ({ row, col })

function findKing(ctx: PatternContext, owner: 'sente' | 'gote'): Position | null {
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const p = ctx.state.board[row][col]
      if (p?.type === 'ou' && p.owner === owner) return sqOf(row, col)
    }
  return null
}

const free = (placements: Placement[], p: Position) =>
  inBoard(p) && !placements.some((x) => samePos(x.pos, p))

const SET_LIMIT: Record<string, number> = {
  fu: 18,
  kyo: 4,
  kei: 4,
  gin: 4,
  kin: 4,
  kaku: 2,
  hi: 2,
  ou: 2,
}
const UNPROMOTED: Partial<Record<PieceType, PieceType>> = {
  to: 'fu',
  narikyo: 'kyo',
  narikei: 'kei',
  narigin: 'gin',
  uma: 'kaku',
  ryu: 'hi',
}

/** 置けたら置く（二歩・行き所のない駒になる所には置かない） */
function put(placements: Placement[], type: PieceType, owner: 'sente' | 'gote', pos: Position) {
  if (!free(placements, pos)) return false
  if (
    type === 'fu' &&
    placements.some((x) => x.type === 'fu' && x.owner === owner && x.pos.col === pos.col)
  )
    return false
  const last = owner === S ? pos.row : 8 - pos.row
  if ((type === 'fu' || type === 'kyo') && last === 0) return false
  if (type === 'kei' && last <= 1) return false
  // 駒1組より多くしない
  const base = (t: PieceType) => UNPROMOTED[t] ?? t
  const n = placements.filter((x) => base(x.type) === base(type)).length
  if (n >= SET_LIMIT[base(type)]) return false
  placements.push({ type, owner, pos })
  return true
}

/** 玉と守り（金・銀・歩）。side: 'left' は9筋側、'right' は1筋側 */
function camp(placements: Placement[], owner: 'sente' | 'gote', side: 'left' | 'right', rng: Rng) {
  const back = owner === G ? 0 : 8
  const step = owner === G ? 1 : -1
  const col = side === 'left' ? rng.int(0, 1) : rng.int(7, 8)
  const inner = side === 'left' ? col + 1 : col - 1
  put(placements, 'ou', owner, sqOf(back, col))
  put(placements, 'kin', owner, sqOf(back + step, inner))
  put(placements, 'gin', owner, sqOf(back + step, col))
  put(placements, 'fu', owner, sqOf(back + 2 * step, col))
  put(placements, 'fu', owner, sqOf(back + 2 * step, inner))
  if (rng.next() < 0.5)
    put(placements, 'fu', owner, sqOf(back + 2 * step, side === 'left' ? col + 2 : col - 2))
}

/** 囲い（実戦の形。いくつかの駒は、はがれている） */
interface Slot {
  type: PieceType
  square: [number, number]
  prob?: number
}
const GOTE_CASTLES: { king: [number, number]; side: 'left' | 'right'; slots: Slot[] }[] = [
  {
    // 美濃囲い（後手。8筋側）
    king: [8, 2],
    side: 'left',
    slots: [
      { type: 'gin', square: [7, 2], prob: 0.8 },
      { type: 'kin', square: [6, 1], prob: 0.9 },
      { type: 'kin', square: [5, 2], prob: 0.6 },
      { type: 'kei', square: [8, 1], prob: 0.8 },
      { type: 'kyo', square: [9, 1], prob: 0.9 },
      { type: 'fu', square: [9, 3], prob: 0.8 },
      { type: 'fu', square: [8, 3], prob: 0.8 },
      { type: 'fu', square: [7, 3], prob: 0.7 },
    ],
  },
  {
    // 舟囲い（後手。2筋側）
    king: [3, 2],
    side: 'right',
    slots: [
      { type: 'kin', square: [4, 1], prob: 0.9 },
      { type: 'kin', square: [5, 2], prob: 0.6 },
      { type: 'gin', square: [3, 1], prob: 0.6 },
      { type: 'kei', square: [2, 1], prob: 0.8 },
      { type: 'kyo', square: [1, 1], prob: 0.9 },
      { type: 'fu', square: [2, 3], prob: 0.8 },
      { type: 'fu', square: [1, 3], prob: 0.8 },
      { type: 'fu', square: [3, 3], prob: 0.6 },
    ],
  },
  {
    // 矢倉囲い（後手。2筋側）
    king: [2, 2],
    side: 'right',
    slots: [
      { type: 'kin', square: [3, 2], prob: 0.9 },
      { type: 'gin', square: [3, 3], prob: 0.7 },
      { type: 'kin', square: [4, 3], prob: 0.6 },
      { type: 'kyo', square: [1, 1], prob: 0.9 },
      { type: 'kei', square: [2, 1], prob: 0.8 },
      { type: 'fu', square: [1, 3], prob: 0.8 },
      { type: 'fu', square: [2, 4], prob: 0.6 },
      { type: 'fu', square: [3, 4], prob: 0.6 },
    ],
  },
]
const SENTE_CASTLES: { king: [number, number]; side: 'left' | 'right'; slots: Slot[] }[] = [
  {
    // 美濃囲い（先手。2筋側）
    king: [2, 8],
    side: 'right',
    slots: [
      { type: 'gin', square: [3, 8], prob: 0.9 },
      { type: 'kin', square: [4, 9], prob: 0.9 },
      { type: 'kin', square: [5, 8], prob: 0.6 },
      { type: 'kei', square: [2, 9], prob: 0.9 },
      { type: 'kyo', square: [1, 9], prob: 0.9 },
      { type: 'fu', square: [1, 7], prob: 0.8 },
      { type: 'fu', square: [2, 7], prob: 0.8 },
      { type: 'fu', square: [3, 7], prob: 0.7 },
    ],
  },
  {
    // 舟囲い（先手。8筋側）
    king: [7, 8],
    side: 'left',
    slots: [
      { type: 'kin', square: [6, 9], prob: 0.9 },
      { type: 'kin', square: [5, 8], prob: 0.6 },
      { type: 'gin', square: [7, 9], prob: 0.7 },
      { type: 'kei', square: [8, 9], prob: 0.9 },
      { type: 'kyo', square: [9, 9], prob: 0.9 },
      { type: 'fu', square: [9, 7], prob: 0.8 },
      { type: 'fu', square: [8, 7], prob: 0.8 },
      { type: 'fu', square: [7, 7], prob: 0.6 },
    ],
  },
  {
    // 矢倉囲い（先手。8筋側）
    king: [8, 8],
    side: 'left',
    slots: [
      { type: 'kin', square: [7, 8], prob: 0.9 },
      { type: 'gin', square: [7, 7], prob: 0.8 },
      { type: 'kin', square: [6, 7], prob: 0.6 },
      { type: 'kei', square: [8, 9], prob: 0.8 },
      { type: 'kyo', square: [9, 9], prob: 0.9 },
      { type: 'fu', square: [9, 7], prob: 0.8 },
      { type: 'fu', square: [8, 6], prob: 0.6 },
      { type: 'fu', square: [7, 6], prob: 0.6 },
    ],
  },
]

function castle(
  placements: Placement[],
  owner: 'sente' | 'gote',
  rng: Rng,
  avoid: 'left' | 'right' | null,
): 'left' | 'right' {
  const list = (owner === G ? GOTE_CASTLES : SENTE_CASTLES).filter((c) => c.side !== avoid)
  const c = rng.pick(list)
  put(placements, 'ou', owner, at(c.king[0], c.king[1]))
  for (const s of c.slots)
    if (rng.next() < (s.prob ?? 1)) put(placements, s.type, owner, at(...s.square))
  return c.side
}

/** 玉を両方置く（応用: 遠くの隅の玉と守り、実戦: 囲い）。戦いの場所（cols）から遠い側に置く */
function kings(
  placements: Placement[],
  rng: Rng,
  real: boolean,
  fight: 'left' | 'right' | 'center',
) {
  const away = (): 'left' | 'right' =>
    fight === 'left' ? 'right' : fight === 'right' ? 'left' : rng.next() < 0.5 ? 'left' : 'right'
  if (real) {
    const g = castle(placements, G, rng, fight === 'center' ? null : fight)
    castle(placements, S, rng, fight === 'center' ? g : fight)
  } else {
    const g = away()
    camp(placements, G, g, rng)
    camp(placements, S, fight === 'center' ? (g === 'left' ? 'right' : 'left') : away(), rng)
  }
}

/** 戦いの場所のまわりに、駒を数枚足す */
function scatter(
  placements: Placement[],
  rng: Rng,
  owner: 'sente' | 'gote',
  types: PieceType[],
  count: number,
  rows: [number, number],
  cols: [number, number],
) {
  for (let i = 0; i < count; i++) {
    const type = rng.pick(types)
    for (let t = 0; t < 12; t++) {
      if (put(placements, type, owner, sqOf(rng.int(rows[0], rows[1]), rng.int(cols[0], cols[1]))))
        break
    }
  }
}

// =============================================================================
// 型の部品: 損得の読みとやねうら王で、正解が1つに決まる「次の一手」
// =============================================================================

/** 正解の手の種類 */
export type SonKind =
  /** タダの駒を取る */
  | 'free'
  /** 交換で得をする（取り返されても得） */
  | 'trade'
  /** 取る順番（安い駒から取る。3手） */
  | 'order'
  /** 利きの数をくらべて取る（3手） */
  | 'count'
  /** 2回目の取り合いまで数える（まぎれは2回目で損） */
  | 'second'
  /** ねらわれた駒を守る（逃げる・ひも・取る・合駒のどれでも） */
  | 'defend'
  /** 合駒で守る */
  | 'aigoma'
  /** 両取り（3手） */
  | 'fork'
  /** 割り打ちの銀（3手） */
  | 'wariuchi'
  /** 十字飛車（3手） */
  | 'juji'
  /** 王手◯◯（王手をしながら、ほかの駒をねらう。3手） */
  | 'oute'
  /** 両取りをかけられたときの受け */
  | 'forkDefense'
  /** 成駒の価値（と金・成駒を取る／と金を作る） */
  | 'promoted'

/** 3手の型か */
const THREE: SonKind[] = ['order', 'count', 'fork', 'wariuchi', 'juji', 'oute']
/** 受けの型か */
const DEFEND: SonKind[] = ['defend', 'aigoma', 'forkDefense']

/** 問題の意図（テスト用）。正解の手順と、駒の損得の読み（4手）の点 */
export interface SonAppliedMeta {
  kind: 'son-applied'
  son: SonKind
  /** 正解の手の点と、2番目の手の点（駒の損得。先手から見た値） */
  best: number
  second: number
  /** 3手の問題の3手目の点と、2番目の点 */
  best3?: number
  second3?: number
}

export interface Solved {
  /** 1手目（成・不成の両方が正解なら2つ） */
  m1: string[]
  r1?: string
  m3?: string[]
  best: number
  second: number
  best3?: number
  second3?: number
  /** 解説で言う、まぎれの手 */
  decoy: string | null
  /** 受けの問題: 相手がねらっていた手（先手がパスしたときの、相手のいちばんよい手） */
  threat?: string
}

const solvedCache = new Map<string, Solved | string>()
/** はじめの局面の駒の損得（先手から見て。取った駒は持ち駒にもなるので、歩1枚の得がほぼ2）の下限 */
const MIN_BASE = -6
/** やねうら王で確かめたあとの1手目（成・不成のうち残すもの） */
const engineKept = new Map<string, { m1: string[]; m3?: string[] }>()

export interface SonSpec {
  id: string
  description: string
  level: Level
  kind: SonKind
  sample(rng: Rng): Sampled
  instruction: string
  /** 3手目の前の指示文 */
  instruction3?: string
  hint: string
  /** 解説の最後の一言（考え方） */
  lesson: string
  /** 1手目が型に合うか（合わなければ理由）。s は正解の手順（3手の問題は相手の応手・3手目も） */
  fits?(ctx: PatternContext, m1: LegalMove, s: Solved): string | null
  /** 読む前の軽い絞り込み（合わなければ理由） */
  pre?(ctx: PatternContext): string | null
  /** 解説で言うまぎれの手（省略時は、いちばん高い駒を取る手 → 王手） */
  decoy?(ctx: PatternContext, s: Solved): string | null
  maxAttempts?: number
}

const isCaptureUsi = (ctx: PatternContext, usi: string) => {
  const m = ctx.legal.find((x) => x.sfen === usi)
  if (!m) return false
  return ctx.state.board[m.move.to.row][m.move.to.col]?.owner === G
}

/** 先手が指さない（パス）ときの、相手のいちばんよい取り合い */
function threatOf(sfen: string): { line: string[]; net: number } | null {
  const parts = sfen.split(' ')
  parts[1] = 'w'
  const gsfen = parts.join(' ')
  const pos = fromState({ ...parseAppSfen(gsfen), turn: 'gote' })
  if (pos.inCheck(0)) return null
  const sc = rootScores(pos, SON_DEPTH - 1, 2_000_000)
  let bm = 0
  let bs = Number.NEGATIVE_INFINITY
  for (const [m, s] of sc) if (s > bs) [bm, bs] = [m, s]
  if (!Number.isFinite(bs)) return null
  const base = -senteMaterial(pos)
  void gsfen
  const gain = bs - base
  if (!pos.board[moveTo(bm)]) return { line: [], net: 0 }
  return { line: [toUsi(bm)], net: -gain }
}

/** 相手の番にしたときに、相手がすぐ取れる手（USI） */
function threatText(sfen: string): { kifu: string; piece: string } | null {
  const t = threatOf(sfen)
  if (!t || t.line.length === 0 || t.net > -2) return null
  const parts = sfen.split(' ')
  parts[1] = 'w'
  const gsfen = parts.join(' ')
  const pos = fromState({ ...parseAppSfen(gsfen), turn: 'gote' })
  const mv = encodeUsi(t.line[0])
  const cap = pos.board[moveTo(mv)]
  return { kifu: `△${toJapanese(pos, mv)}`, piece: NAME[cap & 15] }
}

/** 1問を解く（正解・相手の応手・3手目）。解けなければ不採用の理由 */
function solve(spec: SonSpec, ctx: PatternContext): Solved | string {
  const sfen = ctx.sfen
  const pre = spec.pre?.(ctx)
  if (pre) return pre
  const sc = scoresOf(sfen)
  const { key, best, second, count } = bestOf(sc)
  if (count > 1) return 'いちばんよい手が2つ以上ある'
  if (best >= 900) return '詰ませる手がある'
  if (best <= -900) return 'どう指しても詰まされる'
  if (best - second < SON_MARGIN) return 'いちばんよい手と、ほかの手の差が小さい'
  // はじめから駒を大きく損している局面は、正解でも負けになりやすい（やねうら王で落ちる）
  if (sc.base < MIN_BASE) return 'はじめから駒を大きく損している'
  const m1all = movesOfKey(sfen, [], key)
  const m1 = ctx.legal.find((x) => x.sfen === m1all[0])
  if (!m1) return '正解の手がない'
  const gain = best - sc.base
  const defend = DEFEND.includes(spec.kind)
  if (defend) {
    // 受け: 何もしないと、相手に取り合いで歩2枚分以上得をされる。正解なら損をしない
    const t = threatOf(sfen)
    if (!t || t.net > -SON_MARGIN) return '相手のねらいがない'
    if (gain < 0) return '正解でも駒を損する'
  } else if (gain < SON_MARGIN) return '正解で得をしない'
  const out: Solved = { m1: m1all, best, second, decoy: null }
  if (THREE.includes(spec.kind)) {
    if (m1all.length > 1) return '1手目が成・不成の2つ'
    // 相手の応手は、駒の損得の読みでいちばんよい手
    const gsc = scoresOf(sfen, [m1all[0]])
    const g = bestOf(gsc)
    const replies = movesOfKey(sfen, [m1all[0]], g.key)
    if (replies.length === 0) return '相手の手がない'
    const r1 = replies[0]
    const s3 = scoresOf(sfen, [m1all[0], r1])
    const b3 = bestOf(s3)
    if (b3.count > 1 || b3.best - b3.second < SON_MARGIN) return '3手目が1つに決まらない'
    const m3 = movesOfKey(sfen, [m1all[0], r1], b3.key)
    const pos3 = posOf(sfen)
    pos3.doMove(encodeUsi(m1all[0]))
    pos3.doMove(encodeUsi(r1))
    if (!pos3.board[moveTo(encodeUsi(m3[0]))]) return '3手目が駒を取る手でない'
    out.r1 = r1
    out.m3 = m3
    out.best3 = b3.best
    out.second3 = b3.second
  }
  const fit = spec.fits?.(ctx, m1, out)
  if (fit) return fit
  out.decoy = spec.decoy ? spec.decoy(ctx, out) : decoyOf(ctx, key, sc)
  if (!out.decoy) return 'まぎれの手（取る手・王手）がない'
  if (!decoyText(sfen, out.decoy, sc)) return 'まぎれの手で何を損するかが読み筋にない'
  if (defend) out.threat = threatText(sfen)?.kifu
  if (defend && !out.threat) return '相手のねらいを棋譜で言えない'
  // 解説に書く正解の手順の損得が、読みと同じか
  const cl = correctLine(sfen, out)
  if (cl.kifu.length > 5) return '正解の取り合いが長すぎる'
  // 解説の点数（アプリの駒の価値）で数えても、正解の方がまぎれの手より得
  const dl = describe(sfen, [], [out.decoy, ...tailLine(sfen, [out.decoy])])
  if (!defend && cl.net <= dl.net) return '解説の点数で数えると、まぎれの手の方が得に見える'
  if (!defend && cl.net <= 0) return '解説の点数で数えると、正解で得をしない'
  const want = out.best3 !== undefined ? out.best3 - sc.base : gain
  if (!defend && cl.mat !== want) return '正解の得が、読み筋の取り合いで言えない'
  // 1手の問題で、取り返せる駒を取ったのに、読み筋で取り返さない（解説で「取り返せない」と言えない）
  if (!out.r1 && !defend && m1 && captures(ctx, m1) && cl.kifu.length === 1) {
    if (attackersOf(ctx, m1.move.to, 1).length > 0) return '取り返せるのに、読み筋で取り返さない'
  }
  return out
}

/**
 * 相手の応手と同じマスへ、同じ種類の別の駒も行ける（両取りされた2枚の金のどちらでも同じ所へ逃げられる）。
 * どちらの駒で指すのが自然かは読むたびに入れかわるので、使わない
 */
function twinReply(sfen: string, s: Solved): boolean {
  if (!s.r1 || s.r1.includes('*')) return false
  const pos = posOf(sfen)
  pos.doMove(encodeUsi(s.m1[0]))
  const r = encodeUsi(s.r1)
  const piece = pos.board[position.moveFrom(r)]
  return searchMoves(pos).some(
    (m) =>
      !position.isDrop(m) &&
      position.moveTo(m) === position.moveTo(r) &&
      position.moveFrom(m) !== position.moveFrom(r) &&
      pos.board[position.moveFrom(m)] === piece,
  )
}

/** 読んだ手のどれかに詰み（詰まし・詰まされ）がある（駒の損得の問題にしない） */
const hasMate = (r: SonRead) =>
  [...r.listed, ...(r.other ? [r.other] : [])].some((x) => isMate(x.score))

/**
 * 大きく勝っている局面（SON_WON より上）は、読むたびに点数が大きくゆれるので、
 * 正解とほかの手の差を、ふつうの2倍（やねうら王の基準 150点の2倍）あることにする
 */
function wideIssue(r: SonRead, keep: string[]): boolean {
  const best = Math.max(...r.listed.map((x) => x.score))
  if (best <= SON_WON) return false
  const kept = r.listed.filter((x) => keep.includes(x.move)).map((x) => x.score)
  const worst = Math.min(...kept)
  const rival = Math.max(
    r.other?.score ?? Number.NEGATIVE_INFINITY,
    ...r.listed.filter((x) => !keep.includes(x.move)).map((x) => x.score),
  )
  return rival > worst - 2 * ENGINE_MARGIN
}

/**
 * やねうら王で確かめる（応用・実戦。両方の玉がある局面）。通れば、正解に残す1手目（成・不成）を返す。
 * 読んでいない局面で、やねうら王もないときは確かめない（いつもの点検で見る）
 */
function engineCheck(sfen: string, s: Solved): { m1: string[]; m3?: string[] } | string {
  if (twinReply(sfen, s)) return '相手の応手と同じマスへ、同じ種類の別の駒も行ける'
  const r = readSon(sfen, [], s.m1)
  if (!r) return { m1: s.m1 }
  if (hasMate(r)) return 'やねうら王で読むと、詰みがある'
  const j = sonJudge(r)
  if (j.issue) return 'やねうら王で読むと、正解がはっきり1つに決まらない'
  if (wideIssue(r, j.keep))
    return 'やねうら王で読むと、大きく勝っている局面で、ほかの手との差が小さい'
  if (s.r1 && s.m3) {
    if (j.keep.length !== 1) return 'やねうら王で読むと、1手目が1つに決まらない'
    const rr = readSon(sfen, [j.keep[0]], [s.r1])
    if (!rr) return 'やねうら王で相手の応手を読めない'
    if (hasMate(rr)) return 'やねうら王で読むと、応手のあとに詰みがある'
    // 相手の応手が、やねうら王で相手のいちばんよい手（相手から見た点）。
    // 両取りで2枚の金のどちらが逃げるかのような、ほとんど同じ手が並ぶときは、読み方で入れかわりやすいので落とす
    const rs = rr.listed[0]?.score ?? Number.NEGATIVE_INFINITY
    if ((rr.other?.score ?? Number.NEGATIVE_INFINITY) > rs - 30)
      return 'やねうら王で読むと、相手の応手が自然でない'
    const r3 = readSon(sfen, [j.keep[0], s.r1], s.m3)
    if (!r3) return 'やねうら王で3手目を読めない'
    if (hasMate(r3)) return 'やねうら王で読むと、3手目に詰みがある'
    const j3 = sonJudge(r3)
    if (j3.issue || j3.keep.length === 0) return 'やねうら王で読むと、3手目が1つに決まらない'
    if (wideIssue(r3, j3.keep))
      return 'やねうら王で読むと、3手目のあと大きく勝っていて、ほかの手との差が小さい'
    return { m1: j.keep, m3: j3.keep }
  }
  return { m1: j.keep }
}

/** まぎれの手: 正解でない手のうち、解説で損を言える、いちばん高い駒を取る手 → 王手 */
function decoyOf(ctx: PatternContext, key: string, sc: Scores): string | null {
  const wrong = ctx.legal.filter((m) => keyOfUsi(m.sfen) !== key)
  const value = (m: LegalMove) => {
    const t = ctx.state.board[m.move.to.row][m.move.to.col]
    return t?.owner === G ? VALUE[engineType(t.type)] : 0
  }
  const caps = wrong.filter((m) => value(m) > 0).sort((a, b) => value(b) - value(a))
  for (const m of caps.slice(0, 4)) if (decoyText(ctx.sfen, m.sfen, sc)) return m.sfen
  const chk = wrong.filter((m) => {
    const pos = posOf(ctx.sfen)
    const mv = encodeUsi(m.sfen)
    pos.doMove(mv)
    const c = pos.inCheck(1)
    pos.undoMove(mv)
    return c
  })
  for (const m of chk.slice(0, 4)) if (decoyText(ctx.sfen, m.sfen, sc)) return m.sfen
  return caps[0]?.sfen ?? chk[0]?.sfen ?? null
}

const ENGINE_TYPE: Record<PieceType, number> = {
  fu: 1,
  kyo: 2,
  kei: 3,
  gin: 4,
  kin: 5,
  kaku: 6,
  hi: 7,
  ou: 8,
  to: 9,
  narikyo: 10,
  narikei: 11,
  narigin: 12,
  uma: 13,
  ryu: 14,
}
const engineType = (t: PieceType) => ENGINE_TYPE[t]

/** まぎれの手の解説（「△同金と取られて、差し引き3点の損」）。言えなければ null */
function decoyText(sfen: string, decoy: string, sc: Scores): string | null {
  const line = [decoy, ...tailLine(sfen, [decoy])]
  const d = describe(sfen, [], line)
  const gain = (sc.byKey.get(keyOfUsi(decoy)) ?? 0) - sc.base
  if (d.mat !== gain || d.net >= 0) return null
  // 相手に何かを取られる手順でないと、何をされるかが言えない
  if (d.lost.length === 0) return null
  if (d.kifu.length > 5) return null
  return `${d.kifu.slice(1).join(' ')}と進んで、${tally(d.gained, d.lost).replace(/にゃ。$/, '')}`
}

/** 正解の手順の取り合い（3手の問題は3手目まで。その先の取り合いも足す） */
function correctLine(sfen: string, s: Solved) {
  const head = s.r1 && s.m3 ? [s.m1[0], s.r1, s.m3[0]] : [s.m1[0]]
  const line = [...head, ...tailLine(sfen, head)]
  return { ...describe(sfen, [], line), line, head }
}

/** 正解の手の言い方（解説用。座標を使う） */
function moveText(ctx: PatternContext, usi: string): string {
  const m = ctx.legal.find((x) => x.sfen === usi)
  if (!m) return usi
  const to = squareName(m.move.to)
  if (m.move.type === 'drop') return `${to}に${PIECE_LABEL[m.move.piece]}を打つ`
  const piece = ctx.state.board[m.move.from.row][m.move.from.col]
  const name = piece ? PIECE_LABEL[piece.type] : ''
  const target = ctx.state.board[m.move.to.row][m.move.to.col]
  const promote = m.move.promote ? '（成る）' : ''
  if (target?.owner === G)
    return `${squareName(m.move.from)}の${name}で${to}の${PIECE_LABEL[target.type]}を取る${promote}`
  return `${squareName(m.move.from)}の${name}を${to}へ動かす${promote}`
}

/** 解説 */
function explain(spec: SonSpec, ctx: PatternContext, s: Solved): string {
  const sfen = ctx.sfen
  const sc = scoresOf(sfen)
  const head = `${moveText(ctx, s.m1[0])}のが正解にゃ。${s.m1.length > 1 ? '成っても成らなくてもよいにゃ。' : ''}`
  const cl = correctLine(sfen, s)
  const parts: string[] = [head]
  if (DEFEND.includes(spec.kind)) {
    parts.push(`相手は${s.threat}と取る手をねらっていたにゃ。`)
    const after = cl.kifu.slice(1)
    const back = after.length > 0 && isCaptureAfter(sfen, [s.m1[0]], cl.line[1])
    if (after.length === 0) parts.push('そのあと、相手にただで取られる駒がないにゃ。')
    else if (back) parts.push(`${after.join(' ')}と取り合っても、${tally(cl.gained, cl.lost)}`)
    else parts.push(`相手が${after.join(' ')}と進んでも、${tally(cl.gained, cl.lost)}`)
  } else if (s.r1 && s.m3) {
    const [k1, k2, k3raw, ...rest] = cl.kifu
    void k1
    // 3手目が成・不成の2つのときは、成・不成を言わない名前（どちらの正解にも合う）
    const k3 = (s.m3?.length ?? 0) > 1 ? k3raw.replace(/(不成|成)$/, '') : k3raw
    const r1cap = isCaptureAfter(sfen, [s.m1[0]], s.r1)
    parts.push(
      `${r1cap ? `${k2}と取られても` : `相手が${k2}と指しても`}、${k3}と取れるにゃ。${(s.m3?.length ?? 0) > 1 ? '3手目は成っても成らなくてもよいにゃ。' : ''}${rest.length > 0 ? `そのあと${rest.join(' ')}まで取り合っても、` : ''}${tally(cl.gained, cl.lost)}`,
    )
  } else {
    const after = cl.kifu.slice(1)
    const back = after.length > 0 && isCaptureAfter(sfen, [s.m1[0]], cl.line[1])
    parts.push(
      after.length === 0
        ? `相手は取り返せないから、${tally(cl.gained, cl.lost)}`
        : back
          ? `${after.join(' ')}と取り合っても、${tally(cl.gained, cl.lost)}`
          : `相手が${after.join(' ')}と進んでも、${tally(cl.gained, cl.lost)}`,
    )
  }
  if (s.decoy) {
    const t = decoyText(sfen, s.decoy, sc)
    if (t) parts.push(`${moveText(ctx, s.decoy)}と、${t}にゃ。`)
  }
  parts.push(spec.lesson)
  return parts.join('')
}

function isCaptureAfter(sfen: string, prefix: string[], usi: string): boolean {
  const pos = posOf(sfen)
  for (const m of prefix) pos.doMove(encodeUsi(m))
  return !!pos.board[moveTo(encodeUsi(usi))]
}

/** 「次の一手」の型（応用・実戦） */
export function sonChoice(spec: SonSpec): Pattern {
  const get = (ctx: PatternContext): Solved | string => {
    const k = `${spec.id}|${ctx.sfen}`
    let r = solvedCache.get(k)
    if (r === undefined) {
      r = solve(spec, ctx)
      solvedCache.set(k, r)
    }
    if (typeof r !== 'string') {
      const e = engineKept.get(k)
      if (e) return { ...r, m1: e.m1, ...(e.m3 && { m3: e.m3 }) }
    }
    return r
  }
  const solvedOf = (ctx: PatternContext): Solved => {
    const r = get(ctx)
    if (typeof r === 'string') throw new Error(`${spec.id}: ${r}`)
    return r
  }
  const moveTreeOf = (s: Solved): Step[][] =>
    s.r1 && s.m3
      ? s.m1.flatMap((m) =>
          (s.m3 as string[]).map((m3) => [
            m,
            s.r1 as string,
            {
              move: m3,
              instruction: spec.instruction3 ?? '続けて、いちばん得になる手を指すにゃ！',
            },
          ]),
        )
      : s.m1.map((m) => [m])
  const pattern: Pattern = {
    id: spec.id,
    description: spec.description,
    level: spec.level,
    difficulty: 3,
    maxAttempts: spec.maxAttempts ?? 200_000,
    sample: spec.sample,
    reject: (ctx) => {
      if (isCheck(ctx.state.board, S)) return '自分の玉に王手がかかっている'
      if (spec.level !== 'basic' && (!findKing(ctx, S) || !findKing(ctx, G))) return '玉が両方ない'
      const r = get(ctx)
      if (typeof r === 'string') return r
      if (!soundnessEnabled()) return null
      // 駒の損得を5手読む点検（速い）→ やねうら王（1局面3秒ほど）の順
      const own = soundIssues(pattern, {
        sfen: ctx.sfen,
        instruction: spec.instruction,
        moveTree: moveTreeOf(r),
      })
      if (own.length > 0) return `問題の確かめに落ちた（${own[0]}）`
      if (spec.level === 'basic') return null
      const k = `${spec.id}|${ctx.sfen}`
      const e = engineCheck(ctx.sfen, r)
      if (typeof e === 'string') return e
      engineKept.set(k, e)
      return null
    },
    solve: (ctx) => moveTreeOf(solvedOf(ctx)),
    instruction: () => spec.instruction,
    hint: (): MoveHint => ({ text: spec.hint }),
    explanation: (ctx) => explain(spec, ctx, solvedOf(ctx)),
    meta: (ctx): SonAppliedMeta => {
      const s = solvedOf(ctx)
      return {
        kind: 'son-applied',
        son: spec.kind,
        best: s.best,
        second: s.second,
        ...(s.best3 !== undefined && { best3: s.best3, second3: s.second3 }),
      }
    },
  }
  return withinSet(pattern)
}

export { at, camp, castle, kings, put, scatter, isCaptureUsi, findKing, sqOf, type CapturedPieces }

// =============================================================================
// 局面の作り方と、型
// =============================================================================

/** 戦いの場所（筋の範囲）と、玉を置く側 */
function fightCols(rng: Rng): { cols: [number, number]; fight: 'left' | 'right' | 'center' } {
  const f = rng.pick(['left', 'right', 'center'] as const)
  return { cols: f === 'left' ? [0, 4] : f === 'right' ? [4, 8] : [2, 6], fight: f }
}

/** 盤のどこに置いてもよい、ふつうの駒 */
const SMALL: PieceType[] = ['fu', 'gin', 'kin', 'kei']
const MIXED: PieceType[] = ['fu', 'fu', 'gin', 'kin', 'kei', 'kyo', 'kaku', 'hi']

interface SceneOpts {
  real: boolean
  /** 先手の駒（戦いの場所）の種類と枚数 */
  mine: PieceType[]
  mineCount: [number, number]
  theirs: PieceType[]
  theirsCount: [number, number]
  rows?: [number, number]
  hands?: CapturedPieces[]
}

/** 玉を両方置き、戦いの場所に駒を散らした局面 */
function scene(o: SceneOpts) {
  return (rng: Rng): Sampled => {
    const placements: Placement[] = []
    const { cols, fight } = fightCols(rng)
    kings(placements, rng, o.real, fight)
    const rows = o.rows ?? [2, 6]
    scatter(placements, rng, G, o.theirs, rng.int(...o.theirsCount), [rows[0], rows[1] - 1], cols)
    scatter(placements, rng, S, o.mine, rng.int(...o.mineCount), [rows[0] + 1, rows[1]], cols)
    const king = placements.find((p) => p.type === 'ou' && p.owner === S)?.pos ?? sqOf(8, 4)
    return { placements, subject: king, hand: { ...(o.hands ? rng.pick(o.hands) : {}) } }
  }
}

/** 1手目が駒を取る手か */
const captures = (ctx: PatternContext, m: LegalMove) =>
  ctx.state.board[m.move.to.row][m.move.to.col]?.owner === G

/** 1手目のあと、相手がそのマスで取り返せるか（取り合いの読み筋の1手目が同じマス） */
function recaptured(sfen: string, usi: string): boolean {
  const line = captureLine(sfen, [usi], 1)
  return line.length > 0 && line[0].slice(2, 4) === usi.slice(-2).replace('+', '').slice(-2)
}

/** 盤の位置の USI（"7g" など） */
const squareUsi = (p: Position) => `${9 - p.col}${'abcdefghi'[p.row]}`
const toSq = (usi: string) => (usi.endsWith('+') ? usi.slice(-3, -1) : usi.slice(-2))

/** 正解でない手のうち、同じマスで駒を取る手（取る順番のまぎれ） */
function sameSquareDecoy(ctx: PatternContext, s: Solved): string | null {
  const to = toSq(s.m1[0])
  const m = ctx.legal.find(
    (x) => !s.m1.includes(x.sfen) && toSq(x.sfen) === to && keyOfUsi(x.sfen) !== keyOfUsi(s.m1[0]),
  )
  return m?.sfen ?? null
}

const GAIN_INSTRUCTION = 'いちばん得になる手を指すにゃ！取ったあとに、取り返されるかも数えるにゃ。'
const GAIN_INSTRUCTION3 = '相手が指したにゃ。続けて、いちばん得になる手を指すにゃ！'
const DEFEND_INSTRUCTION = '相手のねらいを防ぐ、いちばんよい手を指すにゃ！'

/** 取る型（タダ・交換・取る順番・利きの数・2回目の取り合い） */
function gainPattern(
  id: string,
  kind: SonKind,
  level: Level,
  o: Partial<SonSpec> & { hint: string; lesson: string; description: string },
): Pattern {
  const real = level === 'real'
  return sonChoice({
    id,
    kind,
    level,
    instruction: GAIN_INSTRUCTION,
    instruction3: GAIN_INSTRUCTION3,
    sample: scene({
      real,
      mine: MIXED,
      mineCount: real ? [2, 3] : [2, 4],
      theirs: MIXED,
      theirsCount: real ? [2, 4] : [3, 5],
    }),
    ...o,
  })
}

/** マス（盤の位置）に利いている駒のマス（side: 0 = 先手、1 = 後手）。そこにある駒は数えない */
let attackPos: { sfen: string; pos: SearchPosition } | null = null
function attackersOf(ctx: PatternContext, p: Position, side: 0 | 1): number[] {
  if (attackPos?.sfen !== ctx.sfen) attackPos = { sfen: ctx.sfen, pos: posOf(ctx.sfen) }
  const pos = attackPos.pos
  const sq = p.row * 9 + p.col
  const saved = pos.board[sq]
  // 相手の駒を置いて、取る手を数える（空きマスでも、利きを数えられるように）
  pos.board[sq] = side === 0 ? 16 | 1 : 1
  pos.side = side
  const buf = new Int32Array(700)
  const n = pos.generate(buf, true)
  const from = new Set<number>()
  for (let i = 0; i < n; i++) {
    const m = buf[i]
    if (!position.isDrop(m) && moveTo(m) === sq) from.add(position.moveFrom(m))
  }
  pos.board[sq] = saved
  pos.side = 0
  return [...from]
}

const valueAt = (ctx: PatternContext, p: Position) => {
  const t = ctx.state.board[p.row][p.col]
  return t ? VALUE[engineType(t.type)] : 0
}

/** 相手の駒のマスと、そこへの自分の利き・相手のひもの数 */
function targetsOf(ctx: PatternContext) {
  const out: { p: Position; value: number; mine: number[]; theirs: number }[] = []
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const t = ctx.state.board[row][col]
      if (t?.owner !== G || t.type === 'ou') continue
      const p = sqOf(row, col)
      const mine = attackersOf(ctx, p, 0)
      if (mine.length === 0) continue
      out.push({ p, value: valueAt(ctx, p), mine, theirs: attackersOf(ctx, p, 1).length })
    }
  return out
}

/** sq（0〜80）の駒の価値 */
const valueOfSq = (ctx: PatternContext, s: number) => valueAt(ctx, sqOf(Math.floor(s / 9), s % 9))

// ---- タダの駒・交換の局面 ----

/** 自分の駒 attacker を、相手の駒 target に利く所に置く（となりか、遠くから） */
function aimAt(placements: Placement[], rng: Rng, attacker: PieceType, target: Position): boolean {
  const near: Record<string, [number, number][]> = {
    fu: [[1, 0]],
    kyo: [
      [2, 0],
      [3, 0],
    ],
    kei: [
      [2, -1],
      [2, 1],
    ],
    gin: [
      [1, -1],
      [1, 0],
      [1, 1],
      [-1, -1],
      [-1, 1],
    ],
    kin: [
      [1, -1],
      [1, 0],
      [1, 1],
      [0, -1],
      [0, 1],
      [-1, 0],
    ],
    kaku: [
      [2, -2],
      [2, 2],
      [3, -3],
      [3, 3],
      [-2, -2],
      [-2, 2],
    ],
    hi: [
      [2, 0],
      [3, 0],
      [0, -2],
      [0, 2],
      [0, -3],
      [0, 3],
    ],
  }
  for (let t = 0; t < 6; t++) {
    const [dr, dc] = rng.pick(near[attacker])
    if (put(placements, attacker, S, sqOf(target.row + dr, target.col + dc))) return true
  }
  return false
}

/** 相手の駒 target に、ひもを1つ付ける */
function guard(placements: Placement[], rng: Rng, target: Position): boolean {
  const opts: [PieceType, number, number][] = [
    ['fu', -1, 0],
    ['gin', -1, -1],
    ['gin', -1, 1],
    ['kin', -1, 0],
    ['kin', 0, -1],
    ['kin', 0, 1],
    ['kei', -2, -1],
    ['kei', -2, 1],
  ]
  for (let t = 0; t < 6; t++) {
    const [type, dr, dc] = rng.pick(opts)
    if (put(placements, type, G, sqOf(target.row + dr, target.col + dc))) return true
  }
  return false
}

/** 相手の駒 from（後手）が利くマス（となりの駒だけ。後手なので下向き） */
const GOTE_STEPS: Record<string, [number, number][]> = {
  fu: [[1, 0]],
  kei: [
    [2, -1],
    [2, 1],
  ],
  gin: [
    [1, -1],
    [1, 0],
    [1, 1],
    [-1, -1],
    [-1, 1],
  ],
  kin: [
    [1, -1],
    [1, 0],
    [1, 1],
    [0, -1],
    [0, 1],
    [-1, 0],
  ],
  kaku: [
    [1, -1],
    [1, 1],
    [2, -2],
    [2, 2],
  ],
  hi: [
    [1, 0],
    [2, 0],
    [0, -1],
    [0, 1],
    [0, -2],
    [0, 2],
  ],
}

/** 相手の駒 x がねらう所に、自分の駒を置く（x が動かないと取られる形にして、取る手を急がせる） */
function threatened(
  placements: Placement[],
  rng: Rng,
  x: Position,
  xt: PieceType,
  types: PieceType[],
) {
  const steps = GOTE_STEPS[xt] ?? GOTE_STEPS.kin
  for (let t = 0; t < 6; t++) {
    const [dr, dc] = rng.pick(steps)
    if (put(placements, rng.pick(types), S, sqOf(x.row + dr, x.col + dc))) return true
  }
  return false
}

/**
 * タダ・交換の局面
 * - 正解の的 x: タダ（ひもなし）か、ひもが1つで、安い駒でねらう高い駒。x は自分の駒をねらっている（取らないと取られる）
 * - わな y: x と同じくらいか高い駒。ひもが付いていて、自分の高い駒でしかねらえない（取ると取り返されて損）
 */
function baitSample(real: boolean, mode: 'free' | 'trade') {
  return (rng: Rng): Sampled => {
    const placements: Placement[] = []
    const { cols, fight } = fightCols(rng)
    kings(placements, rng, real, fight)
    const lo = Math.max(1, cols[0])
    const hi = Math.min(7, cols[1])
    const x = sqOf(rng.int(3, 4), rng.int(lo, hi))
    void lo
    const xt = rng.pick(
      (mode === 'free' ? ['gin', 'kin', 'kei', 'gin'] : ['kin', 'kaku', 'kin']) as PieceType[],
    )
    put(placements, xt, G, x)
    if (mode === 'trade') guard(placements, rng, x)
    if (mode === 'free') {
      // x と、x をねらう自分の駒 a は、にらみ合い（取らないと、a が x に取られる）
      const pairs: [PieceType, number, number][] = (
        {
          gin: [
            ['kin', 1, 0],
            ['gin', 1, 0],
            ['kin', 1, -1],
            ['kin', 1, 1],
          ],
          kin: [
            ['kin', 1, 0],
            ['gin', 1, 0],
            ['kin', 0, -1],
            ['kin', 0, 1],
            ['hi', 1, 0],
          ],
          kei: [
            ['kin', 1, 0],
            ['gin', 1, 0],
            ['kaku', 2, -2],
          ],
        } as Record<string, [PieceType, number, number][]>
      )[xt] ?? [['kin', 1, 0]]
      const [at, dr, dc] = rng.pick(pairs)
      put(placements, at, S, sqOf(x.row + dr, x.col + dc))
    } else {
      aimAt(placements, rng, rng.pick(['fu', 'gin', 'kei'] as PieceType[]), x)
      threatened(placements, rng, x, xt, ['gin', 'kin', 'kaku'])
    }
    // わな
    const y = sqOf(
      rng.int(3, 5),
      x.col <= 4 ? Math.min(8, x.col + rng.int(3, 4)) : Math.max(0, x.col - rng.int(3, 4)),
    )
    const yt =
      mode === 'free'
        ? rng.pick(['kin', 'kaku', 'kin'] as PieceType[])
        : rng.pick(['kaku', 'hi'] as PieceType[])
    if (!samePos(x, y) && put(placements, yt, G, y)) {
      guard(placements, rng, y)
      const bt: PieceType = yt === 'kin' ? rng.pick(['hi', 'kaku']) : 'hi'
      aimAt(placements, rng, bt, y)
    }
    scatter(placements, rng, G, ['fu', 'fu', 'kyo'], rng.int(0, 2), [2, 4], cols)
    scatter(placements, rng, S, ['fu', 'fu'], rng.int(0, 2), [5, 6], cols)
    const king = placements.find((p) => p.type === 'ou' && p.owner === S)?.pos ?? sqOf(8, 4)
    return { placements, subject: king }
  }
}

// ---- タダの駒 ----

const freeFits = (ctx: PatternContext, m: LegalMove) => {
  if (!captures(ctx, m)) return '正解が駒を取る手でない'
  if (attackersOf(ctx, m.move.to, 1).length > 0) return '正解の駒にひもが付いている'
  return null
}

/** タダで取れる駒と、ひもの付いた、もっと高い駒（わな）がある */
const freePre = (ctx: PatternContext) => {
  const ts = targetsOf(ctx)
  const free = ts.filter((t) => t.theirs === 0)
  if (free.length === 0) return 'タダで取れる駒がない'
  if (free.length > 1) return 'タダで取れる駒が2つ以上ある'
  if (free[0].mine.length > 1) return 'タダの駒を取れる駒が2枚ある'
  const top = Math.max(...free.map((t) => t.value))
  if (!ts.some((t) => t.theirs > 0 && t.value >= top)) return 'わな（ひもの付いた高い駒）がない'
  return null
}

/** 安い駒で、ひもの付いた高い駒を取れる */
const tradePre = (ctx: PatternContext) =>
  targetsOf(ctx).some((t) => t.theirs > 0 && t.mine.some((f) => valueOfSq(ctx, f) < t.value))
    ? null
    : '安い駒で高い駒を取る交換がない'

/** 自分の利きが2つ以上の、相手の駒（ひもつき） */
const orderPre = (ctx: PatternContext) =>
  targetsOf(ctx).some((t) => t.theirs >= 1 && t.mine.length >= 2) ? null : '2枚でねらう駒がない'
const secondPre = (ctx: PatternContext) =>
  targetsOf(ctx).some((t) => t.theirs >= 2 && t.mine.length >= 2)
    ? null
    : '2回目の取り合いになる駒がない'

/** 相手にねらわれている自分の駒がある */
const defendPre = (ctx: PatternContext) => {
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const t = ctx.state.board[row][col]
      if (t?.owner === S && t.type !== 'ou' && attackersOf(ctx, sqOf(row, col), 1).length > 0)
        return null
    }
  return 'ねらわれている駒がない'
}

export const apFree = (level: Level = 'applied') =>
  gainPattern(`son-${level}-free`, 'free', level, {
    description: '【タダの駒】守られていない駒を取る。もっと高い駒も取れるが、取り返されて損をする',
    sample: baitSample(level === 'real', 'free'),
    pre: freePre,
    fits: (ctx, m) => freeFits(ctx, m),
    decoy: (ctx, s) => {
      // 正解と別のマスの、ひもの付いた駒を取る手（高い順）
      const to = toSq(s.m1[0])
      const d = ctx.legal
        .filter(
          (x) =>
            captures(ctx, x) && toSq(x.sfen) !== to && attackersOf(ctx, x.move.to, 1).length > 0,
        )
        .sort((a, b) => valueAt(ctx, b.move.to) - valueAt(ctx, a.move.to))
      return d[0]?.sfen ?? null
    },
    hint: 'ひもの付いていない駒（浮き駒）をさがすにゃ。高い駒が取れても、取り返されたら何点になるか数えるにゃ。',
    lesson: '取る前に、その駒にひもが付いていないか見るにゃ。',
  })

// ---- 交換 ----

export const apTrade = (level: Level = 'applied') =>
  gainPattern(`son-${level}-trade`, 'trade', level, {
    description:
      '【交換】安い駒で高い駒を取る。取り返されても得が残る。ほかの取る手は損か、得が小さい',
    sample: baitSample(level === 'real', 'trade'),
    pre: tradePre,
    fits: (ctx, m) => {
      if (!captures(ctx, m)) return '正解が駒を取る手でない'
      if (attackersOf(ctx, m.move.to, 1).length === 0) return '正解の駒にひもがない（交換でない）'
      if (m.move.type === 'drop' || valueAt(ctx, m.move.from) >= valueAt(ctx, m.move.to))
        return '安い駒で高い駒を取る手でない'
      if (!recaptured(ctx.sfen, m.sfen)) return '正解の駒を取り返す読み筋でない'
      return null
    },
    hint: '取ったあとに取り返されたら、取った駒と取られた駒の点数をくらべるにゃ。',
    lesson: '取り返されても、安い駒で高い駒を取れば得が残るにゃ。',
  })

// ---- 取る順番 ----

export const apOrder = (level: Level = 'applied') =>
  gainPattern(`son-${level}-order`, 'order', level, {
    description:
      '【取る順番】同じ駒を2枚で取れる。安い駒から取れば、取り返されても高い駒で取り返せる（3手）',
    sample: orderSample(level === 'real'),
    pre: orderPre,
    fits: (ctx, m, s) => {
      if (!captures(ctx, m)) return '正解が駒を取る手でない'
      if (!s.r1 || !s.m3) return '3手にならない'
      if (toSq(s.r1) !== toSq(s.m1[0]) || toSq(s.m3[0]) !== toSq(s.m1[0]))
        return '同じマスでの取り合いでない'
      if (!sameSquareDecoy(ctx, s)) return '同じマスをもう1枚で取る手がない'
      // 安い駒から先に取る（3手目の駒の方が高い）
      const m3 = ctx.legal.find((x) => x.sfen === s.m3?.[0])
      const v3 = m3 && m3.move.type !== 'drop' ? valueAt(ctx, m3.move.from) : 0
      if (m.move.type === 'drop' || valueAt(ctx, m.move.from) >= v3)
        return '安い駒から先に取る手でない'
      return null
    },
    decoy: sameSquareDecoy,
    hint: '同じ駒を取れる駒が2枚あるにゃ。先に取った駒は取り返されるから、どちらから取るか考えるにゃ。',
    lesson: '取り合いは、安い駒から先に取るにゃ。',
  })

/** 取る順番の局面: 相手の駒1つ（ひもが1つ）を、自分の安い駒と高い駒の2枚でねらう */
function orderSample(real: boolean) {
  return (rng: Rng): Sampled => {
    const placements: Placement[] = []
    const { cols, fight } = fightCols(rng)
    kings(placements, rng, real, fight)
    const x = sqOf(rng.int(3, 5), rng.int(cols[0], cols[1]))
    put(placements, rng.pick(['kin', 'gin', 'kaku', 'hi', 'kei'] as PieceType[]), G, x)
    // ひも（1つ）
    const guard = rng.pick([
      ['fu', -1, 0],
      ['gin', -1, rng.pick([-1, 1])],
      ['kin', -1, 0],
      ['kin', 0, rng.pick([-1, 1])],
      ['kei', -2, rng.pick([-1, 1])],
    ] as [PieceType, number, number][])
    put(placements, guard[0], G, sqOf(x.row + guard[1], x.col + guard[2]))
    // 安い駒（すぐ下・斜め下）と、高い駒（遠くから）
    const cheap = rng.pick([
      ['fu', 1, 0],
      ['gin', 1, rng.pick([-1, 0, 1])],
      ['kin', 1, rng.pick([-1, 0, 1])],
      ['kei', 2, rng.pick([-1, 1])],
    ] as [PieceType, number, number][])
    put(placements, cheap[0], S, sqOf(x.row + cheap[1], x.col + cheap[2]))
    const far = rng.pick(['hi', 'kaku'] as const)
    if (far === 'hi') {
      const d = rng.int(2, 4)
      const horiz = rng.next() < 0.5
      put(
        placements,
        'hi',
        S,
        horiz ? sqOf(x.row, x.col + rng.pick([-d, d])) : sqOf(x.row + d, x.col),
      )
    } else {
      const d = rng.int(2, 3)
      put(placements, 'kaku', S, sqOf(x.row + d, x.col + rng.pick([-d, d])))
    }
    scatter(placements, rng, G, SMALL, rng.int(1, 3), [2, 5], cols)
    scatter(placements, rng, S, ['fu', 'gin', 'kin'], rng.int(0, 2), [5, 7], cols)
    const king = placements.find((p) => p.type === 'ou' && p.owner === S)?.pos ?? sqOf(8, 4)
    return { placements, subject: king }
  }
}

// ---- 利きの数 ----

/** 利きの数の局面: ねらえる駒が2つ。1つはひも1つ・自分の利き2つ、もう1つはひも2つ（取ると損） */
function countSample(real: boolean) {
  return (rng: Rng): Sampled => {
    const base = orderSample(real)(rng)
    const placements = [...base.placements]
    // もう1つの的（ひもが2つ）
    const y = sqOf(rng.int(3, 5), rng.int(1, 7))
    if (put(placements, rng.pick(['kin', 'gin', 'kaku', 'hi'] as PieceType[]), G, y)) {
      put(placements, 'fu', G, sqOf(y.row - 1, y.col))
      put(
        placements,
        rng.pick(['kin', 'gin'] as PieceType[]),
        G,
        sqOf(y.row - 1, y.col + rng.pick([-1, 1])),
      )
      put(placements, rng.pick(['gin', 'kin', 'fu'] as PieceType[]), S, sqOf(y.row + 1, y.col))
    }
    return { ...base, placements }
  }
}

export const apCount = (level: Level = 'applied') =>
  gainPattern(`son-${level}-count`, 'count', level, {
    description:
      '【利きの数】ねらえる駒が2つ。自分の利きが相手のひもより多い方を取る（3手）。ひもの多い方を取ると損',
    sample: countSample(level === 'real'),
    pre: orderPre,
    fits: (ctx, m, s) => {
      if (!captures(ctx, m)) return '正解が駒を取る手でない'
      if (!s.r1 || !s.m3) return '3手にならない'
      if (toSq(s.r1) !== toSq(s.m1[0]) || toSq(s.m3[0]) !== toSq(s.m1[0]))
        return '同じマスでの取り合いでない'
      if (attackersOf(ctx, m.move.to, 0).length <= attackersOf(ctx, m.move.to, 1).length)
        return '正解の駒で、自分の利きが相手のひもより多くない'
      return null
    },
    decoy: (ctx, s) => {
      // 正解と別のマスで駒を取る手のうち、いちばん高い駒（ひもが多くて損をする方）
      const to = toSq(s.m1[0])
      const sc = scoresOf(ctx.sfen)
      const other = ctx.legal
        .filter((x) => captures(ctx, x) && toSq(x.sfen) !== to)
        .sort(
          (a, b) => (sc.byKey.get(keyOfUsi(a.sfen)) ?? 0) - (sc.byKey.get(keyOfUsi(b.sfen)) ?? 0),
        )
      return (
        other.find(
          (x) =>
            recaptured(ctx.sfen, x.sfen) &&
            attackersOf(ctx, x.move.to, 1).length >= attackersOf(ctx, x.move.to, 0).length,
        )?.sfen ?? null
      )
    },
    hint: 'ねらった駒に、自分の駒が何枚利いていて、相手の駒が何枚守っているか数えるにゃ。',
    lesson: '取り合いは、利いている駒の数が多い方が勝つにゃ。取る前に、両方の数をくらべるにゃ。',
  })

// ---- 2回目の取り合い ----

export const apSecond = (level: Level = 'applied') =>
  gainPattern(`son-${level}-second`, 'second', level, {
    description:
      '【2回目の取り合い】取って、取り返して…と2回目まで数えると損になるまぎれがある。正解はほかの得な手',
    sample: countSample(level === 'real'),
    pre: secondPre,
    fits: (ctx, m) => {
      if (!captures(ctx, m)) return '正解が駒を取る手でない'
      return null
    },
    decoy: (ctx, s) => {
      // 取り合いが4手以上続き、はじめは得に見えて、さいごは損になる手
      const sc = scoresOf(ctx.sfen)
      for (const x of ctx.legal) {
        if (!captures(ctx, x) || s.m1.includes(x.sfen)) continue
        const line = [x.sfen, ...tailLine(ctx.sfen, [x.sfen])]
        if (line.length < 4) continue
        const d2 = describe(ctx.sfen, [], line.slice(0, 2))
        const gain = (sc.byKey.get(keyOfUsi(x.sfen)) ?? 0) - sc.base
        if (d2.net > 0 && gain < 0) return x.sfen
      }
      return null
    },
    hint: '取って、取り返されて、また取って…と、取り合いが終わるまで数えるにゃ。',
    lesson: '取り合いは1回目だけでなく、終わるまで数えるにゃ。',
  })

// ---- 受け ----

/** 受けの局面: 自分の駒が、安い駒か、守りのない所をねらわれている */
function defendSample(real: boolean, slider: boolean) {
  return (rng: Rng): Sampled => {
    const placements: Placement[] = []
    const { cols, fight } = fightCols(rng)
    kings(placements, rng, real, fight)
    const p = sqOf(rng.int(4, 6), rng.int(cols[0], cols[1]))
    put(placements, rng.pick(['kin', 'gin', 'kaku', 'hi', 'kei'] as PieceType[]), S, p)
    if (slider) {
      // 遠くからねらう飛車・角・香
      const t = rng.pick(['hi', 'kaku', 'kyo'] as const)
      const d = rng.int(2, 4)
      const at2 = t === 'kaku' ? sqOf(p.row - d, p.col + rng.pick([-d, d])) : sqOf(p.row - d, p.col)
      put(placements, t, G, at2)
    } else {
      const t = rng.pick([
        ['fu', -1, 0],
        ['gin', -1, rng.pick([-1, 0, 1])],
        ['kei', -2, rng.pick([-1, 1])],
        ['kin', -1, rng.pick([-1, 0, 1])],
      ] as [PieceType, number, number][])
      put(placements, t[0], G, sqOf(p.row + t[1], p.col + t[2]))
    }
    scatter(placements, rng, G, MIXED, rng.int(1, 3), [2, 5], cols)
    scatter(placements, rng, S, MIXED, rng.int(1, 3), [4, 7], cols)
    const king = placements.find((x) => x.type === 'ou' && x.owner === S)?.pos ?? sqOf(8, 4)
    return {
      placements,
      subject: king,
      hand: {
        ...rng.pick<CapturedPieces>(
          slider ? [{ fu: 1 }, { gin: 1 }, { fu: 1, kin: 1 }, {}] : [{}, {}, { fu: 1 }],
        ),
      },
    }
  }
}

export const apDefend = (level: Level = 'applied') =>
  sonChoice({
    id: `son-${level}-defend`,
    kind: 'defend',
    level,
    description:
      '【受け】ねらわれた駒を守る。逃げる・ひもを付ける・ねらってきた駒を取るのどれがよいかは、読んで決める',
    sample: defendSample(level === 'real', false),
    pre: defendPre,
    instruction: DEFEND_INSTRUCTION,
    hint: '相手が次に取りたい駒を見つけて、逃げる・ひもを付ける・取るを全部くらべるにゃ。',
    lesson: '守る前に、逃げる・ひもを付ける・取るの全部をくらべるにゃ。',
  })

export const apAigoma = (level: Level = 'applied') =>
  sonChoice({
    id: `son-${level}-aigoma`,
    kind: 'aigoma',
    level,
    description: '【合駒で受ける】遠くの飛車・角・香にねらわれた駒を、間に駒を入れて守る',
    sample: defendSample(level === 'real', true),
    pre: defendPre,
    instruction: DEFEND_INSTRUCTION,
    fits: (ctx, m) => {
      // 正解は、ねらわれた駒と、ねらう駒の間に入る手
      const t = threatText(ctx.sfen)
      if (!t) return '相手のねらいがない'
      const threat = threatOf(ctx.sfen)
      if (!threat || threat.line.length === 0) return '相手のねらいがない'
      const u = threat.line[0]
      const from = u.slice(0, 2)
      const to = u.slice(2, 4)
      const f = [9 - Number(from[0]), 'abcdefghi'.indexOf(from[1])]
      const g = [9 - Number(to[0]), 'abcdefghi'.indexOf(to[1])]
      const dc = Math.sign(g[0] - f[0])
      const dr = Math.sign(g[1] - f[1])
      const adx = Math.abs(g[0] - f[0])
      const ady = Math.abs(g[1] - f[1])
      if (from[1] === '*' || (adx !== 0 && ady !== 0 && adx !== ady))
        return 'ねらう駒が飛び駒でない'
      const between: string[] = []
      for (
        let c = f[0] + dc, r = f[1] + dr;
        (c !== g[0] || r !== g[1]) && between.length < 8;
        c += dc, r += dr
      )
        between.push(`${9 - c}${'abcdefghi'[r]}`)
      if (between.length === 0) return 'ねらう駒がとなりにいる'
      if (!between.includes(toSq(m.sfen))) return '正解が合駒でない'
      if (m.move.type !== 'drop' && squareUsi(m.move.from) === to)
        return '正解が、ねらわれた駒が逃げる手'
      return null
    },
    hint: '遠くからねらわれているときは、逃げる・ひもを付けるのほかに、間に駒を入れて止める手もあるにゃ。',
    lesson: '遠くの飛車・角・香にねらわれたら、間に駒を入れる（合駒）守り方もあるにゃ。',
  })

// ---- 両取り・割り打ち・十字飛車・王手◯◯ ----

/** 手筋の局面: forker（盤か持ち駒）が f に来ると、targets をねらう */
function tesujiSample(
  real: boolean,
  shape: (
    rng: Rng,
  ) => { forker: PieceType; f: Position; targets: [Position, PieceType][]; drop: boolean } | null,
) {
  return (rng: Rng): Sampled => {
    const placements: Placement[] = []
    const { cols, fight } = fightCols(rng)
    kings(placements, rng, real, fight)
    const sh = shape(rng)
    const hand: CapturedPieces = {}
    if (sh && free(placements, sh.f)) {
      for (const [p, t] of sh.targets) put(placements, t, G, p)
      if (sh.drop) hand[sh.forker] = 1
      else {
        // 盤の駒: f に動ける所に置く（遠くの駒は数マス離す）
        const from = [
          sqOf(sh.f.row + 1, sh.f.col),
          sqOf(sh.f.row + 1, sh.f.col + 1),
          sqOf(sh.f.row + 1, sh.f.col - 1),
          sqOf(sh.f.row + 2, sh.f.col + rng.pick([-1, 1])),
          sqOf(sh.f.row + rng.int(2, 3), sh.f.col),
          sqOf(sh.f.row + 2, sh.f.col + 2),
          sqOf(sh.f.row + 2, sh.f.col - 2),
        ]
        put(placements, sh.forker, S, rng.pick(from))
      }
    }
    scatter(placements, rng, G, SMALL, rng.int(1, 3), [2, 5], cols)
    scatter(placements, rng, S, ['fu', 'gin', 'kin', 'fu'], rng.int(1, 3), [5, 7], cols)
    const king = placements.find((x) => x.type === 'ou' && x.owner === S)?.pos ?? sqOf(8, 4)
    return {
      placements,
      subject: king,
      hand: { ...hand, ...(rng.next() < 0.3 ? { fu: 1 } : {}) },
    }
  }
}

const TARGETS: PieceType[] = ['kin', 'gin', 'kaku', 'hi', 'kei']

function forkShape(rng: Rng) {
  const forker = rng.pick(['kin', 'gin', 'kei', 'kaku', 'hi'] as PieceType[])
  const f = sqOf(rng.int(2, 5), rng.int(1, 7))
  const dirs: Record<string, [number, number][]> = {
    kin: [
      [-1, -1],
      [-1, 0],
      [-1, 1],
      [0, -1],
      [0, 1],
      [1, 0],
    ],
    gin: [
      [-1, -1],
      [-1, 0],
      [-1, 1],
      [1, -1],
      [1, 1],
    ],
    kei: [
      [-2, -1],
      [-2, 1],
    ],
    kaku: [
      [-2, -2],
      [-2, 2],
      [2, -2],
      [2, 2],
      [-3, -3],
      [-3, 3],
    ],
    hi: [
      [-2, 0],
      [0, -2],
      [0, 2],
      [-3, 0],
      [0, -3],
      [0, 3],
    ],
  }
  const ds = [...dirs[forker]]
  const a = ds.splice(rng.int(0, ds.length - 1), 1)[0]
  const b = rng.pick(ds)
  if (forker === 'kaku' || forker === 'hi') {
    // 同じ向きの2マスは選ばない（間に駒がある）
    if (Math.sign(a[0]) === Math.sign(b[0]) && Math.sign(a[1]) === Math.sign(b[1])) return null
  }
  return {
    forker,
    f,
    drop: rng.next() < 0.5,
    targets: [
      [sqOf(f.row + a[0], f.col + a[1]), rng.pick(TARGETS)],
      [sqOf(f.row + b[0], f.col + b[1]), rng.pick(TARGETS)],
    ] as [Position, PieceType][],
  }
}

/** 1手目で動いた（打った）駒が、相手の駒2つ以上（玉を含む）に利いている */
function forkTargets(ctx: PatternContext, m: LegalMove): number {
  const pos = posOf(ctx.sfen)
  const mv = encodeUsi(m.sfen)
  pos.doMove(mv)
  // 相手の番のまま、先手の駒の利きを数えるため、手番を戻した局面で見る
  pos.side = 0
  const to = moveTo(mv)
  let n = 0
  for (const x of searchMoves(pos)) {
    if (position.isDrop(x) || position.moveFrom(x) !== to) continue
    const c = pos.board[moveTo(x)]
    if (c && c & 16 && (VALUE[c & 15] >= 3 || (c & 15) === 8)) n++
  }
  pos.side = 1
  pos.undoMove(mv)
  // 同じマスへの成・不成を2つに数えないよう、ざっくり2以上で見る
  return n
}

function forkFits(ctx: PatternContext, m: LegalMove, s: Solved): string | null {
  if (!s.r1 || !s.m3) return '3手にならない'
  if (captures(ctx, m)) return '1手目で駒を取っている（両取りでない）'
  if (forkTargets(ctx, m) < 2) return '1手目が両取りでない'
  // 3手目は、1手目で動かした駒で取る
  if (s.m3[0].slice(0, 2) !== toSq(s.m1[0])) return '3手目が両取りした駒で取る手でない'
  return null
}

const TESUJI_HINT =
  '1手で2つの駒をねらえるマスをさがすにゃ。そこに打った駒（動かした駒）が、すぐ取られないかも見るにゃ。'

export const apFork = (level: Level = 'applied') =>
  sonChoice({
    id: `son-${level}-fork`,
    kind: 'fork',
    level,
    description: '【両取り】1手で相手の駒2つをねらう。相手が1つ逃げたら、残った方を取る（3手）',
    sample: tesujiSample(level === 'real', forkShape),
    instruction: GAIN_INSTRUCTION,
    instruction3: GAIN_INSTRUCTION3,
    fits: forkFits,
    hint: TESUJI_HINT,
    lesson: '両取りは、かけた駒がすぐ取られない所でかけるにゃ。',
  })

export const apWariuchi = (level: Level = 'applied') =>
  sonChoice({
    id: `son-${level}-wariuchi`,
    kind: 'wariuchi',
    level,
    description: '【割り打ちの銀】銀を打って、斜めうしろの2つの駒（飛車・金など）をねらう（3手）',
    sample: tesujiSample(level === 'real', (rng) => {
      const f = sqOf(rng.int(1, 4), rng.int(1, 7))
      return {
        forker: 'gin',
        f,
        drop: true,
        targets: [
          [sqOf(f.row + 1, f.col - 1), rng.pick(['kin', 'hi', 'kin', 'gin'] as PieceType[])],
          [sqOf(f.row + 1, f.col + 1), rng.pick(['kin', 'hi', 'kaku', 'kin'] as PieceType[])],
        ],
      }
    }),
    instruction: GAIN_INSTRUCTION,
    instruction3: GAIN_INSTRUCTION3,
    fits: (ctx, m, s) => {
      const r = forkFits(ctx, m, s)
      if (r) return r
      if (m.move.type !== 'drop' || m.move.piece !== 'gin') return '正解が銀を打つ手でない'
      const f = m.move.to
      const back = [sqOf(f.row + 1, f.col - 1), sqOf(f.row + 1, f.col + 1)]
      if (!back.every((p) => ctx.state.board[p.row]?.[p.col]?.owner === G))
        return '斜めうしろの2つをねらう形でない'
      return null
    },
    hint: '横にならんだ2つの駒の間のすぐ前に、斜めうしろに利く駒を打てないか考えるにゃ。',
    lesson: '横にならんだ駒は、銀の斜めうしろの利きで両方ねらえるにゃ（割り打ちの銀）。',
  })

export const apJuji = (level: Level = 'applied') =>
  sonChoice({
    id: `son-${level}-juji`,
    kind: 'juji',
    level,
    description: '【十字飛車】飛車で、たてと横の2つの駒を同時にねらう（3手）',
    sample: tesujiSample(level === 'real', (rng) => {
      const f = sqOf(rng.int(2, 5), rng.int(1, 7))
      const v = rng.pick([-3, -2, 2, 3])
      const h = rng.pick([-3, -2, 2, 3])
      return {
        forker: 'hi',
        f,
        drop: rng.next() < 0.6,
        targets: [
          [sqOf(f.row + v, f.col), rng.pick(['kin', 'gin', 'kaku', 'kei'] as PieceType[])],
          [sqOf(f.row, f.col + h), rng.pick(['kin', 'gin', 'kaku', 'kei'] as PieceType[])],
        ],
      }
    }),
    instruction: GAIN_INSTRUCTION,
    instruction3: GAIN_INSTRUCTION3,
    fits: (ctx, m, s) => {
      const r = forkFits(ctx, m, s)
      if (r) return r
      const piece =
        m.move.type === 'drop'
          ? m.move.piece
          : ctx.state.board[m.move.from.row][m.move.from.col]?.type
      if (piece !== 'hi' && piece !== 'ryu') return '正解が飛車の手でない'
      return null
    },
    hint: '飛車は、たてと横の両方に利くにゃ。たてと横の2つを一度にねらえるマスをさがすにゃ。',
    lesson: '飛車は、たてと横の十字の利きで両取りをかけられるにゃ（十字飛車）。',
  })

export const apOute = (level: Level = 'applied') =>
  sonChoice({
    id: `son-${level}-oute`,
    kind: 'oute',
    level,
    description: '【王手◯◯】王手をしながら、ほかの駒もねらう。玉が逃げたら、その駒を取る（3手）',
    sample: (rng) => {
      // 相手の玉は少し前に出ている（王手がかけやすい）
      const placements: Placement[] = []
      const { cols, fight } = fightCols(rng)
      const kc = rng.int(cols[0], cols[1])
      put(placements, 'ou', G, sqOf(rng.int(1, 2), kc))
      camp(placements, S, fight === 'left' ? 'right' : 'left', rng)
      const forker = rng.pick(['kaku', 'hi', 'kei', 'gin', 'kin'] as PieceType[])
      const f = sqOf(rng.int(3, 5), rng.int(1, 7))
      put(
        placements,
        rng.pick(['hi', 'kaku', 'kin', 'gin'] as PieceType[]),
        G,
        sqOf(f.row + rng.int(-2, 0), f.col + rng.pick([-3, -2, 2, 3])),
      )
      scatter(placements, rng, G, SMALL, rng.int(2, 4), [0, 3], [kc - 2, kc + 2])
      scatter(placements, rng, S, ['fu', 'gin', 'kin'], rng.int(1, 3), [5, 7], cols)
      const king = placements.find((x) => x.type === 'ou' && x.owner === S)?.pos ?? sqOf(8, 4)
      return { placements, subject: king, hand: { [forker]: 1 } }
    },
    instruction: GAIN_INSTRUCTION,
    instruction3: GAIN_INSTRUCTION3,
    fits: (ctx, m, s) => {
      const r = forkFits(ctx, m, s)
      if (r) return r
      const next = posOf(ctx.sfen)
      next.doMove(encodeUsi(m.sfen))
      if (!next.inCheck(1)) return '1手目が王手でない'
      return null
    },
    hint: '王手をかけながら、玉のほかの駒もねらえる手をさがすにゃ。',
    lesson: '王手は必ず受けないといけないから、王手をしながらねらった駒は取れるにゃ。',
  })

// ---- 両取りをかけられたら ----

export const apForkDefense = (level: Level = 'applied') =>
  sonChoice({
    id: `son-${level}-fork-defense`,
    kind: 'forkDefense',
    level,
    description:
      '【両取りを受ける】相手に両取りをかけられた。かけてきた駒を取る・1つを逃がしながらもう1つを守る、などを読んでくらべる',
    sample: (rng) => {
      const placements: Placement[] = []
      const { cols, fight } = fightCols(rng)
      kings(placements, rng, level === 'real', fight)
      const f = sqOf(rng.int(3, 6), rng.int(Math.max(1, cols[0]), Math.min(7, cols[1])))
      const forker = rng.pick(['kei', 'gin', 'kin', 'fu', 'kaku'] as PieceType[])
      // 相手の駒から見た利き（後手なので下向き）
      const d: Record<string, [number, number][]> = {
        kei: [
          [2, -1],
          [2, 1],
        ],
        gin: [
          [1, -1],
          [1, 0],
          [1, 1],
          [-1, -1],
          [-1, 1],
        ],
        kin: [
          [1, -1],
          [1, 0],
          [1, 1],
          [0, -1],
          [0, 1],
          [-1, 0],
        ],
        fu: [[1, 0]],
        kaku: [
          [2, -2],
          [2, 2],
          [-2, -2],
          [-2, 2],
        ],
      }
      put(placements, forker, G, f)
      const ds = [...d[forker]]
      const a = ds.splice(rng.int(0, ds.length - 1), 1)[0]
      put(
        placements,
        rng.pick(['kin', 'gin', 'hi', 'kaku'] as PieceType[]),
        S,
        sqOf(f.row + a[0], f.col + a[1]),
      )
      if (ds.length > 0) {
        const b = rng.pick(ds)
        put(
          placements,
          rng.pick(['kin', 'gin', 'hi', 'kaku'] as PieceType[]),
          S,
          sqOf(f.row + b[0], f.col + b[1]),
        )
      }
      scatter(placements, rng, G, SMALL, rng.int(1, 3), [2, 5], cols)
      scatter(placements, rng, S, MIXED, rng.int(1, 3), [4, 7], cols)
      const king = placements.find((x) => x.type === 'ou' && x.owner === S)?.pos ?? sqOf(8, 4)
      return {
        placements,
        subject: king,
        hand: { ...rng.pick<CapturedPieces>([{}, {}, { fu: 1 }, { gin: 1 }]) },
      }
    },
    pre: (ctx) => {
      // 相手の駒1つが、自分の駒（桂より高い）2つ以上をねらっている
      const hit = new Map<number, number>()
      for (let row = 0; row < 9; row++)
        for (let col = 0; col < 9; col++) {
          const t = ctx.state.board[row][col]
          if (t?.owner !== S || t.type === 'ou' || valueAt(ctx, sqOf(row, col)) < 4) continue
          for (const f of attackersOf(ctx, sqOf(row, col), 1)) hit.set(f, (hit.get(f) ?? 0) + 1)
        }
      return [...hit.values()].some((n) => n >= 2) ? null : '両取りをかけられていない'
    },
    instruction: '両取りをかけられたにゃ。受けて、いちばん損の少ない手を指すにゃ！',
    hint: 'かけてきた駒を取れないか、1つを逃がしながらもう1つを守れないか、全部くらべるにゃ。',
    lesson: '両取りをかけられても、あわてずに、取る・逃がしながら守る手をさがすにゃ。',
  })
