/**
 * 最小コース「駒の動き」の型（歩・香・桂・銀・金・角・飛・玉）
 *
 * どの型も「成る」を習う前なので、盤上のどの手にも成りの選択が出ない局面だけを使う（rule.ts の既定）。
 * 指示文は座標を使わず、駒の名前と「右斜め後ろ」などの向きだけで伝える。
 */

import { applyMove, getPossibleMoves } from '../../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../../src/lib/shogi/rules'
import { createEmptyBoard } from '../../../src/lib/shogi/sfen'
import type { PieceType, Position } from '../../../src/lib/shogi/types'
import { type Placement, inBoard, legalMoves, samePos, squareName } from '../board'
import type { Pattern, PatternContext } from '../generator'
import { allowedTypes, isAllowedPiece } from '../pieces'
import type { Rng } from '../rng'
import {
  DIRS,
  type Dir,
  ENEMY_TYPES,
  PIECE_LABEL,
  add,
  isCapture,
  movesFrom,
  movesTo,
  ray,
  rulePattern,
  sq,
} from './rule'

const S = 'sente' as const
const G = 'gote' as const

export function cell(rng: Rng, rows: [number, number], cols: [number, number]): Position {
  return sq(rng.int(rows[0], rows[1]), rng.int(cols[0], cols[1]))
}

/** 盤にその駒1枚だけを置いたときに動ける先 */
export function reach(type: PieceType, pos: Position, owner: 'sente' | 'gote' = S): Position[] {
  const board = createEmptyBoard()
  board[pos.row][pos.col] = { type, owner }
  return getPossibleMoves(board, pos, { type, owner })
}

/** 相手の駒の種類（レッスンで置いてよい駒から。pieces.ts） */
const enemy = (rng: Rng): PieceType => {
  const strong = allowedTypes(ENEMY_TYPES)
  const pool = strong.length > 0 ? strong : allowedTypes<PieceType>(['kei', 'kyo', 'fu'])
  return pool.length > 0 ? rng.pick(pool) : 'fu'
}
const label = (t: PieceType) => PIECE_LABEL[t]

/** from から見て to がどの向きのとなりか */
function dirOf(from: Position, to: Position): Dir | undefined {
  return Object.values(DIRS).find((d) => from.row + d.dr === to.row && from.col + d.dc === to.col)
}

/** 盤上の駒の種類 */
function typeAt(ctx: PatternContext, pos: Position): PieceType {
  const piece = ctx.state.board[pos.row][pos.col]
  if (!piece) throw new Error('駒がない')
  return piece.type
}

/** from の駒が target のマスに動けるか（target に相手の駒がいるとみなして調べる） */
export function attacks(ctx: PatternContext, from: Position, target: Position): boolean {
  const piece = ctx.state.board[from.row][from.col]
  if (!piece) return false
  const board = ctx.state.board.map((row) => [...row])
  board[target.row][target.col] = { type: 'fu', owner: piece.owner === S ? G : S }
  return getPossibleMoves(board, from, piece).some((p) => samePos(p, target))
}

/** 相手の駒を取る手が、ちょうど1つだけか */
function onlyOneCapture(ctx: PatternContext): string | null {
  return ctx.legal.filter((m) => isCapture(m, ctx)).length === 1
    ? null
    : '取れる手が1つに決まらない'
}

/**
 * 走り駒の前向きの筋を、成れない段で止める味方の駒を置く（「成る」を習う前のため）
 * 4段目より下なら歩（進んでも成れない）、4段目なら金（金は成らない）
 */
function blockUp(rng: Rng, pos: Position, dir: Dir, placements: Placement[]): void {
  const squares = ray(pos, dir)
  if (!squares.some((p) => p.row <= 2)) return
  // 4段目に置く金をまだ習っていなければ、5段目より下の歩だけで止める
  const candidates = squares.filter((p) => p.row >= (isAllowedPiece('kin') ? 3 : 4))
  if (candidates.length === 0) return
  const at = rng.pick(candidates)
  placements.push({ type: at.row >= 4 ? 'fu' : 'kin', owner: S, pos: at })
}

// =============================================================================
// 歩
// =============================================================================

export const fuFree = rulePattern({
  id: 'fu-free',
  description: '歩1枚だけ。前に1マス進めれば正解',
  allCorrect: true,
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [1, 7])
    return { placements: [{ type: 'fu', owner: S, pos }], subject: pos }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  instruction: () => '歩は前に1マスだけ進める駒にゃ。歩を1つ前に進めてみるにゃ！',
  explanation: () =>
    '歩は前に1マスずつ進むにゃ。後ろや横には動けないにゃ。いちばん数が多い駒だから、しっかり覚えるにゃ！',
})

