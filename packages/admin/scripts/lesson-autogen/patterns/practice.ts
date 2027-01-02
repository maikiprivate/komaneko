/**
 * 最小コースの「中盤〜終盤」の型（どの駒のレッスンでも使える、駒の種類を引数にとる型）
 *
 * 1手の型（rule.ts）:
 *   - bestCapture … 取れる駒が2つ。強い方を取る
 *   - freeCapture … 取れる駒が2つ。強い方は守られている（取り返される）。タダの方を取る
 *   - whichPiece  … 同じ駒が2枚。相手の駒に届く方で取る
 * 2手の型（seq.ts）:
 *   - chase    … 逃げ場のない駒をねらう。相手がどう応じても（逃げても、取りに来ても）次に取れる
 *   - fork     … 両取り。動かして2つの駒をねらい、相手が1つ逃げたら残りを取る
 *   - dropFork … 持ち駒を打って両取り
 *   - outeFork … 王手をかけながら別の駒もねらい、玉が逃げたらその駒を取る
 *   - naruFork … 歩を成って、と金の動きで両取り
 * 2手の型の相手の応手はアプリが自動で指す（相手が「パス」する問題は作らない）
 *
 * 型の意図（どの手が正解か）は meta に書き、テストが生成とは別にアプリ側のルールで確かめる。
 */

import { applyMove, getPossibleMoves } from '../../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../../src/lib/shogi/rules'
import type { PieceType, Position } from '../../../src/lib/shogi/types'
import { kifuLine } from '../../content-audit/yaneuraou/choice'
import { type Placement, buildState, inBoard, legalMoves, samePos, squareName } from '../board'
import type { LegalMove, Pattern, PatternContext } from '../generator'
import { allowedTypes, isAllowedPiece } from '../pieces'
import type { Rng } from '../rng'
import { PIECE_VALUES } from '../tactics'
import { escapeText } from './escapeText'
import { cell, reach } from './pieceMoves'
import {
  DIRS,
  type Dir,
  PIECE_LABEL,
  add,
  isCapture,
  isDrop,
  movesFrom,
  ray,
  rulePattern,
  sq,
} from './rule'
import { type ReplyInfo, type Solved, moverType, seqPattern } from './seq'
import { play } from './yose'

const S = 'sente' as const
const G = 'gote' as const
const label = (t: PieceType) => PIECE_LABEL[t]

/** 駒のレッスンの主役 */
export type Own = 'fu' | 'kyo' | 'kei' | 'gin' | 'kin' | 'kaku' | 'hi' | 'ou'

/** 主役の駒を置く段（成りの選択が出にくい所） */
const ROWS: Record<Own, [number, number]> = {
  fu: [4, 6],
  kyo: [6, 8],
  kei: [7, 8],
  gin: [5, 7],
  kin: [4, 7],
  kaku: [5, 8],
  hi: [5, 8],
  ou: [3, 6],
}

/** 取られる相手の駒の候補（値段がちがうもの） */
const TARGETS: PieceType[] = ['fu', 'kyo', 'kei', 'gin', 'kin', 'kaku', 'hi']
/** 両取りでねらう相手の駒（逃げられる駒） */
const FORK_TARGETS: PieceType[] = ['kin', 'gin', 'kaku', 'hi']

/** 駒の強さの順（やさしい説明用） */
const STRENGTH = '飛車・角・金・銀・桂・香・歩'

/**
 * 相手の駒の種類を、レッスンで置いてよい駒から選ぶ（pieces.ts）。
 * 候補に置いてよい駒がなければ、まだ置ける弱い駒（桂・香・歩）から選ぶ
 */
function pickType(rng: Rng, candidates: PieceType[]): PieceType {
  const pool = allowedTypes(candidates)
  if (pool.length > 0) return rng.pick(pool)
  return pickOr(rng, allowedTypes<PieceType>(['kei', 'kyo', 'fu']), 'fu')
}

/** 候補から1つ選ぶ（空なら fallback。盤の外などで捨てさせる） */
function pickOr<T>(rng: Rng, items: T[], fallback: T): T {
  return items.length > 0 ? rng.pick(items) : fallback
}

const occupied = (placements: Placement[], pos: Position) =>
  placements.some((p) => samePos(p.pos, pos))

/** 置いた駒の上で、pos の駒が動ける先（走り駒は駒にぶつかって止まる） */
function reachOn(placements: Placement[], pos: Position): Position[] {
  const board = buildState(placements.filter((p) => inBoard(p.pos))).board
  const piece = board[pos.row]?.[pos.col]
  if (!piece) return []
  return getPossibleMoves(board, pos, piece)
}

/** 盤のどこかの空いたマスを、条件つきで1つ選ぶ（なければ盤の外を返して捨てさせる） */
function pickSquare(rng: Rng, ok: (p: Position) => boolean): Position {
  const all: Position[] = []
  for (let row = 0; row < 9; row++) for (let col = 0; col < 9; col++) all.push(sq(row, col))
  const candidates = all.filter(ok)
  return candidates.length > 0 ? rng.pick(candidates) : sq(-1, -1)
}

/**
 * 自分の走り駒（香・角・飛車）の前向きの筋が、相手の陣地（3段目より上）まで空いていたら、
 * 4段目より下の空いたマスに味方の駒を置いて止める（「成る」を習う前のため）
 */
function plugSliders(rng: Rng, placements: Placement[]): void {
  const ups: Partial<Record<PieceType, Dir[]>> = {
    kyo: [DIRS.front],
    hi: [DIRS.front],
    kaku: [DIRS.frontLeft, DIRS.frontRight],
  }
  for (const p of [...placements]) {
    if (p.owner !== S) continue
    for (const dir of ups[p.type] ?? []) {
      const open: Position[] = []
      let reachesZone = false
      for (const at of ray(p.pos, dir)) {
        if (occupied(placements, at)) break
        if (at.row <= 2) {
          reachesZone = true
          break
        }
        open.push(at)
      }
      // 4段目に置く金をまだ習っていなければ、5段目より下の歩だけで止める
      const spots = isAllowedPiece('kin') ? open : open.filter((q) => q.row >= 4)
      if (!reachesZone || spots.length === 0) continue
      const at = rng.pick(spots)
      placements.push({ type: at.row >= 4 ? 'fu' : 'kin', owner: S, pos: at })
    }
  }
}

/** 手を指した後、相手がそのマスの駒を取り返せるか */
export function canRecapture(ctx: PatternContext, m: LegalMove): boolean {
  const next = { ...applyMove(ctx.state, m.move), turn: G }
  return legalMoves(next, G).some((r) => samePos(r.move.to, m.move.to))
}

