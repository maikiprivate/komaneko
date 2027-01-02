/**
 * 第2章「王手と詰み」の応用・実戦の型（docs/plans/lesson-volume-up.md の4・7）
 *
 * いままでの型（basicRules・mateTemplates・winningPatterns）は「基本」。ここの型は、同じ概念に「まぎれ」を足す。
 * どれも Pattern.level（applied / real）を持ち、生成の中で「難しさの確かめ」（difficulty.ts）に通るものだけを採る。
 *
 * 1手詰め（appliedMate）:
 *   - 正解は「指して詰む合法手」全部（手で書かない）。詰む手は、成る・成らないのちがいを除いて、ちょうど1つ
 *   - 詰将棋のソルバー（app の MateSolver）でも1手詰めを読み、詰む手が同じか確かめる
 *   - 王手は6つ以上。そのうち「いちばん自然な王手」（玉の頭に打つ・動かす手、駒を取る王手など。型ごとに trap で決める）が
 *     詰まない（取られる・逃げられる）
 * かわし方（evasion）:
 *   - 王手されている局面で、正解は駒の損得を読む探索（content-audit/matSearch.ts。4手）でいちばん良いかわし方
 *   - 2番目に良い手より、駒の価値で2以上（歩2枚分）良い。正解の手の種類（逃げる・取る・合駒）は型で決める
 * 棋譜（kifuDou）: 相手が直前に動いた駒を同じマスで取る「同」の手を、2つの取り方から読む
 *
 * 実戦（real）は、両方の玉がある局面（相手の玉は囲いの中、自分の玉も囲いの中）。CPU の点検（engine）も通る。
 */

import type { MoveHint } from '@komaneko/shared'
import * as positionNs from '../../../../app/lib/cpu/engine/position'
import * as solverNs from '../../../../app/lib/tsumeshogi/mateSolver'
import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { isCheck, isCheckmate, isDropPawnMate } from '../../../src/lib/shogi/rules'
import type { BoardState, CapturedPieces, PieceType, Position } from '../../../src/lib/shogi/types'
import {
  encodeUsi,
  moveKey,
  parseSfen as parseAppSfen,
  toJapanese,
} from '../../content-audit/engine'
import {
  fromState,
  principalVariation,
  rootScores,
  senteMaterial,
} from '../../content-audit/matSearch'
import { evasionEngineIssue } from '../../content-audit/yaneuraou/evasion'
import { placeKings } from '../../content-audit/yaneuraou/kings'
import { unwrap } from '../appLogic'
import { type Placement, inBoard, legalMoves, samePos, squareName, toSfen } from '../board'
import { moveIdea } from '../difficulty'
import type { LegalMove, Level, Pattern, PatternContext, Sampled, Step } from '../generator'
import type { Rng } from '../rng'
import { soundIssues, soundnessEnabled } from '../soundness'
import { play } from './outeTsumiPatterns'
import { attacks, cell } from './pieceMoves'
import { DIRS, PIECE_LABEL, add, isDrop, ray, rulePattern, sq } from './rule'
import { withinSet } from './winningPatterns'
import { escapeCount, hasMate1, mate3Lines, play as playOn } from './yose'

const S = 'sente' as const
const G = 'gote' as const
const solver = unwrap(solverNs, 'MateSolver')
const position = unwrap(positionNs, 'SearchPosition')
const moveToSq = (m: number) => position.moveTo(m)

/** 筋・段 → マス */
export const at = (file: number, rank: number): Position => ({ row: rank - 1, col: 9 - file })

// =============================================================================
// 共通
// =============================================================================

function after(ctx: PatternContext, m: LegalMove) {
  return applyMove(ctx.state, m.move)
}

export function givesCheck(ctx: PatternContext, m: LegalMove): boolean {
  return isCheck(after(ctx, m).board, G)
}

export function mates(ctx: PatternContext, m: LegalMove): boolean {
  const next = after(ctx, m)
  return isCheck(next.board, G) && isCheckmate(next, G)
}

function pieceOf(ctx: PatternContext, m: LegalMove): PieceType {
  return m.move.type === 'drop'
    ? m.move.piece
    : (ctx.state.board[m.move.from.row][m.move.from.col]?.type ?? 'fu')
}

export function findKing(ctx: PatternContext, owner: 'sente' | 'gote'): Position | null {
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = ctx.state.board[row][col]
      if (p?.type === 'ou' && p.owner === owner) return sq(row, col)
    }
  }
  return null
}

export const chebyshev = (a: Position, b: Position) =>
  Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col))

/** 玉の頭（すぐ前。後手の玉なので1つ下の段） */
const headOf = (king: Position) => add(king, 1, 0)

/** 手の言い方（解説用。座標を使う） */
export function moveText(ctx: PatternContext, m: LegalMove): string {
  const name = PIECE_LABEL[pieceOf(ctx, m)]
  const to = squareName(m.move.to)
  if (m.move.type === 'drop') return `${to}に${name}を打つ`
  const target = ctx.state.board[m.move.to.row][m.move.to.col]
  if (pieceOf(ctx, m) === 'fu' && !target) {
    return `${squareName(m.move.from)}の歩を${to}へ突く${m.move.promote ? '（成る）' : ''}`
  }
  if (pieceOf(ctx, m) === 'ou') {
    return target?.owner === G
      ? `玉で${to}の${PIECE_LABEL[target.type]}を取る`
      : `玉を${to}へ逃げる`
  }
  const promote = m.move.promote ? '（成る）' : ''
  if (target?.owner === G) {
    return `${squareName(m.move.from)}の${name}で${to}の${PIECE_LABEL[target.type]}を取る${promote}`
  }
  return `${squareName(m.move.from)}の${name}を${to}へ動かす${m.move.promote ? '（成る）' : ''}`
}

/** 相手の駒の言い方（同じ種類が2枚以上なら、マスの名前を付ける） */
export interface Extra {
  types: PieceType[]
  rows: [number, number]
  cols: [number, number]
  count: [number, number]
}

/** base のまわりに駒を足す（空いたマスが見つからなければ置かない） */
export function addAround(
  rng: Rng,
  base: Position,
  extra: Extra,
  owner: 'sente' | 'gote',
  placements: Placement[],
) {
  const n = rng.int(extra.count[0], extra.count[1])
  for (let i = 0; i < n; i++) {
    const type = rng.pick(extra.types)
    for (let tries = 0; tries < 10; tries++) {
      const pos = add(
        base,
        rng.int(extra.rows[0], extra.rows[1]),
        rng.int(extra.cols[0], extra.cols[1]),
      )
      if (!inBoard(pos) || placements.some((p) => samePos(p.pos, pos))) continue
      placements.push({ type, owner, pos })
      break
    }
  }
}

/** 置き場所の候補から、ある確率で置く駒（囲いの駒） */
export interface Slot {
  type: PieceType
  /** 筋・段 */
  square: [number, number]
  /** 置く確率（既定 1） */
  prob?: number
}

function placeSlots(rng: Rng, slots: Slot[], owner: 'sente' | 'gote', placements: Placement[]) {
  for (const s of slots) {
    if (rng.next() >= (s.prob ?? 1)) continue
    const pos = at(s.square[0], s.square[1])
    if (placements.some((p) => samePos(p.pos, pos))) continue
    placements.push({ type: s.type, owner, pos })
  }
}

// =============================================================================
// 囲い（実戦の形）
// =============================================================================

/** 相手（後手）の囲い。king は玉のマス（筋・段）。守りの駒は、いくつかはがれている（もう取られた） */
export const GOTE_CASTLES: { name: string; king: [number, number]; slots: Slot[] }[] = [
  {
    name: '美濃囲い',
    king: [8, 2],
    slots: [
      { type: 'gin', square: [7, 2], prob: 0.4 },
      { type: 'kin', square: [6, 1], prob: 0.9 },
      { type: 'kin', square: [5, 2], prob: 0.7 },
      { type: 'kei', square: [8, 1], prob: 0.7 },
      { type: 'kyo', square: [9, 1], prob: 0.9 },
      { type: 'fu', square: [9, 3], prob: 0.6 },
      { type: 'fu', square: [8, 3], prob: 0.5 },
      { type: 'fu', square: [7, 3], prob: 0.4 },
    ],
  },
  {
    name: '矢倉囲い',
    king: [2, 2],
    slots: [
      { type: 'kin', square: [3, 2], prob: 0.6 },
      { type: 'gin', square: [3, 3], prob: 0.5 },
      { type: 'kin', square: [4, 3], prob: 0.7 },
      { type: 'kyo', square: [1, 1], prob: 0.9 },
      { type: 'kei', square: [2, 1], prob: 0.6 },
      { type: 'fu', square: [1, 3], prob: 0.6 },
      { type: 'fu', square: [2, 3], prob: 0.4 },
    ],
  },
  {
    name: '舟囲い',
    king: [3, 2],
    slots: [
      { type: 'kin', square: [4, 1], prob: 0.8 },
      { type: 'kin', square: [5, 2], prob: 0.6 },
      { type: 'gin', square: [3, 1], prob: 0.4 },
      { type: 'kei', square: [2, 1], prob: 0.6 },
      { type: 'kyo', square: [1, 1], prob: 0.8 },
      { type: 'fu', square: [2, 3], prob: 0.5 },
      { type: 'fu', square: [1, 3], prob: 0.5 },
      { type: 'fu', square: [4, 3], prob: 0.4 },
    ],
  },
  {
    name: '穴熊囲い',
    king: [1, 1],
    slots: [
      { type: 'kyo', square: [1, 2] },
      { type: 'gin', square: [2, 2], prob: 0.3 },
      { type: 'kin', square: [3, 1], prob: 0.8 },
      { type: 'kei', square: [2, 1], prob: 0.8 },
      { type: 'fu', square: [1, 3], prob: 0.7 },
      { type: 'fu', square: [2, 3], prob: 0.4 },
      { type: 'kin', square: [3, 2], prob: 0.4 },
    ],
  },
]

/** 自分（先手）の囲い（下の段。王手される問題では、いくつかの駒がはがれている） */
export const SENTE_CASTLES: { name: string; king: [number, number]; slots: Slot[] }[] = [
  {
    name: '美濃囲い',
    king: [2, 8],
    slots: [
      { type: 'gin', square: [3, 8], prob: 0.8 },
      { type: 'kin', square: [4, 9], prob: 0.8 },
      { type: 'kin', square: [5, 8], prob: 0.7 },
      { type: 'kei', square: [2, 9], prob: 0.8 },
      { type: 'kyo', square: [1, 9], prob: 0.9 },
      { type: 'fu', square: [1, 7], prob: 0.7 },
      { type: 'fu', square: [2, 7], prob: 0.6 },
      { type: 'fu', square: [3, 7], prob: 0.6 },
    ],
  },
  {
    name: '舟囲い',
    king: [7, 8],
    slots: [
      { type: 'kin', square: [6, 9], prob: 0.8 },
      { type: 'kin', square: [5, 8], prob: 0.7 },
      { type: 'gin', square: [7, 9], prob: 0.6 },
      { type: 'kei', square: [8, 9], prob: 0.7 },
      { type: 'kyo', square: [9, 9], prob: 0.8 },
      { type: 'fu', square: [9, 7], prob: 0.6 },
      { type: 'fu', square: [8, 7], prob: 0.5 },
      { type: 'fu', square: [6, 7], prob: 0.5 },
    ],
  },
  {
    name: '矢倉囲い',
    king: [8, 8],
    slots: [
      { type: 'kin', square: [7, 8], prob: 0.8 },
      { type: 'gin', square: [7, 7], prob: 0.7 },
      { type: 'kin', square: [6, 7], prob: 0.7 },
      { type: 'kei', square: [8, 9], prob: 0.7 },
      { type: 'kyo', square: [9, 9], prob: 0.8 },
      { type: 'fu', square: [9, 7], prob: 0.6 },
      { type: 'fu', square: [8, 7], prob: 0.6 },
    ],
  },
]