export const fuCapture = rulePattern<{ f: PieceType }>({
  id: 'fu-capture',
  material: true,
  description:
    '歩2枚。片方の正面に相手の駒、もう片方の斜め前に相手の駒。正面の駒を取れば正解（斜め前は取れない）',
  sample: (rng) => {
    const a = cell(rng, [4, 6], [1, 7])
    const b = cell(rng, [4, 6], [1, 7])
    const f = enemy(rng)
    return {
      placements: [
        { type: 'fu', owner: S, pos: a },
        { type: 'fu', owner: S, pos: b },
        { type: enemy(rng), owner: G, pos: add(a, -1, 0) },
        { type: f, owner: G, pos: add(b, -1, rng.pick([-1, 1])) },
      ],
      subject: a,
      params: { f },
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '歩で相手の駒を取るにゃ！',
  explanation: (_ctx, p) =>
    `歩はまっすぐ前にいる駒を取れるにゃ。斜め前の${label(p.f)}は取れないにゃ。`,
})

export const fuBlocked = rulePattern({
  id: 'fu-blocked',
  description: '歩2枚。片方の前に味方の金。前に進める方の歩を進めれば正解',
  sample: (rng) => {
    const a = cell(rng, [5, 6], [1, 7])
    const b = cell(rng, [4, 6], [1, 7])
    return {
      placements: [
        { type: 'fu', owner: S, pos: a },
        { type: 'kin', owner: S, pos: add(a, -1, 0) },
        { type: 'fu', owner: S, pos: b },
      ],
      subject: b,
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  instruction: () => '前に進める方の歩を、1マス進めるにゃ！',
  explanation: () =>
    '前に味方の駒がいると、歩はそこへは進めないにゃ。どの駒も、味方の駒がいるマスには行けないにゃ。',
})

/** meta: piece の駒を、相手に取られないマスへ動かす手が正解（駒を取る手はない） */
export interface SafeMoveMeta {
  kind: 'safe-move'
  piece: PieceType
}

/**
 * 歩が n 枚。1枚だけ、進んでも相手の駒に取られない。その歩を進めれば正解
 * （ほかの歩は、2マス前に相手の駒がいて、進むとすぐ取られる）
 */
export function fuSafe(n: 2 | 3): Pattern {
  return rulePattern<{ dangers: Position[] }>({
    id: n === 2 ? 'fu-safe' : `fu-safe-${n}`,
    description: `歩${n}枚。${n - 1}枚は進むと、すぐ前の相手の駒に取られる。取られない歩を進めれば正解`,
    sample: (rng) => {
      const safe = cell(rng, [4, 6], [0, 8])
      const others = Array.from({ length: n - 1 }, () => cell(rng, [5, 6], [0, 8]))
      const dangers = others.map((p) => add(p, -2, 0))
      return {
        placements: [
          { type: 'fu', owner: S, pos: safe },
          ...others.map((pos) => ({ type: 'fu' as const, owner: S, pos })),
          ...dangers.map((pos) => ({ type: enemy(rng), owner: G, pos })),
        ],
        subject: safe,
        params: { dangers },
      }
    },
    correct: (m, ctx) => movesFrom(m, ctx.subject),
    check: (ctx, _p, correct) => {
      if (ctx.legal.some((m) => isCapture(m, ctx))) return '取れる駒がある（別の問題になる）'
      const taken = (m: (typeof correct)[number]) => {
        const next = { ...applyMove(ctx.state, m.move), turn: G }
        return legalMoves(next, G).some((r) => samePos(r.move.to, m.move.to))
      }
      if (correct.some(taken)) return '正解の歩も取られる'
      if (!ctx.legal.filter((m) => !correct.includes(m)).every(taken)) {
        return 'ほかの歩にも取られない手がある'
      }
      return null
    },
    meta: (): SafeMoveMeta => ({ kind: 'safe-move', piece: 'fu' }),
    instruction: () =>
      n === 2
        ? '相手の駒に取られない方の歩を、1マス進めるにゃ！'
        : '歩が3枚あるにゃ。相手の駒に取られない歩を、1マス進めるにゃ！',
    explanation: () =>
      'ほかの歩を進めると、すぐ前の相手の駒に取られてしまうにゃ。進む先を相手の駒がねらっていないか、確かめてから進むにゃ。',
  })
}

// =============================================================================
// 香
// =============================================================================

export const kyoFree = rulePattern({
  id: 'kyo-free',
  description: '香と、同じ筋の前の方に味方の金。香の動ける所ならどこでも正解（金を動かすと不正解）',
  sample: (rng) => {
    const pos = cell(rng, [7, 8], [1, 7])
    return {
      placements: [
        { type: 'kyo', owner: S, pos },
        // 前をふさぐ味方（金をまだ習っていなければ、5段目の歩）
        isAllowedPiece('kin')
          ? { type: 'kin', owner: S, pos: sq(rng.int(3, 4), pos.col) }
          : { type: 'fu', owner: S, pos: sq(4, pos.col) },
      ],
      subject: pos,
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  minCorrect: 2,
  instruction: () => '香を動かしてみるにゃ！香はまっすぐ前なら、何マスでも進めるにゃ。',
  explanation: () =>
    `香はまっすぐ前に、何マスでも進めるにゃ。でも味方の${isAllowedPiece('kin') ? '金' : '歩'}をとびこえることはできないにゃ。後ろや横には動けないにゃ。`,
})

export const kyoCapture = rulePattern<{ e: PieceType; f: PieceType }>({
  id: 'kyo-capture',
  material: true,
  description: '香のまっすぐ前の遠くに相手の駒、香の横にも相手の駒。前の駒を取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [7, 8], [1, 7])
    const e = enemy(rng)
    const f = enemy(rng)
    return {
      placements: [
        { type: 'kyo', owner: S, pos },
        { type: e, owner: G, pos: sq(rng.int(3, 4), pos.col) },
        { type: f, owner: G, pos: add(pos, 0, rng.pick([-1, 1])) },
      ],
      subject: pos,
      params: { e, f },
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '香で相手の駒を取るにゃ！',
  explanation: (_ctx, p) =>
    `香はまっすぐ前なら、遠くの${label(p.e)}も取れるにゃ。横の${label(p.f)}は取れないにゃ。`,
})

export const kyoWhich = rulePattern<{ blocked: Position }>({
  id: 'kyo-which',
  material: true,
  description:
    '香2枚。片方は前に味方の歩がいて相手の駒に届かない。届く方の香で相手の駒を取れば正解',
  sample: (rng) => {
    const a = cell(rng, [7, 8], [1, 7])
    const b = cell(rng, [7, 8], [1, 7])
    const pawnRow = rng.int(5, 6)
    return {
      placements: [
        { type: 'kyo', owner: S, pos: a },
        { type: 'fu', owner: S, pos: sq(pawnRow, a.col) },
        { type: enemy(rng), owner: G, pos: sq(rng.int(3, pawnRow - 1), a.col) },
        { type: 'kyo', owner: S, pos: b },
        { type: enemy(rng), owner: G, pos: sq(rng.int(3, 5), b.col) },
      ],
      subject: b,
      params: { blocked: a },
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: (ctx, p) =>
    ctx.legal.some((m) => movesFrom(m, p.blocked) && isCapture(m, ctx))
      ? 'ふさいだ方の香でも取れる'
      : null,
  instruction: () => '香で相手の駒を取るにゃ！取れるのはどっちの香かな？',
  explanation: () =>
    '香は味方の駒をとびこえられないにゃ。前に味方の歩がいる香は、その先の駒には届かないにゃ。',
})

// =============================================================================
// 桂
// =============================================================================

export const keiFree = rulePattern({
  id: 'kei-free',
  description: '桂1枚だけ。とべる2か所のどちらでも正解',
  allCorrect: true,
  sample: (rng) => {
    const pos = cell(rng, [5, 8], [1, 7])
    return { placements: [{ type: 'kei', owner: S, pos }], subject: pos }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  instruction: () => '桂を動かしてみるにゃ！桂は2つ前の、右か左のマスにとぶにゃ。',
  explanation: () =>
    '桂は2マス前の、右か左に1つずれた所にとぶにゃ。行ける所はこの2か所だけの、ふしぎな駒にゃ。',
})

export const keiJump = rulePattern({
  id: 'kei-jump',
  description: '桂のすぐ前の3マスに味方の歩。桂を動かせば正解（歩を動かすと不正解）',
  sample: (rng) => {
    const pos = cell(rng, [6, 7], [1, 7])
    return {
      placements: [
        { type: 'kei', owner: S, pos },
        { type: 'fu', owner: S, pos: add(pos, -1, -1) },
        { type: 'fu', owner: S, pos: add(pos, -1, 0) },
        { type: 'fu', owner: S, pos: add(pos, -1, 1) },
      ],
      subject: pos,
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  instruction: () => '前が味方の歩でふさがっているにゃ。それでも桂は動けるかな？桂を動かすにゃ！',
  explanation: () =>
    '桂は駒をとびこえられる、ただ1つの駒にゃ。前がふさがっていても、とんで進めるにゃ。',
})

export const keiCapture = rulePattern<{ e: PieceType; f: PieceType }>({
  id: 'kei-capture',
  material: true,
  description: '桂のとべる先の片方に相手の駒、桂のすぐ前にも相手の駒。とべる先の駒を取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [5, 8], [1, 7])
    const e = enemy(rng)
    const f = enemy(rng)
    return {
      placements: [
        { type: 'kei', owner: S, pos },
        { type: e, owner: G, pos: add(pos, -2, rng.pick([-1, 1])) },
        { type: f, owner: G, pos: add(pos, -1, 0) },
      ],
      subject: pos,
      params: { e, f },
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '桂で相手の駒を取るにゃ！',
  explanation: (_ctx, p) =>
    `桂がとべる所にいる${label(p.e)}は取れるにゃ。すぐ前の${label(p.f)}には、桂は行けないにゃ。`,
})

// =============================================================================
// 銀
// =============================================================================

export const ginFree = rulePattern({
  id: 'gin-free',
  description: '銀1枚だけ。動ける5か所のどこでも正解',
  allCorrect: true,
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [1, 7])
    return { placements: [{ type: 'gin', owner: S, pos }], subject: pos }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  instruction: () => '銀を動かしてみるにゃ！銀は前と、斜めの4方向に1マス動けるにゃ。',
  explanation: () =>
    '銀は前・斜め前・斜め後ろの5方向に1マス動けるにゃ。横と真後ろには行けないにゃ。',
})

export const ginBack = rulePattern<{ target: Position; dir: Dir }>({
  id: 'gin-back',
  description: '銀1枚だけ。右か左の斜め後ろに下げれば正解（ほかの4か所は不正解）',
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [1, 7])
    const dir = rng.pick([DIRS.backLeft, DIRS.backRight])
    return {
      placements: [{ type: 'gin', owner: S, pos }],
      subject: pos,
      params: { target: add(pos, dir.dr, dir.dc), dir },
    }
  },
  correct: (m, ctx, p) => movesFrom(m, ctx.subject) && movesTo(m, p.target),
  maxCorrect: 1,
  instruction: (_ctx, p) => `銀を${p.dir.label}に1マス下げるにゃ！`,
  explanation: () => '銀は真後ろには下がれないけど、斜め後ろになら下がれるにゃ。',
})

export const ginCapture = rulePattern<{ e: PieceType; f: PieceType; dir: Dir }>({
  id: 'gin-capture',
  material: true,
  description:
    '銀の横に相手の駒、銀の動ける所にも相手の駒。動ける所の駒を取れば正解（横は取れない）',
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [1, 7])
    const target = rng.pick(reach('gin', pos))
    const e = enemy(rng)
    const f = enemy(rng)
    return {
      placements: [
        { type: 'gin', owner: S, pos },
        { type: e, owner: G, pos: target },
        { type: f, owner: G, pos: add(pos, 0, rng.pick([-1, 1])) },
      ],
      subject: pos,
      params: { e, f, dir: dirOf(pos, target) as Dir },
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '銀で相手の駒を取るにゃ！',
  explanation: (ctx, p, correct) => {
    if (p.e !== p.f) {
      return `銀は横には動けないから、横の${label(p.f)}は取れないにゃ。${p.dir.label}の${label(p.e)}なら取れるにゃ。`
    }
    // 同じ種類の駒が2つ並ぶときは、マスの名前で言い分ける
    const [t, o] = twoTargets(ctx, correct[0].move.to)
    return `銀は横には動けないから、横の${squareName(o)}の${label(p.f)}は取れないにゃ。${p.dir.label}の${squareName(t)}の${label(p.e)}なら取れるにゃ。`
  },
})

// =============================================================================
// 金
// =============================================================================

export const kinFree = rulePattern({
  id: 'kin-free-basic',
  description: '金1枚だけ。動ける6か所のどこでも正解',
  allCorrect: true,
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [1, 7])
    return { placements: [{ type: 'kin', owner: S, pos }], subject: pos }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  instruction: () => '金を動かしてみるにゃ！金は斜め後ろ以外の6方向に1マス動けるにゃ。',
  explanation: () =>
    '金は前・斜め前・横・真後ろの6方向に1マス動けるにゃ。斜め後ろには行けないから気をつけるにゃ！',
})

export const kinTarget = rulePattern<{ target: Position; dir: Dir }>({
  id: 'kin-target',
  description: '金1枚だけ。真後ろか、右か左へ動かせば正解（ほかの5か所は不正解）',
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [1, 7])
    const dir = rng.pick([DIRS.back, DIRS.left, DIRS.right])
    return {
      placements: [{ type: 'kin', owner: S, pos }],
      subject: pos,
      params: { target: add(pos, dir.dr, dir.dc), dir },
    }
  },
  correct: (m, ctx, p) => movesFrom(m, ctx.subject) && movesTo(m, p.target),
  maxCorrect: 1,
  instruction: (_ctx, p) =>
    p.dir === DIRS.back ? '金を真後ろに1マス下げるにゃ！' : `金を${p.dir.label}に1マス動かすにゃ！`,
  explanation: (_ctx, p) =>
    p.dir === DIRS.back
      ? '金は真後ろに1マス下がれるにゃ。でも斜め後ろには下がれないにゃ。'
      : '金は横にも1マス動けるにゃ。銀は横に行けなかったけど、金なら行けるにゃ。',
})

/** 取れる駒のマスと、もう1つの相手の駒のマス（同じ種類の駒をマスの名前で言い分けるため） */
function twoTargets(ctx: PatternContext, target: Position): [Position, Position] {
  const other = ctx.placements.find((x) => x.owner === 'gote' && !samePos(x.pos, target))
  return [target, other?.pos ?? target]
}

export const kinCapture = rulePattern<{ e: PieceType; f: PieceType }>({
  id: 'kin-capture',
  material: true,
  description: '金の斜め後ろに相手の駒、金の動ける所にも相手の駒。動ける所の駒を取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [1, 7])
    const target = rng.pick(reach('kin', pos))
    const e = enemy(rng)
    const f = enemy(rng)
    return {
      placements: [
        { type: 'kin', owner: S, pos },
        { type: e, owner: G, pos: target },
        { type: f, owner: G, pos: add(pos, 1, rng.pick([-1, 1])) },
      ],
      subject: pos,
      params: { e, f },
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '金で相手の駒を取るにゃ！',
  explanation: (ctx, p, correct) => {
    if (p.e !== p.f) {
      return `金は斜め後ろには行けないから、${label(p.f)}は取れないにゃ。${label(p.e)}なら取れるにゃ。`
    }
    const [t, o] = twoTargets(ctx, correct[0].move.to)
    return `金は斜め後ろには行けないから、${squareName(o)}の${label(p.f)}は取れないにゃ。${squareName(t)}の${label(p.e)}なら取れるにゃ。`
  },
})

export const kinVsGin = rulePattern<{ gin: Position }>({
  id: 'kin-vs-gin',
  material: true,
  description:
    '金と銀が1枚ずつ。銀のとなりで、銀は行けず金だけが行けるマスに相手の駒。金で取れば正解',
  sample: (rng) => {
    const kin = cell(rng, [4, 6], [1, 7])
    const gin = add(kin, rng.int(-1, 1), rng.pick([-2, -1, 1, 2]))
    const ginReach = inBoard(gin) ? reach('gin', gin) : []
    const candidates = reach('kin', kin).filter(
      (p) =>
        Math.abs(p.row - gin.row) <= 1 &&
        Math.abs(p.col - gin.col) <= 1 &&
        !samePos(p, gin) &&
        !ginReach.some((q) => samePos(p, q)),
    )
    const target = candidates.length > 0 ? rng.pick(candidates) : add(kin, -1, 0)
    return {
      placements: [
        { type: 'kin', owner: S, pos: kin },
        { type: 'gin', owner: S, pos: gin },
        { type: enemy(rng), owner: G, pos: target },
      ],
      subject: kin,
      params: { gin },
    }
  },
  correct: (m, ctx) => isCapture(m, ctx),
  check: (ctx, p, correct) => {
    if (correct.length !== 1 || !movesFrom(correct[0], ctx.subject)) return '金だけが取れる形でない'
    const t = correct[0].move.to
    if (Math.abs(t.row - p.gin.row) > 1 || Math.abs(t.col - p.gin.col) > 1) {
      return '相手の駒が銀のとなりにいない'
    }
    return null
  },
  instruction: () => '金と銀のどちらかで、相手の駒を取れるにゃ。取るにゃ！',
  explanation: () =>
    '銀は横と真後ろには行けないにゃ。銀のとなりにいても、そこは金でしか取れないにゃ。',
})

// =============================================================================
// 角
// =============================================================================

const UP_DIAGONALS = [DIRS.frontLeft, DIRS.frontRight]
const DOWN_DIAGONALS = [DIRS.backLeft, DIRS.backRight]

export const kakuFree = rulePattern({
  id: 'kaku-free',
  description:
    '角と、前の斜めをふさぐ味方の駒。角の動ける所ならどこでも正解（成れる所まで行けないようにふさぐ）',
  minCorrect: 4,
  sample: (rng) => {
    const pos = cell(rng, [6, 8], [1, 7])
    const placements: Placement[] = [{ type: 'kaku', owner: S, pos }]
    for (const d of UP_DIAGONALS) blockUp(rng, pos, d, placements)
    return { placements, subject: pos }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  instruction: () => '角を動かしてみるにゃ！角は斜めなら、何マスでも進めるにゃ。',
  explanation: () =>
    '角は斜めの4方向に、何マスでも進めるにゃ。でも駒をとびこえることはできないにゃ。',
})

/** 角の筋の上で、角から k マス目の位置 */
function along(pos: Position, dir: Dir, k: number): Position {
  return add(pos, dir.dr * k, dir.dc * k)
}

export const kakuCapture = rulePattern<{ e: PieceType; f: PieceType }>({
  id: 'kaku-capture',
  material: true,
  description: '角の斜め前の遠くに相手の駒、角のまっすぐ前にも相手の駒。斜めの駒を取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [5, 8], [1, 7])
    const [dir, other] = rng.next() < 0.5 ? UP_DIAGONALS : [...UP_DIAGONALS].reverse()
    const e = enemy(rng)
    const f = enemy(rng)
    const placements: Placement[] = [
      { type: 'kaku', owner: S, pos },
      { type: e, owner: G, pos: along(pos, dir, rng.int(2, pos.row - 3)) },
      { type: f, owner: G, pos: add(pos, -1, 0) },
    ]
    blockUp(rng, pos, other, placements)
    return { placements, subject: pos, params: { e, f } }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '角で相手の駒を取るにゃ！',
  explanation: (_ctx, p) =>
    `角は斜めにまっすぐつながっていれば、遠くの${label(p.e)}も取れるにゃ。まっすぐ前の${label(p.f)}は取れないにゃ。`,
})

export const kakuBlocked = rulePattern({
  id: 'kaku-blocked',
  material: true,
  description:
    '角の斜め前の2つの筋に相手の駒。片方は間に味方の歩がいて届かない。届く方を取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [6, 8], [1, 7])
    const [dir, other] = rng.next() < 0.5 ? UP_DIAGONALS : [...UP_DIAGONALS].reverse()
    const pawnK = rng.int(1, pos.row - 4)
    return {
      placements: [
        { type: 'kaku', owner: S, pos },
        { type: 'fu', owner: S, pos: along(pos, dir, pawnK) },
        { type: enemy(rng), owner: G, pos: along(pos, dir, rng.int(pawnK + 1, pos.row - 3)) },
        { type: enemy(rng), owner: G, pos: along(pos, other, rng.int(2, pos.row - 3)) },
      ],
      subject: pos,
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '角で相手の駒を取るにゃ！取れるのはどっちかな？',
  explanation: () => '間に味方の歩がいると、角はその先へは行けないにゃ。',
})

export const kakuBack = rulePattern<{ e: PieceType }>({
  id: 'kaku-back',
  material: true,
  description: '角の斜め後ろの遠くに相手の駒。後ろへ下がって取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [4, 5], [1, 7])
    const dir = rng.pick(DOWN_DIAGONALS)
    const e = enemy(rng)
    const placements: Placement[] = [
      { type: 'kaku', owner: S, pos },
      { type: e, owner: G, pos: along(pos, dir, rng.int(2, 8 - pos.row)) },
    ]
    for (const d of UP_DIAGONALS) blockUp(rng, pos, d, placements)
    return { placements, subject: pos, params: { e } }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '角で相手の駒を取るにゃ！',
  explanation: (_ctx, p) =>
    `角は後ろの斜めにも、何マスでも動けるにゃ。だから後ろの${label(p.e)}も取れるにゃ。`,
})

// =============================================================================
// 飛車
// =============================================================================

export const hiFree = rulePattern({
  id: 'hi-free',
  description: '飛車と、前をふさぐ味方の歩。飛車の動ける所ならどこでも正解',
  minCorrect: 6,
  sample: (rng) => {
    const pos = cell(rng, [5, 7], [1, 7])
    const placements: Placement[] = [{ type: 'hi', owner: S, pos }]
    blockUp(rng, pos, DIRS.front, placements)
    return { placements, subject: pos }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  instruction: () => '飛車を動かしてみるにゃ！飛車はたてと横なら、何マスでも進めるにゃ。',
  explanation: () =>
    '飛車は前・後ろ・右・左に、何マスでも進めるにゃ。いちばん強い駒の1つにゃ。でも斜めには動けないにゃ。',
})

export const hiSide = rulePattern<{ e: PieceType; f: PieceType }>({
  id: 'hi-side',
  material: true,
  description: '飛車の横の遠くに相手の駒、飛車の斜め前にも相手の駒。横の駒を取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [5, 7], [1, 7])
    const dir = rng.pick([DIRS.left, DIRS.right])
    const squares = ray(pos, dir)
    const e = enemy(rng)
    const f = enemy(rng)
    const placements: Placement[] = [
      { type: 'hi', owner: S, pos },
      { type: e, owner: G, pos: squares[rng.int(1, Math.max(1, squares.length - 1))] ?? pos },
      { type: f, owner: G, pos: add(pos, -1, rng.pick([-1, 1])) },
    ]
    blockUp(rng, pos, DIRS.front, placements)
    return { placements, subject: pos, params: { e, f } }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '飛車で相手の駒を取るにゃ！',
  explanation: (_ctx, p) =>
    `飛車は横にも、何マスでも動けるにゃ。だから遠くの${label(p.e)}も取れるにゃ。斜めの${label(p.f)}は取れないにゃ。`,
})

export const hiBlocked = rulePattern({
  id: 'hi-blocked',
  material: true,
  description:
    '飛車の横に、間に味方の歩をはさんで相手の駒。飛車の前の遠くにも相手の駒。届く方を取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [6, 7], [1, 7])
    const dir = rng.pick([DIRS.left, DIRS.right])
    const side = ray(pos, dir)
    const pawnK = rng.int(0, Math.max(0, side.length - 2))
    return {
      placements: [
        { type: 'hi', owner: S, pos },
        { type: 'fu', owner: S, pos: side[pawnK] ?? pos },
        {
          type: enemy(rng),
          owner: G,
          pos: side[rng.int(pawnK + 1, Math.max(pawnK + 1, side.length - 1))] ?? pos,
        },
        { type: enemy(rng), owner: G, pos: sq(rng.int(3, pos.row - 2), pos.col) },
      ],
      subject: pos,
    }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '飛車で相手の駒を取るにゃ！取れるのはどっちかな？',
  explanation: () => '間に味方の歩がいると、飛車はその先へは進めないにゃ。',
})

export const hiBack = rulePattern<{ e: PieceType }>({
  id: 'hi-back',
  material: true,
  description: '飛車の真後ろの遠くに相手の駒。後ろへ下がって取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [4, 5], [1, 7])
    const e = enemy(rng)
    const placements: Placement[] = [
      { type: 'hi', owner: S, pos },
      { type: e, owner: G, pos: sq(rng.int(pos.row + 2, 8), pos.col) },
    ]
    blockUp(rng, pos, DIRS.front, placements)
    return { placements, subject: pos, params: { e } }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject) && isCapture(m, ctx),
  check: onlyOneCapture,
  instruction: () => '飛車で相手の駒を取るにゃ！',
  explanation: (_ctx, p) =>
    `飛車は後ろにも、何マスでも下がれるにゃ。だから後ろの${label(p.e)}も取れるにゃ。`,
})

// =============================================================================
// 玉
// =============================================================================

export const ouFree = rulePattern({
  id: 'ou-free',
  description: '玉1枚だけ。まわりの8マスのどこでも正解',
  allCorrect: true,
  sample: (rng) => {
    const pos = cell(rng, [3, 6], [1, 7])
    return { placements: [{ type: 'ou', owner: S, pos }], subject: pos }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  instruction: () => '玉を動かしてみるにゃ！玉はまわりの8マスなら、どこへでも1マス動けるにゃ。',
  explanation: () =>
    '玉はどの方向にも1マス動けるにゃ。玉を取られたら負けだから、いちばん大事な駒にゃ。',
})

/** 玉のまわりのうち、盤の中で味方の駒がいないマス（アプリでは全部押せる） */
function kingNeighbors(ctx: PatternContext): Position[] {
  return reach('ou', ctx.subject).filter((p) => ctx.state.board[p.row][p.col]?.owner !== S)
}

export const ouSafe = rulePattern({
  id: 'ou-safe',
  description:
    '玉と、少しはなれた相手の駒。相手の駒が動ける（ねらっている）マスには行けない。行けるマスならどこでも正解',
  allCorrect: true,
  minCorrect: 2,
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [2, 6])
    const placements: Placement[] = [{ type: 'ou', owner: S, pos }]
    const n = rng.int(1, 2)
    for (let i = 0; i < n; i++) {
      placements.push({
        type: enemy(rng),
        owner: G,
        pos: add(pos, rng.pick([-2, 2, -3]), rng.int(-2, 2)),
      })
    }
    return { placements, subject: pos }
  },
  correct: (m, ctx) => movesFrom(m, ctx.subject),
  check: (ctx, _p, correct) => {
    if (isCheck(ctx.state.board, S)) return '最初から王手されている'
    if (kingNeighbors(ctx).length - correct.length < 2) return '行けないマスが2つより少ない'
    return null
  },
  instruction: () => '相手の駒に取られないマスに、玉を動かすにゃ！',
  explanation: () =>
    '玉は、相手の駒が動ける（ねらっている）マスには行けないにゃ。そこへ行くと取られてしまうにゃ。',
})

export const ouCapture = rulePattern<{ safe: Position; guarded: Position; guard: Position }>({
  id: 'ou-capture',
  material: true,
  description:
    '玉のとなりに相手の駒が2つ。片方は別の相手の駒に守られている。守られていない方を取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [4, 6], [2, 6])
    const around = reach('ou', pos)
    const hitsKing = (t: PieceType, at: Position) => reach(t, at, G).some((q) => samePos(q, pos))
    // 玉に王手しない種類を選ぶ（金・銀のうち、そのマスから玉に届かない方）
    const sideType = (at: Position): PieceType => {
      const ok = (['kin', 'gin'] as const).filter((t) => !hitsKing(t, at))
      return ok.length > 0 ? rng.pick(ok) : 'kin'
    }
    const safe = rng.pick(around)
    const guarded = rng.pick(around.filter((p) => !samePos(p, safe)))
    const guardType = enemy(rng)
    const guards: Position[] = []
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const g = sq(row, col)
        const far = Math.max(Math.abs(row - pos.row), Math.abs(col - pos.col)) >= 2
        if (
          far &&
          !hitsKing(guardType, g) &&
          reach(guardType, g, G).some((q) => samePos(q, guarded))
        ) {
          guards.push(g)
        }
      }
    }
    const guard = guards.length > 0 ? rng.pick(guards) : pos
    return {
      placements: [
        { type: 'ou', owner: S, pos },
        { type: sideType(safe), owner: G, pos: safe },
        { type: sideType(guarded), owner: G, pos: guarded },
        { type: guardType, owner: G, pos: guard },
      ],
      subject: pos,
      params: { safe, guarded, guard },
    }
  },
  correct: (m, ctx, p) => movesFrom(m, ctx.subject) && movesTo(m, p.safe),
  check: (ctx, p) => {
    if (isCheck(ctx.state.board, S)) return '最初から王手されている'
    if (ctx.legal.some((m) => movesTo(m, p.guarded))) return '守られている方も取れてしまう'
    if (
      Math.max(Math.abs(p.guard.row - ctx.subject.row), Math.abs(p.guard.col - ctx.subject.col)) <=
      1
    ) {
      return '守っている駒も玉のとなりにいる'
    }
    if (!attacks(ctx, p.guard, p.guarded)) return '守っている駒が、守られている駒に届かない'
    return null
  },
  instruction: () => '玉で相手の駒を取るにゃ！でも、取り返される駒は取れないにゃ。',
  explanation: (ctx, p) =>
    `玉も相手の駒を取れるにゃ。でも${label(typeAt(ctx, p.guarded))}を取ると、相手の${label(typeAt(ctx, p.guard))}に玉を取られてしまうにゃ。だから守られていない方を取るにゃ。`,
})