/** 取り返す相手の駒（いなければ undefined） */
function recapturer(ctx: PatternContext, m: LegalMove): PieceType | undefined {
  const next = { ...applyMove(ctx.state, m.move), turn: G }
  const r = legalMoves(next, G).find((x) => samePos(x.move.to, m.move.to))
  if (!r || r.move.type !== 'move') return undefined
  return next.board[r.move.from.row][r.move.from.col]?.type
}

function typeAt(ctx: PatternContext, pos: Position): PieceType {
  const piece = ctx.state.board[pos.row][pos.col]
  if (!piece) throw new Error('駒がない')
  return piece.type
}

const captures = (ctx: PatternContext) => ctx.legal.filter((m) => isCapture(m, ctx))
const capValue = (ctx: PatternContext, m: LegalMove) => PIECE_VALUES[typeAt(ctx, m.move.to)]

/** 取った駒 m を取り返されるときの差し引き（もらう駒の点 − 渡す駒の点） */
function tradeNet(ctx: PatternContext, m: LegalMove): number {
  const mover =
    m.move.type === 'move' ? ctx.state.board[m.move.from.row][m.move.from.col]?.type : undefined
  return capValue(ctx, m) - (mover ? PIECE_VALUES[mover] : 0)
}

/**
 * 取り返される取り方の差し引きを、点数で言う（「取り返されてしまう」だけで終わらせない。取り返されても得な取り方もある）
 * 例: 「銀（5点）を取ると、相手の歩に桂（4点）を取り返されて、差し引き1点の得にゃ。」
 */
export function tradeText(ctx: PatternContext, m: LegalMove, name?: string): string {
  const got = typeAt(ctx, m.move.to)
  const mover =
    m.move.type === 'move' ? ctx.state.board[m.move.from.row][m.move.from.col]?.type : undefined
  const guard = recapturer(ctx, m)
  if (!mover) return ''
  const net = tradeNet(ctx, m)
  const res = net > 0 ? `${net}点の得` : net < 0 ? `${-net}点の損` : '損も得もなし'
  return `${name ?? label(got)}（${PIECE_VALUES[got]}点）を取ると、相手の${label(guard ?? 'fu')}に${label(mover)}（${PIECE_VALUES[mover]}点）を取り返されて、差し引き${res}にゃ。`
}

/** 主役の駒が動ける所のうち、相手の陣地に入らないマス（走り駒は3段目まで） */
function reachSafe(t: Own, pos: Position): Position[] {
  return reach(t, pos).filter((p) => p.row >= 3)
}

/** 値段のちがう相手の駒を2つ選ぶ（[安い, 高い]） */
function twoTypes(rng: Rng, candidates: PieceType[] = TARGETS): [PieceType, PieceType] {
  const from = allowedTypes(candidates)
  const a = pickOr(rng, from, 'fu')
  // 値段のちがう駒がなければ同じ駒を返す（型の check で捨てる）
  const b = pickOr(
    rng,
    from.filter((t) => PIECE_VALUES[t] !== PIECE_VALUES[a]),
    a,
  )
  return PIECE_VALUES[a] < PIECE_VALUES[b] ? [a, b] : [b, a]
}

/** 主役の駒に2つの的を用意する（歩・香は2枚の駒それぞれに1つずつ） */
function twoTargets(
  rng: Rng,
  t: Own,
): { placements: Placement[]; subject: Position; a: Position; b: Position } {
  const pos = cell(rng, ROWS[t], [0, 8])
  const placements: Placement[] = [{ type: t, owner: S, pos }]
  if (t === 'fu' || t === 'kyo') {
    const other = cell(rng, ROWS[t], [0, 8])
    placements.push({ type: t, owner: S, pos: other })
    const front = (p: Position) =>
      t === 'fu' ? add(p, -1, 0) : sq(rng.int(3, Math.max(3, p.row - 1)), p.col)
    return { placements, subject: pos, a: front(pos), b: front(other) }
  }
  const around = reachSafe(t, pos)
  const a = pickOr(rng, around, pos)
  const b = pickOr(
    rng,
    around.filter((p) => !samePos(p, a)),
    pos,
  )
  return { placements, subject: pos, a, b }
}

// =============================================================================
// 1手の型
// =============================================================================

/** meta: 取れる駒のうち、いちばん強い駒を取る手が正解 */
export interface BestCaptureMeta {
  kind: 'best-capture'
}
/** meta: 取った後に取り返されない（タダの）駒を取る手が正解 */
export interface SafeCaptureMeta {
  kind: 'safe-capture'
}
/** meta: 相手の駒を取る手が正解 */
export interface CaptureMeta {
  kind: 'capture'
}
/** meta: 取り返されない駒のうち、いちばん強い駒を取る手が正解 */
export interface BestSafeCaptureMeta {
  kind: 'best-safe-capture'
}
/** meta: 持ち駒 piece を、target の駒に届き、取られないマスに打つ手が正解 */
export interface DropAimMeta {
  kind: 'drop-aim'
  piece: PieceType
  target: Position
}

export function bestCapture(t: Own): Pattern {
  return rulePattern({
    id: `best-capture-${t}`,
    material: true,
    description: `${label(t)}で取れる相手の駒が2つ（値段がちがう）。強い方を取れば正解`,
    sample: (rng) => {
      const { placements, subject, a, b } = twoTargets(rng, t)
      const [low, high] = twoTypes(rng)
      const [pa, pb] = rng.next() < 0.5 ? [low, high] : [high, low]
      placements.push({ type: pa, owner: G, pos: a }, { type: pb, owner: G, pos: b })
      plugSliders(rng, placements)
      return { placements, subject }
    },
    correct: (m, ctx) => {
      if (!isCapture(m, ctx)) return false
      const best = Math.max(...captures(ctx).map((c) => capValue(ctx, c)))
      return capValue(ctx, m) === best
    },
    maxCorrect: 1,
    check: (ctx, _p, correct) => {
      if (t === 'ou' && isCheck(ctx.state.board, S)) return '最初から王手されている'
      const caps = captures(ctx)
      if (caps.length !== 2) return '取れる駒が2つでない'
      if (new Set(caps.map((c) => capValue(ctx, c))).size !== 2) return '2つの駒の値段が同じ'
      if (caps.some((c) => canRecapture(ctx, c))) return '取り返される駒がある（別の問題になる）'
      if (!correct.every((m) => movesFrom(m, ctx.subject) || t === 'fu' || t === 'kyo')) {
        return '主役でない駒で取っている'
      }
      return null
    },
    meta: (): BestCaptureMeta => ({ kind: 'best-capture' }),
    instruction: () =>
      `${label(t)}で取れる相手の駒が2つあるにゃ。得になるのはどっちかな？強い方を取るにゃ！`,
    explanation: (ctx, _p, correct) => {
      const high = typeAt(ctx, correct[0].move.to)
      const low = captures(ctx)
        .map((c) => typeAt(ctx, c.move.to))
        .find((x) => x !== high)
      return `${label(low ?? 'fu')}より${label(high)}の方が強い駒にゃ。取れる駒が選べるときは、強い方を取るのが得にゃ。駒の強さは、だいたい${STRENGTH}の順にゃ。`
    },
  })
}