/** 囲いを置く（玉と、はがれずに残った守りの駒） */
export function placeCastle(
  rng: Rng,
  castle: { king: [number, number]; slots: Slot[] },
  owner: 'sente' | 'gote',
  placements: Placement[],
): Position {
  const king = at(castle.king[0], castle.king[1])
  placements.push({ type: 'ou', owner, pos: king })
  placeSlots(rng, castle.slots, owner, placements)
  return king
}

/** 自分の玉が王手されていない（1手詰めの問題で使う） */
export function senteSafe(ctx: PatternContext): boolean {
  return !isCheck(ctx.state.board, S)
}

// =============================================================================
// ヒント（答えの駒・升を言わず、見る場所と考え方だけ）
// =============================================================================

/** 盤の位置を SFEN のマス（"5a"）に */
export function sfenSquare(p: Position): string {
  return `${9 - p.col}${'abcdefghi'[p.row]}`
}

/**
 * 詰みのヒント: 相手の玉だけを光らせて、考え方を言う。
 * 玉のまわりのマスを光らせると、隅の玉では空いたマスが答えの升だけになることがある（答えを言ってしまう）
 */
export function mateHint(ctx: PatternContext, text: string): MoveHint {
  const king = findKing(ctx, G)
  return { text, ...(king && { squares: [sfenSquare(king)] }) }
}

/** 相手の玉の逃げ道（相手の番として、玉が動けるマスの数） */
function goteEscapes(ctx: PatternContext): number {
  return escapeCount(ctx.state)
}

/** 盤の上の駒の数（両方の玉を含む） */
export function pieceCount(ctx: PatternContext): number {
  return ctx.state.board.flat().filter(Boolean).length
}

// =============================================================================
// 1手詰め
// =============================================================================

/** ソルバーで読んだ、1手で詰む手（成る・成らないを同じに見る手のかぎ）。読み切れなければ null */
export function solverMates1(sfen: string): Set<string> | null {
  try {
    const sv = new solver.MateSolver(
      { ...parseAppSfen(sfen), turn: 'sente' },
      { nodeLimit: 200_000 },
    )
    return new Set(sv.matingMoves(1).map(moveKey))
  } catch {
    return null
  }
}

/** 王手になる合法手 */
export function checkMoves(ctx: PatternContext): LegalMove[] {
  return ctx.legal.filter((m) => givesCheck(ctx, m))
}

/** 王手 m が詰まないとき、相手のいちばん分かりやすい応手（取る → 玉が逃げる → 合駒） */
/** 棋譜の言い方（「▲８八玉」「△７二金」）。player が state で sfenMove を指す */
export function kifuOf(state: BoardState, sfenMove: string, player: 'sente' | 'gote'): string {
  const pos = fromState({ ...parseAppSfen(toSfen(state)), turn: player })
  return `${player === S ? '▲' : '△'}${toJapanese(pos, encodeUsi(sfenMove))}`
}

/** 動いた（打った）あとの駒の名前 */
function movedName(state: BoardState, to: Position): string {
  const p = state.board[to.row][to.col]
  return p ? PIECE_LABEL[p.type] : '駒'
}

/**
 * 詰まない王手のあと、相手がどう防ぐか（相手の手を棋譜で言う）。
 * 例: 「△７二玉と金を取られてしまう」「玉に△６二玉と逃げられてしまう」「△５二歩と間に打たれてしまう」
 */
export function refuteCheck(ctx: PatternContext, m: LegalMove): string {
  const next = after(ctx, m)
  const replies = legalMoves({ ...next, turn: G }, G)
  const name = movedName(next, m.move.to)
  const takes = replies.filter((r) => samePos(r.move.to, m.move.to))
  // 玉で取れるなら玉、そうでなければほかの駒で取る
  const take =
    takes.find(
      (r) => r.move.type === 'move' && next.board[r.move.from.row][r.move.from.col]?.type === 'ou',
    ) ?? takes[0]
  // 「△２二金とと金を」と「と」が続くと読めないので、読点を入れる
  if (take)
    return `${kifuOf(next, take.sfen, G)}と${name.startsWith('と') ? '、' : ''}${name}を取られてしまう`
  const king = findKing(ctx, G)
  const flee = king && replies.find((r) => r.move.type === 'move' && samePos(r.move.from, king))
  if (flee) return `玉に${kifuOf(next, flee.sfen, G)}と逃げられてしまう`
  const block = replies[0]
  if (block) {
    return block.move.type === 'drop'
      ? `${kifuOf(next, block.sfen, G)}と間に駒を打たれてしまう`
      : `${kifuOf(next, block.sfen, G)}と間に駒を入れられてしまう`
  }
  return '防がれてしまう'
}

/**
 * 1手詰めの正解が、なぜ詰みか（初心者向けに2つ: 王手した駒を取れない・玉の逃げるマスがない）。
 * 例: 「８四の桂がささえているので、玉で金を取れないにゃ。はじめ玉が逃げられた６二・８二も、全部ふさがるにゃ。」
 */
export function mateReason(ctx: PatternContext, m: LegalMove): string {
  const next = after(ctx, m)
  const nctx = { ...ctx, state: next }
  const king = findKing(ctx, G)
  if (!king) return ''
  const name = movedName(next, m.move.to)
  const supporters: string[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = next.board[row][col]
      const at = sq(row, col)
      if (p?.owner === S && !samePos(at, m.move.to) && attacks(nctx, at, m.move.to)) {
        supporters.push(`${squareName(at)}の${PIECE_LABEL[p.type]}`)
      }
    }
  }
  const take =
    chebyshev(m.move.to, king) === 1
      ? supporters.length > 0
        ? `${supporters[0]}がささえているので、玉で${name}を取れないにゃ。`
        : `玉で${name}を取ることはできないにゃ。`
      : `${name}を取れる駒もないにゃ。`
  const escapes = [
    ...new Set(
      legalMoves({ ...ctx.state, turn: G }, G)
        .filter((r) => r.move.type === 'move' && samePos(r.move.from, king))
        .map((r) => squareName(r.move.to)),
    ),
  ]
  const run =
    escapes.length > 1
      ? `はじめ玉が逃げられた${escapes.join('・')}も、全部ふさがるにゃ。`
      : escapes.length === 1
        ? `はじめ玉が逃げられた${escapes[0]}も、ふさがるにゃ。`
        : '玉が逃げるマスもないにゃ。'
  return `${take}${run}`
}

export interface AppliedMateSpec {
  id: string
  description: string
  level: Level
  sample(rng: Rng): Sampled
  /** 詰む手が型どおりか */
  intended(m: LegalMove, ctx: PatternContext, king: Position): boolean
  /** いちばん自然な王手（詰まない王手のうち、これに当たるものが要る） */
  trap(m: LegalMove, ctx: PatternContext, king: Position): boolean
  /** trap の名前（不採用の理由・テスト用） */
  trapLabel: string
  /** 王手の数の下限（既定 6） */
  minChecks?: number
  /** 盤の駒の数の下限（既定 10。駒が少ないと迷わない） */
  minPieces?: number
  /** はじめの局面での、相手の玉の逃げ道の数の下限（既定 2。もとから逃げ道がないと詰みが見えやすい） */
  minEscapes?: number
  /** 詰まない「玉のとなりへの王手」の数の下限（既定 2。迷う候補） */
  minNearTraps?: number
  /** ヒントの文（答えの駒・升は言わない。既定は逃げ道を数える考え方） */
  hint?: string
  /** 答えと同じ駒の、詰まない王手が要るか（既定 true。迷う候補） */
  samePieceTrap?: boolean
  /** 局面を作り直す回数の上限（既定 60000） */
  maxAttempts?: number
  /** 型ごとの追加の条件 */
  extra?(ctx: PatternContext, king: Position): string | null
  /** 解説に足す一言（反則にならない・なる理由など） */
  note?(ctx: PatternContext, king: Position): string
  instruction(ctx: PatternContext): string
}

/** 応用・実戦の1手詰めの問題の意図（テスト用） */
export interface AppliedMateMeta {
  kind: 'mate'
  /** いちばん自然な王手（詰まない） */
  traps: string[]
  trapLabel: string
}

export function hasHand(ctx: PatternContext): boolean {
  return Object.values(ctx.state.capturedPieces.sente).some((n) => (n ?? 0) > 0)
}

export function appliedMate(spec: AppliedMateSpec): Pattern {
  const kingOf = (ctx: PatternContext) => findKing(ctx, G) ?? sq(0, 0)
  // まぎれ: 詰まない王手のうち、型の「自然な王手」に当たるもの（詰む手の成る・成らないちがいは除く）
  const trapsOf = (ctx: PatternContext) => {
    const king = kingOf(ctx)
    const mateIdeas = new Set(ctx.legal.filter((m) => mates(ctx, m)).map(moveIdea))
    return checkMoves(ctx).filter(
      (m) => !mateIdeas.has(moveIdea(m)) && !mates(ctx, m) && spec.trap(m, ctx, king),
    )
  }
  const base = rulePattern({
    id: spec.id,
    description: spec.description,
    promotion: 'allow',
    maxCorrect: 2,
    sample: spec.sample,
    correct: (m, ctx) => mates(ctx, m),
    check: (ctx, _p, correct) => {
      const king = kingOf(ctx)
      if (!senteSafe(ctx)) return '自分の玉が王手されている'
      if (new Set(correct.map(moveIdea)).size !== 1) return '詰む手がちょうど1つでない'
      if (!correct.every((m) => spec.intended(m, ctx, king))) return '詰ませ方が型どおりでない'
      const checks = new Set(checkMoves(ctx).map(moveIdea))
      if (checks.size < (spec.minChecks ?? 6)) return '王手が少ない'
      if (trapsOf(ctx).length === 0) return `${spec.trapLabel}がない`
      const extra = spec.extra?.(ctx, king)
      if (extra) return extra
      // 迷う形: 駒が多い・玉にもともと逃げ道がある・詰まない「玉のとなりへの王手」が複数・
      // 答えと同じ駒の詰まない王手がある・駒を打つ答えなら持ち駒が2種類以上
      if (pieceCount(ctx) < (spec.minPieces ?? 10)) return '盤の駒が少ない'
      if (goteEscapes(ctx) < (spec.minEscapes ?? 2)) return '玉の逃げ道がもともと少ない'
      const allTraps = checkMoves(ctx).filter((m) => !mates(ctx, m))
      const nearTraps = new Set(allTraps.filter((m) => isAdjacent(m, king)).map(moveIdea))
      if (nearTraps.size < (spec.minNearTraps ?? 2)) return '詰まない「玉のとなりへの王手」が少ない'
      const answer = correct[0]
      const samePiece = allTraps.some(
        (m) => pieceOf(ctx, m) === pieceOf(ctx, answer) && isDrop(m) === isDrop(answer),
      )
      if (!samePiece && spec.samePieceTrap !== false) return '答えと同じ駒の、詰まない王手がない'
      if (isDrop(answer)) {
        const kinds = Object.values(ctx.state.capturedPieces.sente).filter((n) => (n ?? 0) > 0)
        if (kinds.length < 2) return '持ち駒が1種類だけ（打てば詰む）'
      }
      const solved = solverMates1(ctx.sfen)
      if (!solved) return 'ソルバーで読み切れない'
      const keys = new Set(correct.map((m) => moveKey(encodeUsi(m.sfen))))
      if (solved.size !== keys.size || [...solved].some((k) => !keys.has(k))) {
        return 'ソルバーの詰む手と合わない'
      }
      return null
    },
    meta: (ctx): AppliedMateMeta => ({
      kind: 'mate',
      traps: trapsOf(ctx).map((m) => m.sfen),
      trapLabel: spec.trapLabel,
    }),
    instruction: (ctx) => spec.instruction(ctx),
    explanation: (ctx, _p, correct) => {
      const traps = trapsOf(ctx)
      const king = kingOf(ctx)
      // 説明するまぎれ: 玉の頭への王手 → 取る王手 → そのほか
      const head = headOf(king)
      const trap =
        traps.find((m) => samePos(m.move.to, head)) ??
        traps.find((m) => ctx.state.board[m.move.to.row][m.move.to.col]?.owner === G) ??
        traps[0]
      const trapText = trap
        ? `${moveText(ctx, trap)}のも王手だけど、${refuteCheck(ctx, trap)}にゃ。`
        : ''
      const note = spec.note?.(ctx, king) ?? ''
      return `${moveText(ctx, correct[0])}と詰みにゃ！${mateReason(ctx, correct[0])}${note}${trapText}`
    },
  })
  return {
    ...withinSet(base),
    level: spec.level,
    difficulty: 3,
    maxAttempts: spec.maxAttempts ?? 60_000,
    hint: (ctx) =>
      mateHint(
        ctx,
        spec.hint ?? '玉が逃げられるマスを全部数えて、それを全部ふさげる王手をさがすにゃ。',
      ),
  }
}