export function freeCapture(t: Exclude<Own, 'ou'>): Pattern {
  return rulePattern<{ b: Position }>({
    id: `free-capture-${t}`,
    material: true,
    description: `${label(t)}で取れる相手の駒が2つ。強い方は別の相手の駒に守られている。タダで取れる方を取れば正解`,
    sample: (rng) => {
      const { placements, subject, a, b } = twoTargets(rng, t)
      // 守られている駒（high）を取って取り返されると、high − 主役の駒 の得。
      // それがタダの駒（low）より小さくなるように選ぶ（歩で取るなら、同じ値段の駒どうし）
      const pool = allowedTypes(TARGETS)
      const low = pickOr(rng, pool, 'fu')
      const high = pickOr(
        rng,
        pool.filter(
          (x) =>
            PIECE_VALUES[x] >= PIECE_VALUES[low] &&
            PIECE_VALUES[x] - PIECE_VALUES[t] < PIECE_VALUES[low],
        ),
        low,
      )
      placements.push({ type: low, owner: G, pos: a }, { type: high, owner: G, pos: b })
      // b を守る相手の駒（a は守らない）
      const guardType = pickOr(
        rng,
        allowedTypes<PieceType>(['kin', 'gin', 'kaku', 'hi', 'kei', 'kyo', 'fu']),
        'fu',
      )
      const guard = pickSquare(
        rng,
        (g) =>
          !occupied(placements, g) &&
          g.row <= 6 &&
          reach(guardType, g, G).some((q) => samePos(q, b)) &&
          !reach(guardType, g, G).some((q) => samePos(q, a)),
      )
      placements.push({ type: guardType, owner: G, pos: guard })
      plugSliders(rng, placements)
      return { placements, subject, params: { b } }
    },
    correct: (m, ctx) => isCapture(m, ctx) && !canRecapture(ctx, m),
    maxCorrect: 1,
    check: (ctx, _p, correct) => {
      const caps = captures(ctx)
      if (caps.length !== 2) return '取れる駒が2つでない'
      const trap = caps.find((c) => canRecapture(ctx, c))
      if (!trap) return '取り返される駒がない'
      if (capValue(ctx, trap) < capValue(ctx, correct[0])) return '守られている駒の方が安い'
      if (tradeNet(ctx, trap) >= capValue(ctx, correct[0]))
        return '取り返されても、守られている駒を取るほうが得'
      return null
    },
    meta: (): SafeCaptureMeta => ({ kind: 'safe-capture' }),
    instruction: () =>
      `${label(t)}で相手の駒を取るにゃ！取り返されるかも数えて、いちばん得になる駒を取るにゃ。`,
    explanation: (ctx, _p, correct) => {
      const trap = captures(ctx).find((c) => canRecapture(ctx, c))
      const safe = typeAt(ctx, correct[0].move.to)
      if (!trap) return ''
      const trapType = typeAt(ctx, trap.move.to)
      // 同じ種類の駒が2つのときは、マスの名前で言い分ける
      const same = trapType === safe
      const trapName = same ? `${squareName(trap.move.to)}の${label(trapType)}` : label(trapType)
      const safeName = same ? `${squareName(correct[0].move.to)}の${label(safe)}` : label(safe)
      return `${tradeText(ctx, trap, trapName)}${safeName}（${PIECE_VALUES[safe]}点）はタダで取れるから、${PIECE_VALUES[safe]}点まるまる得にゃ。だから${safeName}を取るほうが得にゃ。取る前に、取り返されるかも数えるにゃ！`
    },
  })
}

export function whichPiece(t: Exclude<Own, 'ou'>): Pattern {
  return rulePattern<{ other: Position }>({
    id: `which-${t}`,
    material: true,
    description: `${label(t)}が2枚と、相手の駒が1つ。相手の駒に届く方の${label(t)}で取れば正解`,
    sample: (rng) => {
      const pos = cell(rng, ROWS[t], [0, 8])
      const target = pickOr(rng, reachSafe(t, pos), pos)
      const other = add(target, rng.int(1, 3), rng.int(-2, 2))
      const placements: Placement[] = [
        { type: t, owner: S, pos },
        { type: t, owner: S, pos: other },
        { type: pickType(rng, FORK_TARGETS), owner: G, pos: target },
      ]
      plugSliders(rng, placements)
      return { placements, subject: pos, params: { other } }
    },
    correct: (m, ctx) => isCapture(m, ctx),
    maxCorrect: 1,
    check: (ctx, p, correct) => {
      if (!movesFrom(correct[0], ctx.subject)) return '主役の駒で取る形でない'
      if (!ctx.legal.some((m) => movesFrom(m, p.other))) return 'もう1枚が動けない'
      if (ctx.placements.filter((x) => x.owner === S && x.type === t).length !== 2) {
        return `${label(t)}が2枚でない`
      }
      return null
    },
    meta: (): CaptureMeta => ({ kind: 'capture' }),
    instruction: () =>
      `${label(t)}が2枚あるにゃ。相手の駒を取れるのはどっちの${label(t)}かな？取るにゃ！`,
    explanation: () =>
      `${label(t)}の動ける所をよく見るにゃ。もう1枚の${label(t)}からは、相手の駒のいるマスへは行けないにゃ。`,
  })
}

/** 取れる駒がいくつかあり、守られている駒もある。タダで取れる駒のうち一番強い駒を取る */
export const takeBestSafe = rulePattern({
  id: 'take-best-safe',
  material: true,
  description:
    '金・銀・飛車のどれかで取れる駒が3つ。いちばん強い駒は守られている。取り返されない駒のうち強い方を取れば正解',
  sample: (rng) => {
    const t = rng.pick(['kin', 'gin'] as const)
    const pos = cell(rng, [4, 6], [1, 7])
    const around = reach(t, pos)
    const squares: Position[] = []
    for (let i = 0; i < 3; i++) {
      const rest = around.filter((q) => !squares.some((x) => samePos(x, q)))
      if (rest.length > 0) squares.push(rng.pick(rest))
    }
    const types = [...TARGETS].sort(() => rng.next() - 0.5).slice(0, 3)
    const placements: Placement[] = [{ type: t, owner: S, pos }]
    squares.forEach((p, i) => placements.push({ type: types[i], owner: G, pos: p }))
    // いちばん強い駒を守る
    const top =
      squares[types.indexOf([...types].sort((x, y) => PIECE_VALUES[y] - PIECE_VALUES[x])[0])]
    const guardType = rng.pick(['kin', 'gin', 'kaku', 'hi'] as const)
    const guard = pickSquare(
      rng,
      (g) =>
        top !== undefined &&
        !occupied(placements, g) &&
        g.row <= 5 &&
        Math.max(Math.abs(g.row - pos.row), Math.abs(g.col - pos.col)) >= 2 &&
        reach(guardType, g, G).some((q) => samePos(q, top)),
    )
    placements.push({ type: guardType, owner: G, pos: guard })
    return { placements, subject: pos }
  },
  correct: (m, ctx) => {
    if (!isCapture(m, ctx) || canRecapture(ctx, m)) return false
    const safe = captures(ctx).filter((c) => !canRecapture(ctx, c))
    return capValue(ctx, m) === Math.max(...safe.map((c) => capValue(ctx, c)))
  },
  maxCorrect: 1,
  check: (ctx, _p, correct) => {
    const caps = captures(ctx)
    if (caps.length !== 3) return '取れる駒が3つでない'
    const unsafe = caps.filter((c) => canRecapture(ctx, c))
    if (unsafe.length !== 1) return '守られている駒が1つでない'
    if (capValue(ctx, unsafe[0]) <= capValue(ctx, correct[0])) return '守られている駒が一番強くない'
    if (caps.filter((c) => !canRecapture(ctx, c)).length !== 2) return 'タダの駒が2つでない'
    if (tradeNet(ctx, unsafe[0]) >= capValue(ctx, correct[0]))
      return '取り返されても、守られている駒を取るほうが得'
    return null
  },
  meta: (): BestSafeCaptureMeta => ({ kind: 'best-safe-capture' }),
  instruction: () =>
    '取れる相手の駒が3つあるにゃ。取り返されるかも数えて、いちばん得になる駒を取るにゃ！',
  explanation: (ctx, _p, correct) => {
    const unsafe = captures(ctx).find((c) => canRecapture(ctx, c))
    const best = typeAt(ctx, correct[0].move.to)
    const other = captures(ctx).find((c) => !canRecapture(ctx, c) && c.sfen !== correct[0].sfen)
    const otherText = other
      ? `${label(typeAt(ctx, other.move.to))}（${capValue(ctx, other)}点）もタダだけど、${label(best)}（${PIECE_VALUES[best]}点）のほうが高いにゃ。`
      : ''
    return `${unsafe ? tradeText(ctx, unsafe) : ''}${otherText}だから、タダで取れる${label(best)}がいちばん得にゃ。`
  },
})

/** 持ち駒を打って相手の駒をねらう（打った駒が取られない所に） */
export function dropAim(piece: 'gin' | 'kin'): Pattern {
  return rulePattern<{ target: Position }>({
    id: `drop-aim-${piece}`,
    description: `持ち駒の${label(piece)}と相手の駒。相手の駒に届き、打った${label(piece)}が取られないマスに打てば正解`,
    sample: (rng) => {
      const target = cell(rng, [2, 5], [1, 7])
      const placements: Placement[] = [
        { type: pickType(rng, FORK_TARGETS), owner: G, pos: target },
        {
          type: rng.pick(['kin', 'gin', 'fu'] as const),
          owner: G,
          pos: add(target, rng.int(-1, 1), rng.pick([-2, -1, 1, 2])),
        },
      ]
      return { placements, subject: target, hand: { [piece]: 1 }, params: { target } }
    },
    // ねらう駒と同じ種類の相手の駒が2枚あるときは、どちらをねらっても正解（指示文は駒の種類しか言わない）
    correct: (m, ctx, p) => {
      if (!isDrop(m, piece)) return false
      const next = applyMove(ctx.state, m.move)
      const tt = typeAt(ctx, p.target)
      const aims = getPossibleMoves(next.board, m.move.to, { type: piece, owner: S }).some((q) => {
        const x = ctx.state.board[q.row][q.col]
        return x?.owner === G && x.type === tt
      })
      return aims && !canRecapture(ctx, m)
    },
    maxCorrect: 3,
    check: (ctx, p, correct) => {
      // 届くけれど取られてしまうマスがある（わなになる）
      const trap = ctx.legal.some((m) => {
        if (!isDrop(m, piece) || correct.includes(m)) return false
        const next = applyMove(ctx.state, m.move)
        return getPossibleMoves(next.board, m.move.to, { type: piece, owner: S }).some((q) =>
          samePos(q, p.target),
        )
      })
      return trap ? null : '届くけれど取られるマスがない'
    },
    meta: (_ctx, p): DropAimMeta => ({ kind: 'drop-aim', piece, target: p.target }),
    instruction: (ctx, p) =>
      `持ち駒の${label(piece)}を打って、相手の${label(typeAt(ctx, p.target))}をねらうにゃ！でも、打った${label(piece)}を取られない所に打つにゃ。`,
    explanation: (ctx, p, correct) => {
      const tt = typeAt(ctx, p.target)
      const aimsAt = (m: LegalMove) => {
        const next = applyMove(ctx.state, m.move)
        return getPossibleMoves(next.board, m.move.to, { type: piece, owner: S }).some((q) => {
          const x = ctx.state.board[q.row][q.col]
          return x?.owner === G && x.type === tt
        })
      }
      const traps = ctx.legal.filter(
        (m) => isDrop(m, piece) && !correct.some((c) => c.sfen === m.sfen) && aimsAt(m),
      )
      const ok = correct.map((m) => squareName(m.move.to)).join('・')
      const bad = traps.map((m) => `${squareName(m.move.to)}は${label(recapturer(ctx, m) ?? 'fu')}`)
      return `${ok}に打つと、${label(tt)}をねらえて、打った${label(piece)}は取られないにゃ。${bad.length > 0 ? `${bad.join('、')}に取られてしまうにゃ。` : ''}相手の駒が届かないマスから、ねらうにゃ。`
    },
  })
}