/** 相手の玉のまわりの守りの駒（玉のとなり） */
const DEFENDERS: Extra = {
  types: ['fu', 'kyo', 'kei', 'gin', 'kin'],
  rows: [0, 1],
  cols: [-1, 1],
  count: [2, 4],
}
/** 少し離れた所の相手の駒（打った駒・動いた駒を取りにくる守り） */
const GUARDS: Extra = {
  types: ['kin', 'gin', 'kei', 'kyo', 'kaku', 'hi', 'fu'],
  rows: [0, 2],
  cols: [-3, 3],
  count: [1, 2],
}

/** 少し離れた所の相手の駒（盤をにぎやかにする） */
const CLUTTER_GOTE: Extra = {
  types: ['fu', 'fu', 'kyo', 'kei', 'gin', 'kin', 'kaku', 'hi'],
  rows: [0, 3],
  cols: [-4, 4],
  count: [1, 3],
}
/** 少し離れた所の自分の駒 */
const CLUTTER_SENTE: Extra = {
  types: ['fu', 'fu', 'kyo', 'kei', 'gin', 'kin', 'kaku', 'hi'],
  rows: [2, 6],
  cols: [-4, 4],
  count: [1, 3],
}

/** 1段目か2段目の玉と、まわりの駒（持ち駒は hands から1つ選ぶ） */
export function mateSample(
  hands: CapturedPieces[],
  own: Extra,
  opts: { kingRows?: [number, number]; defenders?: Extra; guards?: Extra } = {},
) {
  return (rng: Rng): Sampled => {
    const kr = opts.kingRows ?? [0, 1]
    const king = cell(rng, kr, [1, 7])
    const placements: Placement[] = [{ type: 'ou', owner: G, pos: king }]
    addAround(rng, king, opts.defenders ?? DEFENDERS, G, placements)
    addAround(rng, king, opts.guards ?? GUARDS, G, placements)
    addAround(rng, king, own, S, placements)
    // 迷わせる駒（少し離れた所の、両方の駒）
    addAround(rng, king, CLUTTER_GOTE, G, placements)
    addAround(rng, king, CLUTTER_SENTE, S, placements)
    return { placements, subject: king, hand: { ...rng.pick(hands) } }
  }
}

const OWN_KIN_GIN: Extra = {
  types: ['fu', 'gin', 'kin', 'kei', 'kaku', 'hi'],
  rows: [1, 3],
  cols: [-2, 2],
  count: [1, 3],
}

export const isAdjacent = (m: LegalMove, king: Position) => chebyshev(m.move.to, king) === 1
const isHead = (m: LegalMove, king: Position) => samePos(m.move.to, headOf(king))
const capturesPiece = (ctx: PatternContext, m: LegalMove) =>
  ctx.state.board[m.move.to.row][m.move.to.col]?.owner === G

export const MATE_INSTRUCTION = (ctx: PatternContext) =>
  hasHand(ctx)
    ? '1手で相手の玉を詰ませるにゃ！持ち駒も使えるにゃ。'
    : '1手で相手の玉を詰ませるにゃ！'

/** 応用: 頭金で詰む。ほかの「玉にくっつける王手」（頭銀・腹金など）は詰まない */
export const apMateAtamaKin = appliedMate({
  id: 'ap-mate-atama-kin',
  description:
    '【応用】頭金で詰む。持ち駒や盤の駒で、ほかにも玉のとなりへの王手がいくつかあるが、どれも取られるか逃げられる',
  level: 'applied',
  sample: mateSample([{ kin: 1 }, { kin: 1, gin: 1 }, { kin: 1, fu: 1 }], OWN_KIN_GIN, {
    kingRows: [0, 0],
  }),
  intended: (m, ctx, k) => pieceOf(ctx, m) === 'kin' && isHead(m, k),
  trap: (m, _ctx, k) => isAdjacent(m, k),
  trapLabel: '詰まない「玉のとなりへの王手」',
  instruction: MATE_INSTRUCTION,
})

/** 応用: 頭金が取られる（逃げられる）。腹金・尻金・肩の金で詰む */
export const apMateKinSide = appliedMate({
  id: 'ap-mate-kin-side',
  description:
    '【応用】頭金（玉のすぐ前への王手）は守りの駒に取られるか逃げられる。腹金・尻金・肩の金で詰む',
  level: 'applied',
  sample: mateSample([{ kin: 1 }, { kin: 1, gin: 1 }, { kin: 1, fu: 1 }], OWN_KIN_GIN),
  intended: (m, ctx, k) => pieceOf(ctx, m) === 'kin' && !isHead(m, k),
  trap: (m, _ctx, k) => isHead(m, k),
  trapLabel: '詰まない頭金（玉の頭への王手）',
  instruction: MATE_INSTRUCTION,
})

/** 応用: 銀で詰む。玉の頭への王手（頭銀・頭金）は詰まない */
export const apMateGin = appliedMate({
  id: 'ap-mate-gin',
  description:
    '【応用】銀で詰む（ななめ前・ななめ後ろの利きを使う）。玉の頭への王手（頭銀・頭金）は取られるか逃げられる',
  level: 'applied',
  sample: mateSample([{ gin: 1 }, { gin: 1, kin: 1 }, { gin: 1, fu: 1 }], OWN_KIN_GIN),
  intended: (m, ctx) => pieceOf(ctx, m) === 'gin',
  trap: (m, _ctx, k) => isHead(m, k),
  trapLabel: '詰まない「玉の頭への王手」',
  minEscapes: 1,
  maxAttempts: 200_000,
  instruction: MATE_INSTRUCTION,
})

/** 応用: 持ち駒なし（か歩だけ）。盤の駒を動かして詰む。駒を取る王手・玉の頭への王手は詰まない */
export const apMateBoard = appliedMate({
  id: 'ap-mate-board',
  description:
    '【応用】盤の駒を動かして詰む。駒を取る王手や玉の頭への王手もあるが、取り返されるか逃げられる',
  level: 'applied',
  sample: mateSample([{}, {}, { fu: 1 }], {
    types: ['kin', 'gin', 'hi', 'kaku', 'ryu', 'uma', 'kei', 'to', 'kyo'],
    rows: [1, 4],
    cols: [-3, 3],
    count: [2, 4],
  }),
  intended: (m) => !isDrop(m),
  trap: (m, ctx, k) => isHead(m, k) || capturesPiece(ctx, m),
  trapLabel: '詰まない「駒を取る王手か、玉の頭への王手」',
  hint: '駒を取る王手にすぐ決めないで、取り返されないか・玉が逃げられないかを確かめるにゃ。',
  instruction: MATE_INSTRUCTION,
})

/** 応用: 玉の前に歩を打つと打ち歩詰め（反則）。ほかの駒で詰む */
export const apMateUchifu = appliedMate({
  id: 'ap-mate-uchifu',
  description:
    '【応用】玉の前に歩を打つと詰むが、打ち歩詰めで反則。持ち駒のほかの駒か盤の駒で詰む（玉のとなりへのほかの王手は詰まない）',
  level: 'applied',
  sample: (rng) => {
    const c = rng.int(1, 7)
    const king = sq(0, c)
    const placements: Placement[] = [{ type: 'ou', owner: G, pos: king }]
    // 玉の横と斜め下を、相手の駒でふさぐ（歩を打てば詰む形）
    for (const dc of [-1, 1]) {
      placements.push({
        type: rng.pick(['kyo', 'kei', 'gin', 'kin'] as const),
        owner: G,
        pos: sq(0, c + dc),
      })
      placements.push({
        type: rng.pick(['fu', 'fu', 'gin', 'kin'] as const),
        owner: G,
        pos: sq(1, c + dc),
      })
    }
    // 歩を打つマス（玉の頭）をささえる駒
    const support = rng.pick([
      { type: 'gin' as const, pos: sq(2, c + rng.pick([-1, 1])) },
      { type: 'kin' as const, pos: sq(2, c) },
      { type: 'kei' as const, pos: sq(3, c + rng.pick([-1, 1])) },
    ])
    placements.push({ ...support, owner: S })
    addAround(rng, king, { ...GUARDS, rows: [0, 2], count: [0, 2] }, G, placements)
    addAround(
      rng,
      king,
      {
        types: ['gin', 'kin', 'kei', 'hi', 'kaku', 'kyo'],
        rows: [2, 4],
        cols: [-3, 3],
        count: [1, 2],
      },
      S,
      placements,
    )
    const other = rng.pick([
      { gin: 1 },
      { kei: 1 },
      { kyo: 1 },
      { kin: 1 },
      { hi: 1 },
      { gin: 1, kei: 1 },
    ])
    return { placements, subject: king, hand: { fu: 1, ...other } }
  },
  intended: (m, ctx) => !(isDrop(m) && pieceOf(ctx, m) === 'fu'),
  trap: (m, _ctx, k) => isAdjacent(m, k),
  trapLabel: '詰まない「玉のとなりへの王手」',
  // 玉のまわりをふさいだ形なので、逃げ道はもともと少ない
  minEscapes: 0,
  hint: 'いちばん先に思いつく詰ませ方が、反則になっていないかを確かめるにゃ。玉のまわりで、守りの駒が利いていないマスを見るにゃ。',
  extra: (ctx, k) =>
    !ctx.state.board[k.row + 1][k.col] && isDropPawnMate(ctx.state, headOf(k), S)
      ? null
      : '玉の前に歩を打っても打ち歩詰めにならない',
  note: (_ctx, k) => `${squareName(headOf(k))}に歩を打っても詰むけど、それは打ち歩詰めで反則にゃ。`,
  instruction: () =>
    '1手で相手の玉を詰ませるにゃ！持ち駒も使えるにゃ。でも、反則には気をつけるにゃ。',
})