/** 龍（成った飛車）は斜めに1マスも動ける */
export const ryuDiagonal = rulePattern<{ near: Position; far: Position }>({
  id: 'ryu-diagonal',
  material: true,
  description: '龍と、斜めのとなりに相手の駒、斜め2マス先にも相手の駒。となりの駒を取れば正解',
  sample: (rng) => {
    const pos = cell(rng, [3, 6], [1, 7])
    const diags = [DIRS.frontLeft, DIRS.frontRight, DIRS.backLeft, DIRS.backRight]
    const d1 = rng.pick(diags)
    const d2 = rng.pick(diags.filter((d) => d !== d1))
    const near = add(pos, d1.dr, d1.dc)
    const far = add(pos, d2.dr * 2, d2.dc * 2)
    return {
      placements: [
        { type: 'ryu', owner: S, pos },
        { type: pickType(rng, FORK_TARGETS), owner: G, pos: near },
        { type: pickType(rng, FORK_TARGETS), owner: G, pos: far },
      ],
      subject: pos,
      params: { near, far },
    }
  },
  promotion: 'allow',
  correct: (m, ctx) => isCapture(m, ctx),
  maxCorrect: 1,
  check: (ctx, p, correct) =>
    movesFrom(correct[0], ctx.subject) && samePos(correct[0].move.to, p.near)
      ? null
      : 'となりの駒だけを取れる形でない',
  meta: (): CaptureMeta => ({ kind: 'capture' }),
  instruction: () => '飛車が成ると「龍」になるにゃ。龍で相手の駒を取るにゃ！',
  explanation: (ctx, p) =>
    `龍は飛車の動きに、斜めに1マス動けるのが加わった駒にゃ。だから斜めのとなりの${label(typeAt(ctx, p.near))}を取れるにゃ。斜め2マス先の${label(typeAt(ctx, p.far))}には届かないにゃ。`,
})

// =============================================================================
// 2手の型
// =============================================================================

/** 追いかけて取る: ねらう相手の駒 */
const CHASE_TARGETS: PieceType[] = ['gin', 'kin', 'kaku', 'hi', 'kei', 'kyo']
/** 逃げ道を押さえる自分の駒 */
const HELPERS: PieceType[] = ['kin', 'gin', 'kyo', 'fu']

/** placements の上で、from の駒が pos に利いているか（pos に駒があっても、そこを取れる・守れるか） */
function attacksOn(placements: Placement[], from: Position, pos: Position): boolean {
  const piece = placements.find((p) => samePos(p.pos, from))
  if (!piece) return false
  const dummy: Placement = { type: 'fu', owner: piece.owner === S ? G : S, pos }
  const board = [...placements.filter((p) => !samePos(p.pos, pos)), dummy]
  return reachOn(board, from).some((q) => samePos(q, pos))
}

const coveredBySente = (placements: Placement[], pos: Position) =>
  placements.some((p) => p.owner === S && !samePos(p.pos, pos) && attacksOn(placements, p.pos, pos))

const hasGoteFu = (placements: Placement[], col: number) =>
  placements.some((p) => p.owner === G && p.type === 'fu' && p.pos.col === col)

/** 盤の外のマス（サンプルを捨てさせる） */
const NOWHERE = sq(-1, -1)

/**
 * 追いかけて取る: 主役の駒で相手の駒をねらう。その駒は逃げ場がなく（逃げた先も取れる）、
 * 主役の駒を取りに来ても取り返せるので、相手がどう応じても次に取れる
 */