/** 応用: 盤の歩を突いて詰む（突き歩詰めは反則ではない）。ほかの王手は詰まない */
export const apMateTsukiFu = appliedMate({
  id: 'ap-mate-tsuki-fu',
  description:
    '【応用】盤の上の歩を1つ前に突いて詰む（打った歩でなければ反則ではない）。歩のうしろの香・飛車が、突いた歩をささえる。持ち駒の王手は詰まない',
  level: 'applied',
  sample: (rng) => {
    const c = rng.int(1, 7)
    const king = sq(0, c)
    const placements: Placement[] = [
      { type: 'ou', owner: G, pos: king },
      { type: 'fu', owner: S, pos: sq(2, c) },
      // 歩のうしろから、突いた歩をささえる香か飛車（突く前は歩がじゃまで、ほかの駒は玉の頭へ行けない）
      { type: rng.pick(['kyo', 'hi'] as const), owner: S, pos: sq(rng.int(3, 6), c) },
    ]
    // 玉の横・斜め下を、突いた歩に利かない相手の駒でふさぐ
    for (const dc of [-1, 1]) {
      placements.push({ type: rng.pick(['kyo', 'kei'] as const), owner: G, pos: sq(0, c + dc) })
      placements.push({ type: rng.pick(['fu', 'gin'] as const), owner: G, pos: sq(1, c + dc) })
    }
    addAround(rng, king, { ...GUARDS, rows: [1, 3], cols: [-3, 3], count: [0, 2] }, G, placements)
    addAround(
      rng,
      king,
      { types: ['gin', 'kin', 'kei'], rows: [2, 4], cols: [-3, 3], count: [0, 2] },
      S,
      placements,
    )
    addAround(rng, king, CLUTTER_GOTE, G, placements)
    addAround(rng, king, { ...CLUTTER_SENTE, rows: [4, 7] }, S, placements)
    // 持ち駒は、玉の頭に打っても王手にならない駒（打てば詰む手を作らない）
    const hand = rng.pick<CapturedPieces>([
      { kei: 1, kaku: 1 },
      { kaku: 1, fu: 1 },
      { kei: 1, kaku: 1, fu: 1 },
      { kei: 1, fu: 1 },
    ])
    return { placements, subject: king, hand: { ...hand } }
  },
  intended: (m, ctx, k) => !isDrop(m) && pieceOf(ctx, m) === 'fu' && isHead(m, k),
  trap: () => true,
  trapLabel: '詰まない王手',
  minEscapes: 0,
  minNearTraps: 1,
  samePieceTrap: false,
  maxAttempts: 200_000,
  hint: '持ち駒を打つ王手だけでなく、盤の上の駒を動かす王手も考えるにゃ。玉のまわりを見るにゃ。',
  note: () => '打った歩で詰ますのは反則だけど、盤の歩を突いて詰ますのは反則じゃないにゃ。',
  instruction: () =>
    '1手で相手の玉を詰ませるにゃ！持ち駒も使えるにゃ。でも、反則には気をつけるにゃ。',
})

/** 実戦の囲いの局面（両方の玉が囲いの中。相手の囲いは守りの駒がいくつかはがれた形） */
const realMateSample = (rng: Rng): Sampled => {
  const placements: Placement[] = []
  const castle = rng.pick(GOTE_CASTLES)
  const king = placeCastle(rng, castle, G, placements)
  placeCastle(rng, rng.pick(SENTE_CASTLES), S, placements)
  // 攻めの駒（玉の近く）
  addAround(
    rng,
    king,
    {
      types: ['to', 'to', 'fu', 'kei', 'gin', 'kin', 'ryu', 'uma', 'kyo'],
      rows: [1, 3],
      cols: [-3, 3],
      count: [2, 3],
    },
    S,
    placements,
  )
  // 遠くからの大駒（ないこともある）
  addAround(
    rng,
    king,
    { types: ['ryu', 'hi', 'kaku', 'uma'], rows: [0, 5], cols: [-6, 6], count: [0, 1] },
    S,
    placements,
  )
  // 相手の攻めの駒（自分の玉の近く。王手にはならない所）
  addAround(
    rng,
    at(5, 7),
    { types: ['to', 'gin', 'kei', 'hi', 'kaku'], rows: [-2, 0], cols: [-3, 3], count: [1, 2] },
    G,
    placements,
  )
  const hand = rng.pick<CapturedPieces>([
    { kin: 1 },
    { gin: 1 },
    { kin: 1, gin: 1 },
    { kin: 1, kei: 1 },
    { gin: 1, kei: 1 },
    { hi: 1 },
    { kaku: 1, gin: 1 },
    { kin: 1, fu: 1 },
  ])
  const goteHand = rng.pick<CapturedPieces>([{}, { fu: 1 }, { fu: 2 }, { fu: 1, gin: 1 }])
  return { placements, subject: king, hand: { ...hand }, goteHand: { ...goteHand } }
}

/** 実戦の3手詰めの形: 捨て駒（相手が1手目の駒を取る）か、追いこみ（玉が逃げた先で詰む）か */
export type RealMate3Shape = 'sute' | 'nige' | 'aigoma'

/** 実戦の3手詰めの問題の意図（テスト用） */
export interface RealMate3Meta {
  kind: 'mate3'
  shape: RealMate3Shape
}

const mate3Cache = new Map<string, ReturnType<typeof mate3Lines>>()
function linesOf(ctx: PatternContext) {
  let lines = mate3Cache.get(ctx.sfen)
  if (!lines) {
    lines = mate3Lines(ctx.state)
    mate3Cache.set(ctx.sfen, lines)
  }
  return lines
}

/** アプリが指す応手の形 */
function shapeOf(ctx: PatternContext, line: ReturnType<typeof mate3Lines>[number]): RealMate3Shape {
  if (samePos(line.pick.reply.move.to, line.first.move.to)) return 'sute'
  const s1 = playOn(ctx.state, line.first)
  const r = line.pick.reply.move
  if (r.type === 'move' && s1.board[r.from.row][r.from.col]?.type === 'ou') return 'nige'
  return 'aigoma'
}

/** ソルバーで読んだ、n 手以内に詰む手（成る・成らないを同じに見る手のかぎ）。読み切れなければ null */
function solverMates(sfen: string, depth: number): Set<string> | null {
  try {
    const sv = new solver.MateSolver(
      { ...parseAppSfen(sfen), turn: 'sente' },
      { nodeLimit: 2_000_000 },
    )
    return new Set(sv.matingMoves(depth).map(moveKey))
  } catch {
    return null
  }
}

const REAL_MATE3_TEXT: Record<'capture' | 'escape' | 'aigoma' | 'aigomaMove', string> = {
  capture: '駒を取られたにゃ。でも、これで詰ませられるにゃ！',
  escape: '玉が逃げたにゃ。逃げた先で詰ませるにゃ！',
  aigoma: '間に駒を打たれたにゃ。それでも詰ませられるにゃ！',
  aigomaMove: '盤の駒を間に動かされたにゃ（これも合駒にゃ）。それでも詰ませられるにゃ！',
}

/**
 * 実戦: 相手の囲いを3手で詰ます（1手では詰まない）。1手目は捨て駒か、玉を逃げ道の少ない所へ追いこむ王手。
 * 相手のどの応手にも詰ませ方があり（相手の最善の応手まで読む）、1手目はちょうど1つ。両方の玉がある
 */
interface Mate3Spec {
  id: string
  description: string
  level: Level
  sample(rng: Rng): Sampled
  /** 盤の駒の数の下限 */
  minPieces: number
  /** 王手の数の下限（まぎれ） */
  minChecks: number
  instruction(ctx: PatternContext): string
}

function mate3Pattern(o: Mate3Spec): Pattern {
  return withinSet({
    id: o.id,
    description: o.description,
    level: o.level,
    difficulty: 3,
    maxAttempts: 60_000,
    sample: o.sample,
    reject: (ctx) => {
      if (!senteSafe(ctx)) return '自分の玉が王手されている'
      if (pieceCount(ctx) < o.minPieces) return '盤の駒が少ない'
      if (hasMate1(ctx.state)) return '1手で詰む'
      if (new Set(checkMoves(ctx).map(moveIdea)).size < o.minChecks) return '王手が少ない'
      const lines = linesOf(ctx)
      if (lines.length === 0) return '3手で詰まない'
      if (new Set(lines.map((l) => moveIdea(l.first))).size !== 1) return '1手目が1つに決まらない'
      let paths = 0
      for (const line of lines) {
        if (line.pick.mates.length > 2) return '3手目の詰ませ方が多すぎる'
        paths += line.pick.mates.length
      }
      if (paths > 4) return '詰ませ方が多すぎる'
      // 1手目が王手しかない形は出さない（王手が6つ以上あるので、まぎれは多い）
      const s1 = solverMates(ctx.sfen, 1)
      const s3 = solverMates(ctx.sfen, 3)
      if (!s1 || !s3) return 'ソルバーで読み切れない'
      if (s1.size > 0) return 'ソルバーでは1手で詰む'
      const firsts = new Set(lines.map((l) => moveKey(encodeUsi(l.first.sfen))))
      if (s3.size !== firsts.size || [...s3].some((k) => !firsts.has(k))) {
        return 'ソルバーの3手詰めの1手目と合わない'
      }
      return null
    },
    solve: (ctx) => {
      const paths: Step[][] = []
      for (const line of linesOf(ctx)) {
        const s1 = playOn(ctx.state, line.first)
        const r = line.pick.reply.move
        const kind =
          s1.board[r.to.row][r.to.col] !== null
            ? 'capture'
            : r.type === 'move' && s1.board[r.from.row][r.from.col]?.type === 'ou'
              ? 'escape'
              : r.type === 'drop'
                ? 'aigoma'
                : 'aigomaMove'
        for (const m3 of [...line.pick.mates].sort((a, b) => a.sfen.localeCompare(b.sfen))) {
          paths.push([
            line.first.sfen,
            line.pick.reply.sfen,
            { move: m3.sfen, instruction: REAL_MATE3_TEXT[kind] },
          ])
        }
      }
      return paths
    },
    instruction: o.instruction,
    explanation: (ctx) => {
      const lines = linesOf(ctx)
      const line = lines[0]
      // 3手目の詰みが2つ以上なら全部書く（アプリは解説を1つしか持てず、どの詰みを指しても同じ解説が出る）。
      // 成・成らずのちがいだけの手は1つにまとめる
      const lastOf = (l: (typeof lines)[number]) => {
        const s1 = playOn(ctx.state, l.first)
        const s2 = playOn(s1, l.pick.reply, 'gote')
        const bases = new Set<string>()
        const reply = kifuOf(s1, l.pick.reply.sfen, G)
        const last = l.pick.mates
          .filter((m) => {
            const b = m.sfen.replace(/\+$/, '')
            if (bases.has(b)) return false
            bases.add(b)
            return true
          })
          .map((m) => kifuOf(s2, m.sfen, S))
          .join('か')
        return { reply, last }
      }
      const first = moveText(ctx, line.first)
      const { reply, last } = lastOf(line)
      // 1手目の成・不成で、3手目の手の名前が変わるとき（▲４一飛 → ▲３一飛成、▲４一飛成 → ▲３一龍）
      const variants = lines
        .slice(1)
        .filter((l) => l.first.sfen !== line.first.sfen)
        .map((l) => ({ l, ...lastOf(l) }))
        .filter((v) => v.last !== last)
        .map(
          (v) =>
            `1手目を${kifuOf(ctx.state, v.l.first.sfen, S)}と指したときは、${v.reply === reply ? '' : `${v.reply}に`}${v.last}で詰みにゃ。`,
        )
        .join('')
      const shape = shapeOf(ctx, line)
      const opening =
        shape === 'sute'
          ? `最初に${first}のが正解にゃ。ただで取られる所に駒を捨てる王手にゃ。${reply}と取らせると、玉のまわりがふさがって、${last}で詰みにゃ。`
          : shape === 'nige'
            ? `最初に${first}手で王手するのが正解にゃ。玉は${reply}と逃げるしかなく、逃げた先で${last}と詰みにゃ。`
            : `最初に${first}手で王手するのが正解にゃ。${reply}と間に駒を入れても、${last}で詰みにゃ。`
      // いちばん思いつきやすい1手の王手（玉のとなりへの王手）が、なぜだめか
      const king = findKing(ctx, G)
      const firstIdea = moveIdea(line.first)
      const natural = checkMoves(ctx).find(
        (m) => moveIdea(m) !== firstIdea && king !== null && isAdjacent(m, king),
      )
      const why = natural
        ? `いきなり${moveText(ctx, natural)}手で王手しても、${refuteCheck(ctx, natural)}にゃ。`
        : ''
      return `${opening}${variants}${why}`
    },
    hint: (ctx) =>
      mateHint(
        ctx,
        '1手では詰まないにゃ。1手目は、玉の逃げ道を先にふさぐ手か、駒を捨てて玉を呼びこむ手を考えるにゃ。',
      ),
    meta: (ctx): RealMate3Meta => ({ kind: 'mate3', shape: shapeOf(ctx, linesOf(ctx)[0]) }),
    marks: (ctx) => {
      const lines = linesOf(ctx)
      return {
        from: lines.flatMap((l) => (l.first.move.type === 'move' ? [l.first.move.from] : [])),
        to: lines.map((l) => l.first.move.to),
        targets: [],
      }
    },
  })
}

export const realMate: Pattern = mate3Pattern({
  id: 'real-mate3-castle',
  description:
    '【実戦】相手の囲い（美濃・矢倉・舟・穴熊。守りの駒がいくつかはがれた形）を3手で詰ます。1手では詰まない。1手目は捨て駒か、逃げ道を先に消す王手。相手のどの応手にも詰ませ方がある',
  level: 'real',
  sample: realMateSample,
  minPieces: 18,
  minChecks: 6,
  instruction: (ctx) =>
    hasHand(ctx)
      ? '実戦の形にゃ。3手で相手の玉を詰ませるにゃ！王手 → 相手の応手 → 詰み、の順にゃ。持ち駒も使えるにゃ。'
      : '実戦の形にゃ。3手で相手の玉を詰ませるにゃ！王手 → 相手の応手 → 詰み、の順にゃ。',
})

// =============================================================================
// 王手のかわし方
// =============================================================================

/** かわし方の種類 */
export type EvasionKind = 'escape' | 'capture' | 'aigoma' | 'any'

/** 応用・実戦のかわし方の問題の意図（テスト用） */
export interface EvasionMeta {
  kind: 'evasion'
  evasion: EvasionKind
  /** 正解の手の点（駒の損得。先手から見た値） */
  best: number
  /** 2番目に良い手（正解でない手）の点 */
  second: number
}

/** 読む手数（根の手を含む）と、正解が2番目より良くないといけない差（駒の価値。歩 = 1。3 = 香1枚分） */
const EVASION_DEPTH = 4
const EVASION_MARGIN = 3

const scoreCache = new Map<string, Map<string, number>>()

/** 根の手（成る・成らないは同じ手）ごとの、駒の損得の点（先手から見た値） */
function evasionScores(sfen: string): Map<string, number> {
  let out = scoreCache.get(sfen)
  if (out) return out
  out = new Map()
  const pos = fromState({ ...parseAppSfen(sfen), turn: 'sente' })
  for (const [m, s] of rootScores(pos, EVASION_DEPTH, 2_000_000)) {
    const k = moveKey(m)
    out.set(k, Math.max(out.get(k) ?? Number.NEGATIVE_INFINITY, s))
  }
  scoreCache.set(sfen, out)
  return out
}

const keyOf = (m: LegalMove) => moveKey(encodeUsi(m.sfen))

function kingMove(ctx: PatternContext, m: LegalMove): boolean {
  return m.move.type === 'move' && ctx.state.board[m.move.from.row][m.move.from.col]?.type === 'ou'
}

/** 自分の玉に王手している相手の駒のマス */
function checkersOf(ctx: PatternContext): Position[] {
  const king = findKing(ctx, S)
  if (!king) return []
  const out: Position[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = ctx.state.board[row][col]
      if (p?.owner === G && attacks(ctx, sq(row, col), king)) out.push(sq(row, col))
    }
  }
  return out
}

/** かわし方の種類: 王手している駒を取る／玉が逃げる（ほかの駒を取りながらでも）／間に駒を置く */
function evasionKindOf(ctx: PatternContext, m: LegalMove): 'escape' | 'capture' | 'aigoma' {
  if (checkersOf(ctx).some((c) => samePos(c, m.move.to))) return 'capture'
  if (kingMove(ctx, m)) return 'escape'
  return 'aigoma'
}

/** 正解（いちばん良いかわし方）と、2番目の点 */
function evasionAnswer(ctx: PatternContext): {
  correct: LegalMove[]
  best: number
  second: number
} {
  const scores = evasionScores(ctx.sfen)
  const best = Math.max(...scores.values())
  const correctKeys = new Set([...scores].filter(([, s]) => s === best).map(([k]) => k))
  const second = Math.max(
    Number.NEGATIVE_INFINITY,
    ...[...scores].filter(([k]) => !correctKeys.has(k)).map(([, s]) => s),
  )
  return { correct: ctx.legal.filter((m) => correctKeys.has(keyOf(m))), best, second }
}