export function chase(t: Own): Pattern {
  return seqPattern<{ x: Position; tx: PieceType }>({
    id: `chase-${t}`,
    description: `${label(t)}を動かして相手の駒をねらう。その駒は逃げ場がなく、相手がどう応じても次の手で取れる`,
    sample: (rng) => {
      const pos = cell(rng, ROWS[t], [0, 8])
      const placements: Placement[] = [{ type: t, owner: S, pos }]
      const f = pickOr(rng, reachSafe(t, pos), NOWHERE)
      // 香はまっすぐしか進めないので、1手目で相手の歩を取って、その先の駒をねらう
      if (t === 'kyo' || rng.next() < 0.25) {
        if (!inBoard(f) || f.row > 7 || hasGoteFu(placements, f.col)) {
          return { placements: [], subject: pos, params: { x: NOWHERE, tx: 'kin' } }
        }
        placements.push({ type: 'fu', owner: G, pos: f })
      }
      // 走り駒の前を先に止めておく（後から置くと、逃げ道の計算がずれる）
      plugSliders(rng, placements)
      if (occupied(placements, f) && !placements.some((q) => q.owner === G && samePos(q.pos, f))) {
        return { placements: [], subject: pos, params: { x: NOWHERE, tx: 'kin' } }
      }
      const now = inBoard(f) ? reachOn(placements, pos) : []
      const moved = [
        ...placements.filter((p) => !samePos(p.pos, pos) && !samePos(p.pos, f)),
        { type: t, owner: S, pos: f },
      ]
      const aims = inBoard(f)
        ? reachOn(moved, f).filter(
            (p) => p.row >= 3 && !samePos(p, pos) && !now.some((q) => samePos(q, p)),
          )
        : []
      const x = pickOr(rng, aims, NOWHERE)
      const tx = pickType(rng, CHASE_TARGETS)
      if (!inBoard(x)) return { placements: [], subject: pos, params: { x, tx } }
      placements.push({ type: tx, owner: G, pos: x })
      moved.push({ type: tx, owner: G, pos: x })
      // ねらった駒の逃げ場（主役の駒を取りに来るマスも）を、相手の歩でふさぐか、自分の駒の利きで押さえる
      let added = 0
      for (const e of [...reachOn(moved, x)].sort(() => rng.next() - 0.5)) {
        if (coveredBySente(moved, e)) continue
        const empty = !occupied(moved, e)
        // 足す駒（相手の歩・自分の駒）は3枚まで。多いと何の問題かわかりにくい
        if (++added > 3) return { placements: [], subject: pos, params: { x: NOWHERE, tx } }
        if (empty && e.row <= 7 && !hasGoteFu(moved, e.col) && rng.next() < 0.35) {
          placements.push({ type: 'fu', owner: G, pos: e })
          moved.push({ type: 'fu', owner: G, pos: e })
          continue
        }
        const ht = pickType(rng, HELPERS)
        const q = pickSquare(
          rng,
          (q) =>
            q.row >= 3 &&
            !occupied(placements, q) &&
            !occupied(moved, q) &&
            !samePos(q, pos) &&
            attacksOn([...moved, { type: ht, owner: S, pos: q }], q, e) &&
            !attacksOn([...moved, { type: ht, owner: S, pos: q }], q, x) &&
            !attacksOn([...moved, { type: ht, owner: S, pos: q }], x, q),
        )
        if (!inBoard(q)) {
          return { placements: [], subject: pos, params: { x: NOWHERE, tx } }
        }
        placements.push({ type: ht, owner: S, pos: q })
        moved.push({ type: ht, owner: S, pos: q })
      }
      return { placements, subject: pos, params: { x, tx } }
    },
    goal: (_ctx, p) => ({ kind: 'capture-value', min: PIECE_VALUES[p.tx], safe: true }),
    first: (ctx) => ({ from: ctx.subject }),
    maxFirst: 2,
    maxPaths: 6,
    check: (ctx, p, solved) => {
      if (t === 'ou' && isCheck(ctx.state.board, S)) return '最初から王手されている'
      // 解説に「逃げ道がない」理由を書けること（どの1手目のあとも、ねらった駒は動けないか、動いた先で取れる）
      if (solved.firsts.some((f) => escapeText(play(ctx.state, f), p.x) === null))
        return 'ねらった駒に、取られずに逃げられる先がある'
      // 2手目の正解は、ねらった駒（逃げた先・取りに来た先にいる）を取る手だけ
      for (const [i, r] of solved.replies.entries()) {
        const fromX = r.move.type === 'move' && samePos(r.move.from, p.x)
        const before = applyMove(ctx.state, solved.firsts[i].move)
        if (!fromX && before.board[r.move.to.row][r.move.to.col]) {
          return '相手の応手が、ねらった駒と関係のない駒を取る手'
        }
        const at = fromX ? r.move.to : p.x
        const first = solved.firsts[i].sfen
        const seconds = solved.paths.filter((path) => path[0] === first).map((path) => path[2])
        const ok = legalMoves(solved.seconds[i], S)
          .filter((m) => seconds.some((x) => typeof x !== 'string' && x.move === m.sfen))
          .every((m) => samePos(m.move.to, at))
        if (!ok) return '2手目に、ねらった駒以外を取る正解がある'
      }
      return null
    },
    instruction: (_ctx, p) =>
      `${label(t)}を動かして、相手の${label(p.tx)}をねらうにゃ！逃げられないねらい方を探すにゃ。`,
    second: (_ctx, p, info) => {
      const r = info.reply
      const mover = label(moverType(info.before, r) ?? 'fu')
      const taken = info.before.board[r.move.to.row][r.move.to.col]
      const fromX = r.move.type === 'move' && samePos(r.move.from, p.x)
      if (taken) return `${mover}が${label(taken.type)}を取ったにゃ。取り返すにゃ！`
      if (fromX) {
        return `${mover}が逃げたにゃ。でも逃げた先にも手が届くにゃ。${mover}を取るにゃ！`
      }
      return `相手は${mover}を動かしたにゃ。${label(p.tx)}を取るにゃ！`
    },
    explanation: (ctx, p, solved) => {
      // 正解が2つ以上でも、どの正解を指した人にも合うように、1手目ごとに理由と相手の手を書く
      // （アプリは解説を1つしか持てない）
      const parts = solved.firsts.map((first) => {
        const why = escapeText(play(ctx.state, first), p.x)
        const path =
          solved.paths
            .find((x) => (typeof x[0] === 'string' ? x[0] : x[0]?.move) === first.sfen)
            ?.map((x) => (typeof x === 'string' ? x : x.move)) ?? []
        const [k1, k2, k3] = path.length >= 3 ? kifuLine(ctx.sfen, path) : []
        return { k1: k1 ?? kifuLine(ctx.sfen, [first.sfen])[0], why: why ?? '', k2, k3 }
      })
      const line = (x: (typeof parts)[number]) =>
        x.k2 && x.k3 ? `${x.k1}のあと、相手が${x.k2}と指しても、${x.k3}と取れるにゃ。` : ''
      const body =
        parts.length === 1
          ? `${parts[0].why}${line(parts[0])}`
          : `${parts.map((x) => x.k1).join('と')}の、どちらでもいいにゃ。${
              parts.every((x) => x.why === parts[0].why)
                ? `${parts[0].why}${
                    parts.every((x) => x.k2 && x.k2 === parts[0].k2 && x.k3 === parts[0].k3)
                      ? `どちらのあとも、相手が${parts[0].k2}と指したら、${parts[0].k3}と取れるにゃ。`
                      : parts.map(line).join('')
                  }`
                : parts
                    .map((x) => `${x.k1}なら、${x.why}${line(x).replace(`${x.k1}のあと、`, '')}`)
                    .join('')
            }`
      return `${label(t)}で${label(p.tx)}をねらったにゃ。${body}駒をねらうときは、相手の逃げ道まで考えるにゃ！`
    },
  })
}

/** 相手の応手で逃げた駒と、残った駒の名前 */
function forkSecond(info: ReplyInfo, targets: Position[]): string {
  const r = info.reply
  const moved = label(moverType(info.before, r) ?? 'fu')
  const rest = targets.find((p) => !(r.move.type === 'move' && samePos(p, r.move.from)))
  const restType = rest ? info.after.board[rest.row][rest.col]?.type : undefined
  return restType
    ? `${moved}が逃げたにゃ。残った${label(restType)}を取るにゃ！`
    : `${moved}が逃げたにゃ。残った駒を取るにゃ！`
}

/**
 * 両取りの形になっているか:
 *   - 相手の応手は、ねらった駒の片方を（こちらの駒を取らずに）逃がす手
 *   - 2手目の正解は、逃げなかった方の駒を取る手だけ
 */
function forkShape(ctx: PatternContext, solved: Solved, targets: Position[]): string | null {
  // 動かした（打った）駒が、2つの駒を直接ねらっていること（うしろの駒を線の先でねらうのは串刺し）
  for (const m of solved.firsts) {
    const next = applyMove(ctx.state, m.move)
    const piece = next.board[m.move.to.row][m.move.to.col]
    if (!piece) return '動かした駒がない'
    const aims = getPossibleMoves(next.board, m.move.to, piece)
    if (!targets.every((p) => aims.some((q) => samePos(q, p))))
      return '動かした駒が2つの駒を直接ねらっていない（串刺し）'
  }
  for (const [i, r] of solved.replies.entries()) {
    if (r.move.type !== 'move') return '相手の応手が、ねらった駒を逃がす手でない'
    const from = r.move.from
    if (!targets.some((p) => samePos(p, from))) return '相手の応手が、ねらった駒を逃がす手でない'
    const before = applyMove(ctx.state, solved.firsts[i].move)
    if (before.board[r.move.to.row][r.move.to.col]) return '相手の応手が、こちらの駒を取る手'
    const rest = targets.find((p) => !samePos(p, from))
    const first = solved.firsts[i].sfen
    const seconds = solved.paths.filter((path) => path[0] === first).map((path) => path[2])
    const s2 = solved.seconds[i]
    const ok = legalMoves(s2, S)
      .filter((m) => seconds.some((x) => typeof x !== 'string' && x.move === m.sfen))
      .every((m) => rest && samePos(m.move.to, rest))
    if (!ok) return '2手目に、残った駒以外を取る正解がある'
  }
  return null
}