/** 探索の駒の種類（0〜14）の名前 */
const ENGINE_PIECE = [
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

/** 駒の種類（0〜14）の価値（駒の損得の読みと同じ。歩 = 1） */
const ENGINE_VALUE = [0, 1, 3, 4, 5, 6, 8, 10, 0, 1, 3, 4, 5, 8, 10]

/**
 * まぎれの手（正解でない手）を指したあと、どう損をするか（読み筋のはじめの取り合いで、相手が取る自分の駒のうち、いちばん高い駒）。
 * 例: 「△７六香と銀を取られて」。相手のすぐの手が駒を取る手でない・香より安い駒（歩）しか取られないなら null
 */
function refuteEvasion(sfen: string, m: LegalMove): string | null {
  const pos = fromState({ ...parseAppSfen(sfen), turn: 'sente' })
  pos.doMove(encodeUsi(m.sfen))
  const line = principalVariation(pos, EVASION_DEPTH - 1)
  const done: number[] = []
  let best: { text: string; value: number } | null = null
  const said: string[] = []
  for (const [i, x] of line.entries()) {
    const captured = pos.board[moveToSq(x)]
    // 取り合いだけを言う（駒を取らない手が来たら、そこで終わり。初心者に読み筋の途中の手は言わない）
    if (!captured) break
    const ja = `${i % 2 === 0 ? '△' : '▲'}${toJapanese(pos, x)}`
    said.push(ja)
    if (i % 2 === 0 && !(captured & 16)) {
      const value = ENGINE_VALUE[captured & 15]
      if (!best || value > best.value) {
        best = { text: `${said.join(' ')}と${ENGINE_PIECE[captured & 15]}を取られて`, value }
      }
    }
    pos.doMove(x)
    done.push(x)
  }
  for (let i = done.length - 1; i >= 0; i--) pos.undoMove(done[i])
  return best && best.value >= 3 ? best.text : null
}

/**
 * 正解のかわし方のあと、相手に駒をただで取られないことを言う（読みで確かめる）。
 * 取られても取り返せる → 「△５八と と取られても、▲同金と取り返せるにゃ」。
 * 相手に駒を取る手がない → 「そのあと、相手に取られる駒がないにゃ」。
 * ただで取られる駒が残るなら null（その局面は使わない）
 */
function evasionSafeText(sfen: string, m: LegalMove): string | null {
  const pos = fromState({ ...parseAppSfen(sfen), turn: 'sente' })
  const mv = encodeUsi(m.sfen)
  pos.doMove(mv)
  try {
    // 相手の番。相手が2手（相手・自分）とその先の取り合いで、駒を得できないか
    const base = -senteMaterial(pos)
    const scores = rootScores(pos, 2)
    if (scores.size === 0) return null
    const goteBest = Math.max(...scores.values())
    if (goteBest > base) return null
    const line = principalVariation(pos, 2)
    const [g, r] = line
    if (g !== undefined && pos.board[moveToSq(g)] && !(pos.board[moveToSq(g)] & 16)) {
      const gText = `△${toJapanese(pos, g)}`
      pos.doMove(g)
      const back = r !== undefined && moveToSq(r) === moveToSq(g) ? `▲${toJapanese(pos, r)}` : null
      pos.undoMove(g)
      if (back) return `${gText}と取られても、${back}と取り返せるにゃ。`
    }
    const anyCapture = [...scores.keys()].some((x) => {
      const c = pos.board[moveToSq(x)]
      return c !== 0 && c !== undefined && !(c & 16)
    })
    return anyCapture
      ? 'そのあと、相手にただで取られる駒がないにゃ。'
      : 'そのあと、相手に取られる駒がないにゃ。'
  } finally {
    pos.undoMove(mv)
  }
}

const EVASION_TEXT: Record<'escape' | 'capture' | 'aigoma', string> = {
  escape: '逃げる',
  capture: '取る',
  aigoma: '合駒する',
}

interface EvasionSpec {
  id: string
  description: string
  level: Level
  kind: EvasionKind
  sample(rng: Rng): Sampled
  instruction: string
  lesson: string
  /** 盤の駒の数の下限（既定 10） */
  minPieces?: number
  /** 候補の手（成る・成らないは同じ）の数の下限（既定 12） */
  minIdeas?: number
  /** 両王手（王手している駒が2つ。逃げるしかない） */
  doubleCheck?: boolean
  /** 合駒は盤の駒を動かす手（移動合） */
  moveAigoma?: boolean
  /** 解説の最初に足す一言（両王手・移動合のわけ） */
  note?: string
  /** ヒントの文（既定は3つのかわし方をならべる考え方） */
  hint?: string
}

const correctKeys = (correct: LegalMove[]) => new Set(correct.map(keyOf))

/** 駒を取る手か（相手の駒のあるマスへ動く） */
function grabValue(ctx: PatternContext, m: LegalMove): number {
  const t = ctx.state.board[m.move.to.row][m.move.to.col]
  return t?.owner === G
    ? 1 + (['fu', 'kyo', 'kei', 'gin', 'kin', 'kaku', 'hi'].indexOf(t.type) + 1)
    : 0
}

/** 解説で説明するまぎれ: いちばん高い駒を取る手 → 王手 → ほかの種類のかわし方 */
function evasionDecoy(ctx: PatternContext, correct: LegalMove[]): LegalMove | undefined {
  const ok = correctKeys(correct)
  const wrong = ctx.legal.filter((m) => !ok.has(keyOf(m)))
  const c = correct[0]
  return (
    [...wrong]
      .filter((m) => grabValue(ctx, m) > 0)
      .sort((a, b) => grabValue(ctx, b) - grabValue(ctx, a))[0] ??
    wrong.find((m) => givesCheck(ctx, m)) ??
    wrong.find((m) => evasionKindOf(ctx, m) !== evasionKindOf(ctx, c))
  )
}

function evasion(spec: EvasionSpec): Pattern {
  const pattern: Pattern = {
    id: spec.id,
    description: spec.description,
    level: spec.level,
    difficulty: 3,
    maxAttempts: 300_000,
    ...(spec.minIdeas !== undefined && { minCandidates: spec.minIdeas }),
    // 守りの問題の確かめに、「同じだけよいかわし方がほかにない」（深さ5の読み）を足す
    soundness: ['loss', 'mated', 'coop', 'better', 'mate', 'engine', 'equal'],
    sample: spec.sample,
    reject: (ctx) => {
      if (!isCheck(ctx.state.board, S)) return '王手されていない'
      if (isCheck(ctx.state.board, G)) return '相手の玉に王手がかかっている'
      const checkers = checkersOf(ctx).length
      if (spec.doubleCheck ? checkers !== 2 : checkers !== 1)
        return '王手している駒の数が型とちがう'
      if (new Set(ctx.legal.map(moveIdea)).size < (spec.minIdeas ?? 12)) return '候補の手が少ない'
      if (pieceCount(ctx) < (spec.minPieces ?? 10)) return '盤の駒が少ない'
      if (!ctx.legal.some((m) => capturesPiece(ctx, m) || givesCheck(ctx, m))) {
        return 'まぎれの手（取る手・王手）がない'
      }
      const { correct, best, second } = evasionAnswer(ctx)
      if (best <= -900) return 'どうかわしても詰まされる'
      if (best >= 900) return 'かわしたあとに詰ませられる'
      // 正解はひとつ（同じくらいの手が2つあると、やねうら王で読むとどちらかが悪いことが多い）
      if (new Set(correct.map(moveIdea)).size > 1) return 'いちばん良いかわし方が2つ以上ある'
      if (best - second < EVASION_MARGIN) return 'いちばん良いかわし方と、ほかの手の差が小さい'
      const kinds = new Set(correct.map((m) => evasionKindOf(ctx, m)))
      if (spec.kind !== 'any' && (kinds.size !== 1 || !kinds.has(spec.kind))) {
        return `正解が「${EVASION_TEXT[spec.kind as 'escape']}」でない`
      }
      if (spec.kind === 'aigoma' && !spec.moveAigoma && !correct.every((m) => isDrop(m)))
        return '合駒が持ち駒を打つ手でない'
      if (spec.moveAigoma && !correct.every((m) => !isDrop(m)))
        return '合駒が盤の駒を動かす手でない'
      // ほかの種類のかわし方もできる（逃げる・取る・合駒のどれか2つ以上）。両王手は逃げるしかない
      const all = new Set(ctx.legal.map((m) => evasionKindOf(ctx, m)))
      if (!spec.doubleCheck && all.size < 2) return 'かわし方が1種類しかない'
      // 両王手: 逃げ道が2つ以上あって、選ぶ
      if (spec.doubleCheck && ctx.legal.filter((m) => kingMove(ctx, m)).length < 2)
        return '玉の逃げ道が1つしかない'
      // 解説に書けること: 正解のあとに駒をただで取られない・まぎれの手で何を取られるか（読み筋）
      if (!evasionSafeText(ctx.sfen, correct[0])) return '正解のあと、駒をただで取られる'
      const decoy = evasionDecoy(ctx, correct)
      if (!decoy || !refuteEvasion(ctx.sfen, decoy)) return 'まぎれの手で何を損するかが読み筋にない'
      // 駒を取るかわし方（いちばん迷う手）は、どれも取ったあとに香より高い駒を取られる
      const grabs = ctx.legal.filter(
        (m) => !correctKeys(correct).has(keyOf(m)) && capturesPiece(ctx, m),
      )
      if (grabs.some((m) => !refuteEvasion(ctx.sfen, m)))
        return '駒を取るかわし方の損が読み筋にない'
      // さいごに、やねうら王で: 正解がほかのどの手よりはっきりよい（自作の読みは駒の損得だけを見るので、
      // 駒の働き・玉の危なさで正解が入れかわることがある）。結果は evasion.json に残す
      // （やねうら王は1局面3秒ほどかかるので、ほかの確かめに通ったものだけ読む）
      if (soundnessEnabled()) {
        const moveTree = correct.map((m) => [m.sfen] as Step[])
        const own = soundIssues(pattern, {
          sfen: ctx.sfen,
          instruction: spec.instruction,
          moveTree,
        })
        if (own.length > 0) return `問題の確かめに落ちた（${own[0]}）`
        const placed = placeKings(
          ctx.sfen,
          correct.map((m) => [m.sfen]),
        )
        const issue = evasionEngineIssue(
          placed.sfen,
          correct.map((m) => m.sfen),
        )
        if (issue) return 'やねうら王で読むと、正解がはっきり1つに決まらない'
      }
      return null
    },
    solve: (ctx) => evasionAnswer(ctx).correct.map((m) => [m.sfen] as Step[]),
    instruction: () => spec.instruction,
    // ヒント: 考え方だけ言う。盤は光らせない（玉を光らせると「逃げる」、王手している駒を光らせると「取る」の答えを言ってしまう）
    hint: () => ({
      text:
        spec.hint ??
        '逃げる・取る・合駒を全部ならべて、そのあと相手にどの駒を取られるかまで読むにゃ。',
    }),
    explanation: (ctx, _p, moveTree) => {
      const first = new Set(moveTree.map((seq) => seq[0] as string))
      const correct = ctx.legal.filter((m) => first.has(m.sfen))
      const c = correct[0]
      const kind = EVASION_TEXT[evasionKindOf(ctx, c)]
      const safe = evasionSafeText(ctx.sfen, c) ?? ''
      const decoy = evasionDecoy(ctx, correct)
      const reply = decoy ? refuteEvasion(ctx.sfen, decoy) : null
      const decoyText = decoy && reply ? `${moveText(ctx, decoy)}と、${reply}しまうにゃ。` : ''
      // 玉が逃げた先の駒を取る手は「玉で桂を取る（逃げる）」と読みにくいので、逃げる手として書く
      const grabbed = ctx.state.board[c.move.to.row][c.move.to.col]
      const head =
        evasionKindOf(ctx, c) === 'escape' && grabbed
          ? `玉を${squareName(c.move.to)}へ逃げるのが正解にゃ（${kind}かわし方）。逃げた先の${PIECE_LABEL[grabbed.type]}も取れるにゃ。`
          : `${moveText(ctx, c)}のが正解にゃ（${kind}かわし方）。`
      return `${head}${spec.note ?? ''}${safe}${decoyText}${spec.lesson}`
    },
    meta: (ctx): EvasionMeta => {
      const { best, second } = evasionAnswer(ctx)
      return { kind: 'evasion', evasion: spec.kind, best, second }
    },
  }
  return withinSet(pattern)
}

/** 自分の玉と、遠く（か近く）から王手する相手の駒 */
function checkerAt(rng: Rng, king: Position, near: boolean): Placement | null {
  if (near) {
    const type = rng.pick(['kin', 'gin', 'kei', 'fu'] as const)
    const pos =
      type === 'kei'
        ? add(king, -2, rng.pick([-1, 1]))
        : type === 'fu'
          ? add(king, -1, 0)
          : add(king, -1, rng.int(-1, 1))
    return inBoard(pos) ? { type, owner: G, pos } : null
  }
  const type = rng.pick(['hi', 'kaku', 'kyo', 'ryu', 'uma'] as const)
  const dirs =
    type === 'hi' || type === 'ryu'
      ? [DIRS.front, DIRS.left, DIRS.right]
      : type === 'kyo'
        ? [DIRS.front]
        : [DIRS.frontLeft, DIRS.frontRight]
  const line = ray(king, rng.pick(dirs))
  const pos = line[rng.int(2, 5)]
  return pos ? { type, owner: G, pos } : null
}

const HANDS: CapturedPieces[] = [
  { kin: 1 },
  { gin: 1 },
  { kin: 1, gin: 1 },
  { fu: 1, gin: 1 },
  { fu: 1, kin: 1, gin: 1 },
  { kei: 1, gin: 1 },
  { kaku: 1 },
  { fu: 1, kin: 1 },
]

const REAL_HANDS: CapturedPieces[] = [
  { gin: 1 },
  { fu: 1, gin: 1 },
  { kei: 1, gin: 1 },
  { kaku: 1 },
  { fu: 1 },
  { fu: 1, kei: 1 },
]

/**
 * 相手の玉と守りの駒（金・銀・歩）。自分の玉から遠い筋の1段目。
 * 玉がないと、やねうら王が「相手の玉を詰ませる手」を読んで、どのかわし方でも勝ちになってしまう
 */
function goteCamp(rng: Rng, king: Position): Placement[] {
  const col = king.col <= 4 ? rng.int(6, 8) : rng.int(0, 2)
  const inner = col <= 4 ? col + 1 : col - 1
  return [
    { type: 'ou', owner: G, pos: { row: 0, col } },
    { type: 'kin', owner: G, pos: { row: 1, col: inner } },
    { type: 'gin', owner: G, pos: { row: 1, col } },
    { type: 'fu', owner: G, pos: { row: 2, col } },
    { type: 'fu', owner: G, pos: { row: 2, col: inner } },
  ]
}

/** 応用のかわし方の局面: 玉のまわりに自分と相手の駒を少し、持ち駒あり。相手の玉は遠くの隅で守られている */
function evasionSample(near: number, helpCapture = false) {
  return (rng: Rng): Sampled => {
    const king = cell(rng, [5, 8], [1, 7])
    const placements: Placement[] = [{ type: 'ou', owner: S, pos: king }, ...goteCamp(rng, king)]
    const checker = checkerAt(rng, king, rng.next() < near)
    if (checker && !placements.some((p) => samePos(p.pos, checker.pos))) {
      placements.push(checker)
      // 取る問題: 王手している駒のとなりに、自分の駒を1枚（取れる駒をふやす）
      if (helpCapture) {
        addAround(
          rng,
          checker.pos,
          {
            types: ['kin', 'gin', 'kei', 'hi', 'kaku'],
            rows: [-1, 2],
            cols: [-1, 1],
            count: [1, 1],
          },
          S,
          placements,
        )
      }
    }
    // 玉の近くの相手の駒は少しだけ（多いと、どうかわしても負けの局面になる）。盤の駒の数は、
    // 相手の陣の守りの駒でふやす（やねうら王で確かめると、攻めの駒が多い局面は「もう負け」が多かった）
    addAround(
      rng,
      king,
      { types: ['kin', 'gin', 'kei', 'fu', 'to'], rows: [-3, 1], cols: [-3, 3], count: [1, 2] },
      G,
      placements,
    )
    addAround(
      rng,
      king,
      {
        types: ['fu', 'fu', 'kyo', 'kei', 'gin', 'kin'],
        rows: [-8, -5],
        cols: [-4, 4],
        count: [2, 3],
      },
      G,
      placements,
    )
    addAround(
      rng,
      king,
      {
        types: ['kin', 'gin', 'fu', 'kei', 'kaku', 'hi', 'fu', 'kyo'],
        rows: [-3, 1],
        cols: [-4, 4],
        count: [2, 4],
      },
      S,
      placements,
    )
    return {
      placements,
      subject: king,
      hand: { ...rng.pick(HANDS) },
      goteHand: { ...rng.pick<CapturedPieces>([{}, {}, { fu: 1 }, { gin: 1 }]) },
    }
  }
}

const CHOOSE =
  '王手されているにゃ！逃げる・取る・合駒のうち、駒を損しないいちばんよいかわし方を選ぶにゃ。'

export const apEvadeEscape = evasion({
  id: 'ap-evade-escape',
  description:
    '【応用】王手されていて、逃げる・取る・合駒のどれもできる。取る手や合駒は駒を損し、玉を安全なマスへ逃げるのがいちばんよい',
  level: 'applied',
  kind: 'escape',
  sample: evasionSample(0.3),
  instruction:
    '王手されているにゃ！玉の逃げ方はいくつかあるけど、逃げたあとに駒を取られないマスをさがすにゃ。',
  lesson: '逃げる前に、逃げた先で駒を取られないか、次にまた王手されないかを確かめるにゃ。',
})

export const apEvadeCapture = evasion({
  id: 'ap-evade-capture',
  description:
    '【応用】王手している駒を取れる駒が2つ以上あるか、ほかのかわし方もある。どの駒で取るかで損得が変わる',
  level: 'applied',
  kind: 'capture',
  sample: evasionSample(0.6, true),
  instruction:
    '王手されているにゃ！王手している駒を取ってかわすにゃ。どの駒で取るのがいちばんよいか、取ったあとまで考えるにゃ。',
  lesson:
    '取れる駒がいくつかあるときは、取ったあとに取り返されないか、ほかの駒をねらわれないかで選ぶにゃ。',
})

export const apEvadeAigoma = evasion({
  id: 'ap-evade-aigoma',
  description:
    '【応用】遠くからの王手。持ち駒が2種類以上あり、打つ駒と打つ所で損得が変わる。逃げるより合駒がよい',
  level: 'applied',
  kind: 'aigoma',
  sample: evasionSample(0),
  instruction:
    '王手されているにゃ！持ち駒を間に打って防ぐにゃ。どの駒をどこに打てば、駒を損しないかな？',
  lesson:
    '合駒は、打った駒を取られても、すぐ取り返せる所に打つのが基本にゃ。どの駒をどこに打つかは、打ったあとに相手に何をされるかでくらべるにゃ。',
})

export const apEvadeAny = evasion({
  id: 'ap-evade-any',
  description:
    '【応用】王手されていて、逃げる・取る・合駒のどれかがいちばんよい（種類は局面で決まる）',
  level: 'applied',
  kind: 'any',
  sample: evasionSample(0.4),
  instruction: CHOOSE,
  lesson:
    '王手されたら、取る・合駒・逃げるの3つを全部ならべてから、いちばん損の少ない手を選ぶにゃ。',
})

/** 実戦: 自分の囲いが王手されている。相手の玉も囲いの中 */
export const realEvade = evasion({
  id: 'real-evade-castle',
  description:
    '【実戦】自分の囲い（美濃・舟・矢倉。守りの駒がいくつかはがれた形）の玉が王手されている。相手の玉も囲いの中。いちばんよいかわし方を選ぶ',
  level: 'real',
  kind: 'any',
  sample: (rng) => {
    const placements: Placement[] = []
    const king = placeCastle(rng, rng.pick(SENTE_CASTLES), S, placements)
    placeCastle(rng, rng.pick(GOTE_CASTLES), G, placements)
    const checker = checkerAt(rng, king, rng.next() < 0.5)
    if (checker && !placements.some((p) => samePos(p.pos, checker.pos))) placements.push(checker)
    addAround(
      rng,
      king,
      { types: ['to', 'gin', 'kei'], rows: [-3, 0], cols: [-3, 3], count: [0, 1] },
      G,
      placements,
    )
    addAround(
      rng,
      king,
      { types: ['kin', 'gin', 'kaku', 'hi'], rows: [-4, -1], cols: [-4, 4], count: [0, 1] },
      S,
      placements,
    )
    return {
      placements,
      subject: king,
      // 囲いに金が4枚あるので、持ち駒に金は入れない（駒1組を超えないように）
      hand: { ...rng.pick(REAL_HANDS) },
      goteHand: { ...rng.pick<CapturedPieces>([{}, { fu: 1 }, { gin: 1 }]) },
    }
  },
  instruction: `実戦の形にゃ。${CHOOSE}`,
  lesson:
    '囲いの中の玉は、逃げ道が少ないにゃ。取る・合駒・逃げるを全部くらべて、囲いをこわさない手を選ぶにゃ。',
})

// =============================================================================
// いろいろな王手（両王手・開き王手・移動合）と、中くらいのかわし方
// =============================================================================

/**
 * 中くらいのかわし方の局面: 玉のまわりの駒は4〜5枚（自分の玉・王手の駒・自分の駒2〜3枚・相手の駒0〜1枚）。
 * 持ち駒は1枚。相手の玉は遠くの隅で守られている
 */
function midEvasionSample(near: number) {
  return (rng: Rng): Sampled => {
    const king = cell(rng, [5, 8], [1, 7])
    const placements: Placement[] = [{ type: 'ou', owner: S, pos: king }, ...goteCamp(rng, king)]
    const checker = checkerAt(rng, king, rng.next() < near)
    if (checker && !placements.some((p) => samePos(p.pos, checker.pos))) placements.push(checker)
    addAround(
      rng,
      king,
      { types: ['kin', 'gin', 'kei', 'fu'], rows: [-3, 1], cols: [-3, 3], count: [0, 1] },
      G,
      placements,
    )
    addAround(
      rng,
      king,
      {
        types: ['kin', 'gin', 'fu', 'kei', 'kaku', 'hi'],
        rows: [-2, 1],
        cols: [-3, 3],
        count: [2, 3],
      },
      S,
      placements,
    )
    return {
      placements,
      subject: king,
      hand: { ...rng.pick<CapturedPieces>([{ fu: 1 }, { gin: 1 }, { kin: 1 }, {}]) },
    }
  }
}

/** 中くらい: 駒が少なめの局面で、逃げる・取る・合駒からいちばんよいかわし方を選ぶ */
/** 中くらいの「かわし方を選ぶ」: 答えの種類を決めて作る（取るばかりにならないように） */
function midEvade(kind: 'escape' | 'capture', near: number): Pattern {
  return evasion({
    id: `mid-evade-${kind}`,
    description: `【中くらい】玉のまわりの駒が4〜5枚の局面で王手されている。逃げる・取る・合駒のうち、${kind === 'escape' ? '逃げる' : '取る'}がいちばんよい（やねうら王でも正解が1つ）`,
    level: 'applied',
    kind,
    sample: midEvasionSample(near),
    minPieces: 9,
    minIdeas: 8,
    instruction: CHOOSE,
    lesson: '王手されたら、取る・合駒・逃げるを全部ならべて、そのあと駒を取られないかで選ぶにゃ。',
  })
}
export const midEvadeEscape = midEvade('escape', 0.3)
export const midEvadeCapture = midEvade('capture', 0.5)

/** 両王手の局面: 近くの駒と遠くの駒（飛・角・香）の2つで王手されている */
function doubleCheckSample(rng: Rng): Sampled {
  const king = cell(rng, [5, 8], [1, 7])
  const placements: Placement[] = [{ type: 'ou', owner: S, pos: king }, ...goteCamp(rng, king)]
  const checkers: Placement[] = []
  for (const near of [true, false]) {
    const checker = checkerAt(rng, king, near)
    if (checker && ![...placements, ...checkers].some((p) => samePos(p.pos, checker.pos)))
      checkers.push(checker)
  }
  placements.push(...checkers)
  addAround(
    rng,
    king,
    { types: ['kin', 'gin', 'kei', 'fu'], rows: [-3, 1], cols: [-3, 3], count: [0, 1] },
    G,
    placements,
  )
  addAround(
    rng,
    king,
    {
      types: ['kin', 'gin', 'fu', 'kei', 'kaku', 'hi'],
      rows: [-2, 1],
      cols: [-3, 3],
      count: [2, 3],
    },
    S,
    placements,
  )
  // 遠くからの王手の線の上の駒はどける（両王手にするため）
  const far = checkers[checkers.length - 1]
  const blocked = far ? between(far.pos, king) : []
  return {
    placements: placements.filter((p) => !blocked.some((b) => samePos(b, p.pos))),
    subject: king,
    hand: { ...rng.pick<CapturedPieces>([{ fu: 1 }, { gin: 1 }, { kin: 1 }]) },
  }
}

/** 2つのマスの間のマス（たて・横・ななめの線の上のときだけ） */
function between(a: Position, b: Position): Position[] {
  const dr = Math.sign(b.row - a.row)
  const dc = Math.sign(b.col - a.col)
  const straight = a.row === b.row || a.col === b.col
  const diag = Math.abs(b.row - a.row) === Math.abs(b.col - a.col)
  if (!straight && !diag) return []
  const out: Position[] = []
  for (let r = a.row + dr, c = a.col + dc; r !== b.row || c !== b.col; r += dr, c += dc)
    out.push(sq(r, c))
  return out
}

/** 両王手: 取る・合駒では防げない。逃げ道の中から、あとで駒を取られない所を選ぶ */
export const doubleCheckEvade = evasion({
  id: 'double-check-evade',
  description:
    '【両王手】2つの駒で同時に王手されている。取る・合駒では防げないので玉が逃げる。逃げ道は2つ以上あり、いちばんよい所を選ぶ',
  level: 'applied',
  // 逃げる（玉で王手の駒を取る手も、玉が動く手）
  kind: 'any',
  sample: doubleCheckSample,
  minPieces: 9,
  minIdeas: 2,
  doubleCheck: true,
  instruction: '両王手されているにゃ！どこへ逃げるのがいちばんよいかな？',
  note: '両王手は、ほかの駒で片方を取っても、間に駒を置いても、もう片方の王手が残るにゃ。だから玉が動くしかない（玉で取るのはよい）にゃ。',
  hint: '2つの駒が王手しているにゃ。玉が逃げられるマスを全部ならべて、逃げたあとに駒を取られないかを読むにゃ。',
  lesson: '両王手されたら、まず玉の逃げ道を全部さがすにゃ。',
})

/** 移動合: 持ち駒がない（か役に立たない）ので、盤の駒を間に動かして防ぐ */
export const moveAigomaEvade = evasion({
  id: 'move-aigoma-evade',
  description: '【移動合】遠くからの王手を、盤の上の駒を間に動かして防ぐ（移動合）のがいちばんよい',
  level: 'applied',
  kind: 'aigoma',
  sample: (rng) => {
    const king = cell(rng, [5, 8], [1, 7])
    const placements: Placement[] = [{ type: 'ou', owner: S, pos: king }, ...goteCamp(rng, king)]
    const checker = checkerAt(rng, king, false)
    if (checker && !placements.some((p) => samePos(p.pos, checker.pos))) placements.push(checker)
    // 間に動ける自分の駒（玉のとなり）と、ほかの駒
    addAround(
      rng,
      king,
      { types: ['kin', 'gin', 'kin'], rows: [-1, 1], cols: [-1, 1], count: [1, 2] },
      S,
      placements,
    )
    addAround(
      rng,
      king,
      { types: ['fu', 'kei', 'kaku', 'hi', 'gin'], rows: [-2, 1], cols: [-3, 3], count: [1, 2] },
      S,
      placements,
    )
    addAround(
      rng,
      king,
      { types: ['kin', 'gin', 'kei', 'fu'], rows: [-3, 0], cols: [-3, 3], count: [0, 1] },
      G,
      placements,
    )
    return { placements, subject: king, hand: { ...rng.pick<CapturedPieces>([{}, {}, { fu: 1 }]) } }
  },
  minPieces: 9,
  minIdeas: 6,
  moveAigoma: true,
  instruction: '王手されているにゃ！持ち駒がなくても、盤の駒で防げるかな？',
  note: '盤の駒を間に動かして防ぐのも合駒にゃ（移動合）。',
  hint: '遠くからの王手は、間に駒を置けば防げるにゃ。盤の上の駒で、間に動ける駒をさがすにゃ。',
  lesson: '合駒は持ち駒を打つだけじゃなく、盤の駒を動かしてもできるにゃ。',
})

/** 開き王手か: 動いた駒のうしろの駒（飛・角・香・龍・馬）が王手する */
function isDiscovered(ctx: PatternContext, m: LegalMove): boolean {
  if (m.move.type !== 'move') return false
  const nctx = { ...ctx, state: after(ctx, m) }
  const king = findKing(nctx, G)
  if (!king) return false
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = nctx.state.board[row][col]
      if (p?.owner !== S || samePos(sq(row, col), m.move.to)) continue
      if (attacks(nctx, sq(row, col), king)) return true
    }
  }
  return false
}

/** 開き王手の局面: 玉の筋（か斜め）に自分の飛・角・香、その間に自分の駒が1枚 */
function discoveredSample(rng: Rng): Sampled {
  const c = rng.int(1, 7)
  const king = sq(rng.int(0, 1), c)
  const placements: Placement[] = [{ type: 'ou', owner: G, pos: king }]
  const diag = rng.next() < 0.4
  const dist = rng.int(3, 5)
  const dc = diag ? rng.pick([-1, 1]) : 0
  const back = add(king, dist, dc * dist)
  const mid = add(king, rng.int(1, dist - 1), 0)
  const blockerPos = diag ? add(king, dist - 1, dc * (dist - 1)) : mid
  if (inBoard(back) && inBoard(blockerPos)) {
    placements.push({
      type: diag ? rng.pick(['kaku', 'uma'] as const) : rng.pick(['hi', 'kyo', 'ryu'] as const),
      owner: S,
      pos: back,
    })
    placements.push({
      type: rng.pick(['gin', 'kin', 'kei', 'fu', 'to'] as const),
      owner: S,
      pos: blockerPos,
    })
  }
  addAround(rng, king, DEFENDERS, G, placements)
  addAround(rng, king, GUARDS, G, placements)
  addAround(rng, king, CLUTTER_GOTE, G, placements)
  addAround(rng, king, CLUTTER_SENTE, S, placements)
  return {
    placements,
    subject: king,
    hand: { ...rng.pick<CapturedPieces>([{}, { fu: 1 }, { gin: 1 }]) },
  }
}