/**
 * 両取りでねらう駒と、取った駒が取り返されてもよいか。
 * 桂の両取りは、ねらう2つの駒が近く、逃げた駒がもう1つを守れてしまうことが多いので、
 * 桂より強い駒（金・角・飛車）をねらい、取り返されても得になればよい
 */
function forkTargets(t: PieceType): { types: PieceType[]; safe: boolean } {
  // 金・角・飛車をまだ習っていないレッスンでは、置いてよい駒（銀・桂・香）をタダで取る
  const strong = allowedTypes<PieceType>(['kin', 'kaku', 'hi'])
  if (t === 'kei') {
    return strong.length > 0
      ? { types: strong, safe: false }
      : { types: allowedTypes<PieceType>(['gin', 'kei', 'kyo']), safe: true }
  }
  // 角・飛車をまだ習っていなければ、桂・香もねらう（金・銀どうしは近くて守り合いやすい）
  const far = allowedTypes<PieceType>(['kaku', 'hi'])
  return {
    types: allowedTypes<PieceType>(far.length > 0 ? FORK_TARGETS : [...FORK_TARGETS, 'kei', 'kyo']),
    safe: true,
  }
}

function forkExplanation(t: PieceType, ta: PieceType, tb: PieceType, dropped: boolean): string {
  const head = dropped
    ? `打った${label(t)}が${label(ta)}と${label(tb)}を同時にねらっているにゃ。`
    : `${label(t)}が${label(ta)}と${label(tb)}を同時にねらっているから、相手はどちらか1つしか逃げられないにゃ。`
  const tail = forkTargets(t).safe
    ? '残った方をタダで取れるにゃ！'
    : `残った方を取れるにゃ。取り返されても、${label(t)}より強い駒だから得にゃ！`
  return head + tail
}

export function fork(t: Exclude<Own, 'fu' | 'kyo'>): Pattern {
  return seqPattern<{ a: Position; b: Position; ta: PieceType; tb: PieceType }>({
    id: `fork-${t}`,
    description: `${label(t)}を動かして、相手の駒2つを同時にねらう（両取り）。相手が1つ逃げたら、残った駒を取る`,
    sample: (rng) => {
      const pos = cell(rng, ROWS[t], [0, 8])
      const f = pickOr(rng, reachSafe(t, pos), pos)
      const now = reach(t, pos)
      const aims = reachSafe(t, f).filter(
        (p) => !samePos(p, pos) && !now.some((q) => samePos(q, p)),
      )
      const a = pickOr(rng, aims, pos)
      const b = pickOr(
        rng,
        aims.filter((p) => !samePos(p, a)),
        pos,
      )
      // ねらう駒はレッスンで置いてよい駒から選ぶので、サンプルのたびに決める
      const { types } = forkTargets(t)
      const ta = pickOr(rng, types, 'fu')
      const tb = pickOr(rng, types, 'fu')
      const placements: Placement[] = [
        { type: t, owner: S, pos },
        { type: ta, owner: G, pos: a },
        { type: tb, owner: G, pos: b },
      ]
      plugSliders(rng, placements)
      return { placements, subject: pos, params: { a, b, ta, tb } }
    },
    goal: (_ctx, p) => ({
      kind: 'capture-value',
      min: Math.min(PIECE_VALUES[p.ta], PIECE_VALUES[p.tb]),
      safe: forkTargets(t).safe,
    }),
    first: () => ({}),
    maxFirst: 2,
    maxPaths: 4,
    check: (ctx, p, solved) => {
      if (t === 'ou' && isCheck(ctx.state.board, S)) return '最初から王手されている'
      if (!solved.firsts.every((m) => movesFrom(m, ctx.subject)))
        return '主役でない駒で両取りしている'
      return forkShape(ctx, solved, [p.a, p.b])
    },
    instruction: () =>
      `${label(t)}を動かして、相手の駒2つを一度にねらうにゃ！これを「両取り」というにゃ。`,
    second: (_ctx, p, info) => forkSecond(info, [p.a, p.b]),
    explanation: (_ctx, p) => forkExplanation(t, p.ta, p.tb, false),
  })
}

/** 持ち駒を打って両取り */
export function dropFork(t: 'kin' | 'gin' | 'kei'): Pattern {
  return seqPattern<{ a: Position; b: Position; ta: PieceType; tb: PieceType }>({
    id: `drop-fork-${t}`,
    description: `持ち駒の${label(t)}を打って、相手の駒2つを同時にねらう。相手が1つ逃げたら、残った駒を取る`,
    sample: (rng) => {
      const f = cell(rng, t === 'kei' ? [5, 7] : [3, 6], [0, 8])
      const aims = reachSafe(t, f)
      const a = pickOr(rng, aims, f)
      const b = pickOr(
        rng,
        aims.filter((p) => !samePos(p, a)),
        f,
      )
      // ねらう駒はレッスンで置いてよい駒から選ぶので、サンプルのたびに決める
      const { types } = forkTargets(t)
      const ta = pickOr(rng, types, 'fu')
      const tb = pickOr(rng, types, 'fu')
      return {
        placements: [
          { type: ta, owner: G, pos: a },
          { type: tb, owner: G, pos: b },
        ],
        subject: f,
        hand: { [t]: 1 },
        params: { a, b, ta, tb },
      }
    },
    goal: (_ctx, p) => ({
      kind: 'capture-value',
      min: Math.min(PIECE_VALUES[p.ta], PIECE_VALUES[p.tb]),
      safe: forkTargets(t).safe,
    }),
    first: () => ({ drop: t }),
    maxFirst: 2,
    maxPaths: 4,
    check: (ctx, p, solved) => forkShape(ctx, solved, [p.a, p.b]),
    instruction: () =>
      `持ち駒の${label(t)}を打って、相手の駒2つを一度にねらうにゃ！どこに打てばいいかな？`,
    second: (_ctx, p, info) => forkSecond(info, [p.a, p.b]),
    explanation: (_ctx, p) =>
      `${forkExplanation(t, p.ta, p.tb, true)}持ち駒は好きな所に打てるから、両取りをかけやすいにゃ！`,
  })
}