/** 開き王手で詰ます: 間の駒を動かすと、うしろの飛・角・香の王手になる */
export const apMateDiscovered = appliedMate({
  id: 'ap-mate-discovered',
  description:
    '【開き王手】間の自分の駒を動かすと、うしろの飛・角・香（龍・馬）の王手になって詰む。となりへの王手は詰まない',
  level: 'applied',
  sample: discoveredSample,
  intended: (m, ctx) => isDiscovered(ctx, m),
  trap: (m, _ctx, k) => isAdjacent(m, k),
  trapLabel: '詰まない「玉のとなりへの王手」',
  minChecks: 4,
  minEscapes: 1,
  minNearTraps: 1,
  samePieceTrap: false,
  maxAttempts: 300_000,
  hint: '玉の筋やななめに、自分の遠くまで利く駒がないか見るにゃ。間の駒をどけたらどうなるかな？',
  note: (_ctx, _k) => 'うしろの駒の王手なので、動いた駒はどこへ行ってもよいにゃ（開き王手）。',
  instruction: MATE_INSTRUCTION,
})

/** 応用: 腹金（玉の真横への金）で詰む。頭金は詰まない */
export const apMateHaraKin = appliedMate({
  id: 'ap-mate-hara-kin',
  description: '【腹金】玉の真横に金を置いて詰む。頭金（玉のすぐ前）は取られるか逃げられる',
  level: 'applied',
  sample: mateSample([{ kin: 1 }, { kin: 1, gin: 1 }, { kin: 1, fu: 1 }], OWN_KIN_GIN),
  intended: (m, ctx, k) =>
    pieceOf(ctx, m) === 'kin' && m.move.to.row === k.row && Math.abs(m.move.to.col - k.col) === 1,
  trap: (m, _ctx, k) => isHead(m, k),
  trapLabel: '詰まない頭金（玉の頭への王手）',
  note: () => '玉の真横の金を「腹金」というにゃ。',
  maxAttempts: 200_000,
  instruction: MATE_INSTRUCTION,
})

/** 応用: 尻金（玉のすぐうしろへの金）で詰む。頭金は詰まない */
export const apMateShiriKin = appliedMate({
  id: 'ap-mate-shiri-kin',
  description: '【尻金】玉のすぐうしろ（上の段）に金を置いて詰む。頭金は取られるか逃げられる',
  level: 'applied',
  sample: mateSample([{ kin: 1 }, { kin: 1, gin: 1 }, { kin: 1, fu: 1 }], OWN_KIN_GIN, {
    kingRows: [1, 1],
  }),
  intended: (m, ctx, k) =>
    pieceOf(ctx, m) === 'kin' && m.move.to.row === k.row - 1 && m.move.to.col === k.col,
  trap: (m, _ctx, k) => isHead(m, k),
  trapLabel: '詰まない頭金（玉の頭への王手）',
  note: () => '玉のすぐうしろの金を「尻金」というにゃ。',
  minEscapes: 1,
  maxAttempts: 300_000,
  instruction: MATE_INSTRUCTION,
})

/** 金・銀以外の駒の1手詰め（飛・角・桂・香は打つか動かす、龍・馬は盤の駒） */
type MatePiece = 'hi' | 'kaku' | 'kei' | 'kyo' | 'ryu' | 'uma'
const MATE_PIECE_NOTE: Record<MatePiece, string> = {
  hi: '飛車はたてと横に遠くまで利くから、離れた所からでも王手できるにゃ。',
  kaku: '角はななめに遠くまで利くから、離れた所からでも王手できるにゃ。',
  kei: '桂は駒を跳びこえて王手するから、間に駒を置いて防ぐことができないにゃ。',
  kyo: '香はまっすぐ前に遠くまで利くから、離れた所からでも王手できるにゃ。',
  ryu: '龍は飛車の動きに、ななめに1マスの動きが足されているにゃ。',
  uma: '馬は角の動きに、たて・横に1マスの動きが足されているにゃ。',
}

function apMatePiece(piece: MatePiece): Pattern {
  const onBoard = piece === 'ryu' || piece === 'uma'
  const own: Extra = {
    types: onBoard ? [piece, 'fu', 'gin', 'kin', 'kei'] : ['fu', 'gin', 'kin', 'kei', piece],
    rows: [1, 4],
    cols: [-3, 3],
    count: [1, 3],
  }
  const hands: CapturedPieces[] = onBoard
    ? [{}, { fu: 1 }, { gin: 1 }]
    : [{ [piece]: 1 }, { [piece]: 1, gin: 1 }, { [piece]: 1, fu: 1 }, { [piece]: 1, kin: 1 }]
  return appliedMate({
    id: `ap-mate-${piece}`,
    description: `【${PIECE_LABEL[piece]}】${PIECE_LABEL[piece]}で詰む。${PIECE_LABEL[piece]}の王手でも詰まないものと、ほかの駒の王手もある`,
    level: 'applied',
    sample: mateSample(hands, own),
    intended: (m, ctx) => pieceOf(ctx, m) === piece,
    trap: (m, _ctx, k) => isAdjacent(m, k) || chebyshev(m.move.to, k) <= 2,
    trapLabel: '詰まない王手（玉の近く）',
    minEscapes: 1,
    minNearTraps: 1,
    maxAttempts: 300_000,
    note: () => MATE_PIECE_NOTE[piece],
    hint: '玉の逃げ道を全部数えて、遠くまで利く駒や跳ぶ駒も使って、まとめてふさげないか考えるにゃ。',
    instruction: MATE_INSTRUCTION,
  })
}
export const apMateHi = apMatePiece('hi')
export const apMateKaku = apMatePiece('kaku')
export const apMateKei = apMatePiece('kei')
export const apMateKyo = apMatePiece('kyo')
export const apMateRyu = apMatePiece('ryu')
export const apMateUma = apMatePiece('uma')

/** 3手詰めの入り口: 駒の少ない隅の形で、易しい3手詰め */
function mate3IntroSample(rng: Rng): Sampled {
  const c = rng.pick([0, 1, 7, 8])
  const king = sq(rng.int(0, 1), c)
  const placements: Placement[] = [{ type: 'ou', owner: G, pos: king }]
  addAround(rng, king, { ...DEFENDERS, count: [1, 3] }, G, placements)
  addAround(
    rng,
    king,
    {
      types: ['fu', 'gin', 'kin', 'kei', 'hi', 'kaku', 'ryu', 'uma', 'to'],
      rows: [1, 4],
      cols: [-3, 3],
      count: [1, 3],
    },
    S,
    placements,
  )
  return {
    placements,
    subject: king,
    hand: {
      ...rng.pick<CapturedPieces>([
        { kin: 1 },
        { gin: 1 },
        { kin: 1, gin: 1 },
        { hi: 1 },
        { kin: 2 },
        { gin: 1, kei: 1 },
      ]),
    },
  }
}

export const mate3Intro: Pattern = mate3Pattern({
  id: 'mate3-intro',
  description:
    '【3手詰めの入り口】駒の少ない隅の形で3手詰め。1手では詰まない。1手目は捨て駒か、玉を追いこむ王手で、ちょうど1つ',
  level: 'applied',
  sample: mate3IntroSample,
  minPieces: 4,
  minChecks: 2,
  instruction: (ctx) =>
    hasHand(ctx)
      ? '3手で相手の玉を詰ませるにゃ！王手 → 相手の応手 → 詰み、の順にゃ。持ち駒も使えるにゃ。'
      : '3手で相手の玉を詰ませるにゃ！王手 → 相手の応手 → 詰み、の順にゃ。',
})

// =============================================================================
// 棋譜の「同」
// =============================================================================

/** 相手が直前に８八の角を取った局面（角交換）。▲同銀・▲同飛のどちらでも取れる */
const KIFU_DOU: { moves: string[]; prev: string }[] = [
  { moves: ['7g7f', '3c3d', '2g2f', '2b8h+'], prev: '８八角成' },
  { moves: ['7g7f', '3c3d', '2g2f', '8c8d', '2f2e', '2b8h+'], prev: '８八角成' },
  { moves: ['7g7f', '3c3d', '2g2f', '4a3b', '2f2e', '2b8h+'], prev: '８八角成' },
  { moves: ['7g7f', '3c3d', '4g4f', '2b8h+'], prev: '８八角成' },
  { moves: ['7g7f', '3c3d', '1g1f', '2b8h+'], prev: '８八角成' },
  { moves: ['7g7f', '3c3d', '2g2f', '8c8d', '2f2e', '8d8e', '6i7h', '2b8h+'], prev: '８八角成' },
]
/** 「同」で取る駒（▲同銀 = ７九の銀、▲同飛 = ２八の飛車。▲同金は６九の金が７八にいるとき） */
const DOU_PIECES: { type: PieceType; name: string }[] = [
  { type: 'gin', name: '銀' },
  { type: 'hi', name: '飛' },
  { type: 'kin', name: '金' },
]

export const apKifuDou = rulePattern<{ opening: number; piece: number }>({
  id: 'ap-kifu-dou',
  description:
    '【応用】相手が直前に８八の角を取った局面（角交換）。棋譜の「▲同銀」などのとおりに、直前の相手の駒を同じマスで取る（ほかの駒でも取れる）',
  promotion: 'allow',
  maxCorrect: 1,
  sample: (rng) => {
    const opening = rng.int(0, KIFU_DOU.length - 1)
    const state = play(KIFU_DOU[opening].moves)
    const placements: Placement[] = []
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const p = state.board[row][col]
        if (p) placements.push({ type: p.type, owner: p.owner, pos: sq(row, col) })
      }
    }
    return {
      placements,
      subject: at(8, 8),
      hand: state.capturedPieces.sente,
      goteHand: state.capturedPieces.gote,
      params: { opening, piece: rng.int(0, DOU_PIECES.length - 1) },
    }
  },
  correct: (m, ctx, p) =>
    m.move.type === 'move' &&
    !m.move.promote &&
    samePos(m.move.to, at(8, 8)) &&
    pieceOf(ctx, m) === DOU_PIECES[p.piece].type,
  check: (ctx) => {
    const takers = ctx.legal.filter((m) => samePos(m.move.to, at(8, 8)))
    return new Set(takers.map((m) => pieceOf(ctx, m))).size >= 2
      ? null
      : '８八を取れる駒が2種類ない'
  },
  signature: (_ctx, p) => `kifu-dou-${p.opening}-${p.piece}`,
  instruction: (_ctx, p) =>
    `相手が「△${KIFU_DOU[p.opening].prev}」と指したにゃ。棋譜の「▲同${DOU_PIECES[p.piece].name}」のとおりに指すにゃ！`,
  explanation: (ctx, p) => {
    const name = DOU_PIECES[p.piece].name
    const full = name === '飛' ? '飛車' : name
    // ほかに８八で取れる駒（棋譜とちがう駒）を、場所つきで言う
    const others = [
      ...new Set(
        ctx.legal
          .filter((m) => samePos(m.move.to, at(8, 8)) && m.move.type === 'move')
          .filter((m) => pieceOf(ctx, m) !== DOU_PIECES[p.piece].type)
          .map((m) =>
            m.move.type === 'move'
              ? `${squareName(m.move.from)}の${PIECE_LABEL[pieceOf(ctx, m)]}`
              : '',
          ),
      ),
    ]
    const other =
      others.length > 0 ? `${others.join('や')}でも取れるけど、` : 'ほかの駒でも取れるけど、'
    return `「同${name}」は、相手が直前に動かした駒を、同じマス（８八）で${full}で取る手にゃ。８八の馬は${other}棋譜が言っているのは${full}にゃ。同じマスで取るときは、マスの名前のかわりに「同」と書くにゃ。`
  },
})

/** 棋譜の「同」の型（段階つき） */
export const kifuDou: Pattern = {
  ...apKifuDou,
  level: 'applied',
  difficulty: 3,
  // ヒント: 直前に相手が動いたマスだけ光らせる（どの駒で取るかは言わない）
  hint: () => ({
    text: '「同」は、直前に相手が動いたマスで取る手にゃ。そのマスに利いている自分の駒を全部さがすにゃ。',
    squares: ['8h'],
  }),
}

/** テスト用: 棋譜の「同」の局面 */
export const KIFU_DOU_OPENINGS = KIFU_DOU