/** 王手をかけながら別の駒もねらう（玉が逃げたら、その駒を取る） */
export function outeFork(t: 'kei' | 'kaku', drop: boolean): Pattern {
  // 角はねらった駒をタダで取る（飛車）。桂は取り返されても得（飛車・角・金）
  const safe = t === 'kaku'
  const xTypes: PieceType[] = t === 'kaku' ? ['hi'] : ['hi', 'kaku', 'kin']
  const far = (a: Position, b: Position) =>
    Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col))
  return seqPattern<{ king: Position; x: Position; tx: PieceType }>({
    id: `oute-fork-${t}${drop ? '-drop' : ''}`,
    description: `${drop ? '持ち駒の' : ''}${label(t)}で王手をかけながら、相手の駒もねらう。相手が王手を防いだら、その駒を取る`,
    promotion: 'allow',
    sample: (rng) => {
      const f = cell(rng, t === 'kei' ? [2, 5] : [2, 6], [0, 8])
      const aims = reach(t, f).filter((p) => p.row <= f.row && (t === 'kei' || far(p, f) >= 2))
      const king = pickOr(rng, aims, f)
      const x = pickOr(
        rng,
        aims.filter((p) => !samePos(p, king) && (t === 'kei' || far(p, king) >= 3)),
        f,
      )
      const tx = rng.pick(xTypes)
      const xPos = x
      const placements: Placement[] = [
        { type: 'ou', owner: G, pos: king },
        { type: tx, owner: G, pos: x },
      ]
      if (!drop) {
        const from = pickSquare(
          rng,
          (q) =>
            q.row >= 3 &&
            !occupied(placements, q) &&
            !samePos(q, f) &&
            (() => {
              const r = reachOn([...placements, { type: t, owner: S, pos: q }], q)
              return (
                r.some((x) => samePos(x, f)) && !r.some((x) => samePos(x, king) || samePos(x, xPos))
              )
            })(),
        )
        placements.push({ type: t, owner: S, pos: from })
        return { placements, subject: from, params: { king, x, tx } }
      }
      return { placements, subject: f, hand: { [t]: 1 }, params: { king, x, tx } }
    },
    goal: (_ctx, p) => ({ kind: 'capture-value', min: PIECE_VALUES[p.tx], safe }),
    first: () => ({ check: true, ...(drop && { drop: t }) }),
    maxFirst: 2,
    maxPaths: 4,
    check: (ctx, _p, solved) =>
      drop || solved.firsts.every((m) => movesFrom(m, ctx.subject))
        ? null
        : '主役でない駒で王手している',
    instruction: (_ctx, p) =>
      drop
        ? `持ち駒の${label(t)}を打って、相手の玉に王手をかけるにゃ！同時に${label(p.tx)}もねらえる所を探すにゃ。`
        : `${label(t)}で相手の玉に王手をかけるにゃ！同時に${label(p.tx)}もねらえる所を探すにゃ。`,
    second: (_ctx, p, info) => {
      const r = info.reply
      const mover = moverType(info.before, r)
      const taken = info.before.board[r.move.to.row][r.move.to.col]
      const head =
        mover === 'ou'
          ? taken
            ? `玉が${label(taken.type)}を取って逃げたにゃ。`
            : '玉が逃げたにゃ。'
          : `相手は${label(mover ?? 'fu')}で王手を防いだにゃ。`
      return `${head}${label(p.tx)}を取るにゃ！`
    },
    explanation: (_ctx, p) =>
      `王手をかけられたら、相手は玉を守るしかないにゃ。そのすきに${label(p.tx)}を取れるにゃ。${safe ? '' : `取った${label(t)}は取り返されるかもしれないけど、${label(p.tx)}の方がずっと強い駒だから得にゃ。`}王手をしながら別の駒をねらう手は、とても強い手にゃ！`,
  })
}

/** 歩を成って両取り: 歩のままだと前しかねらえないが、と金になると横・斜め前もねらえる */
export const naruFork = seqPattern<{ a: Position; b: Position; ta: PieceType; tb: PieceType }>({
  id: 'naru-fork',
  description:
    '4段目の歩。進んで成ると「と金」になり、横と斜め前の駒を同時にねらえる（歩のままだと前しかねらえない）。相手が1つ逃げたら、残った駒を取る',
  promotion: 'allow',
  sample: (rng) => {
    const pawn = cell(rng, [3, 3], [1, 7])
    const f = add(pawn, -1, 0)
    // 相手の駒が と金を取りに来られないように、斜め前には飛車、横には銀・角を置く
    const squares = [add(f, -1, -1), add(f, -1, 1), add(f, 0, -1), add(f, 0, 1)]
    const a = rng.pick(squares)
    const b = rng.pick(squares.filter((q) => !samePos(q, a)))
    const typeAt = (q: Position): PieceType =>
      q.row === f.row - 1 ? 'hi' : rng.pick(['gin', 'kaku'] as PieceType[])
    const ta = typeAt(a)
    const tb = typeAt(b)
    return {
      placements: [
        { type: 'fu', owner: S, pos: pawn },
        { type: ta, owner: G, pos: a },
        { type: tb, owner: G, pos: b },
      ],
      subject: pawn,
      params: { a, b, ta, tb },
    }
  },
  goal: (_ctx, p) => ({
    kind: 'capture-value',
    min: Math.min(PIECE_VALUES[p.ta], PIECE_VALUES[p.tb]),
    safe: true,
  }),
  first: (ctx) => ({ from: ctx.subject }),
  maxFirst: 1,
  maxPaths: 4,
  check: (ctx, p, solved) =>
    solved.firsts[0]?.move.type === 'move' && solved.firsts[0].move.promote
      ? forkShape(ctx, solved, [p.a, p.b])
      : '成る手だけが正解の形でない',
  instruction: () =>
    '歩を進めて、相手の駒2つを一度にねらうにゃ！成るか成らないか、よく考えるにゃ。',
  second: (_ctx, p, info) => forkSecond(info, [p.a, p.b]),
  explanation: (_ctx, p) =>
    `歩のままだと前にしかねらえないにゃ。成って「と金」になれば、金と同じ動きで${label(p.ta)}と${label(p.tb)}を同時にねらえるにゃ。相手は1つしか逃げられないから、残った方を取れるにゃ！`,
})
