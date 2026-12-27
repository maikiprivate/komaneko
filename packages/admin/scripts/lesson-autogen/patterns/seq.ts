/**
 * 2手の問題の型（最小コースの各レッスンの終盤）
 *
 * moveTree の新しい形式（docs/designs/lesson-multimove.md）を使う:
 *   - pass:  [自分, "pass", { move: 自分, instruction }] … 相手は待っていて、自分が2手続けて指す
 *   - reply: [自分, 相手, { move: 自分, instruction }]   … 自分 → 相手の応手 → 自分
 *
 * 正解は手で書かず、読みで決める:
 *   - pass:  1手目の条件を満たし、2手目でゴールに届く手順すべて
 *   - reply: 1手目の条件を満たし、相手が「どう応じても」2手目でゴールに届く1手目すべて。
 *            相手の応手は1つに決め（いちばん守れる手）、その後にゴールに届く2手目すべて
 * ゴール（goal）と1手目の条件（first）は meta に出し、テストが生成とは別にアプリ側のルールで確かめる。
 */

import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { isCheck, isCheckmate } from '../../../src/lib/shogi/rules'
import type { BoardState, PieceType, Position } from '../../../src/lib/shogi/types'
import { legalMoves, samePos } from '../board'
import type { LegalMove, Pattern, PatternContext, Sampled, Step } from '../generator'
import type { Rng } from '../rng'
import { PIECE_VALUES } from '../tactics'
import { isPromotion } from './rule'

/** ゴール（最後の自分の手で何をすればよいか） */
export type Goal =
  /** 最後の手で、pos にいる相手の駒を取る */
  | { kind: 'capture-at'; pos: Position }
  /** 最後の手で、価値 min 以上の相手の駒を取る（safe なら、取った駒を取り返されない） */
  | { kind: 'capture-value'; min: number; safe?: boolean }
  /** 自分の2手で取った駒の価値の合計が min 以上 */
  | { kind: 'gain'; min: number }

/** 1手目の条件 */
export interface FirstRule {
  /** この位置の駒を動かす */
  from?: Position
  /** この持ち駒を打つ */
  drop?: PieceType
  /** 王手になる手 */
  check?: boolean
}

export interface SeqMeta {
  kind: 'seq'
  mode: 'pass' | 'reply'
  goal: Goal
  first: FirstRule
}

type Params = Record<string, unknown>

export interface SeqSpec<P extends Params = Params> {
  id: string
  description: string
  mode: 'pass' | 'reply'
  sample(rng: Rng): Sampled & { params?: P }
  goal(ctx: PatternContext, params: P): Goal
  first(ctx: PatternContext, params: P): FirstRule
  /** 2手目の前に出す指示文 */
  second(ctx: PatternContext, params: P): string
  instruction(ctx: PatternContext, params: P): string
  explanation(ctx: PatternContext, params: P, solved: Solved): string
  /** 型ごとの追加の不採用条件（正解の手順が決まった後に呼ぶ） */
  check?(ctx: PatternContext, params: P, solved: Solved): string | null
  /** forbid（既定）: 1手目の局面・2手目の局面に成りの選択が出ない */
  promotion?: 'forbid' | 'allow'
  /** 正解の1手目の最大数（既定 2） */
  maxFirst?: number
  /** 正解の手順の最大数（既定 6） */
  maxPaths?: number
}

const value = (state: BoardState, m: LegalMove): number => {
  const p = state.board[m.move.to.row][m.move.to.col]
  return p?.owner === 'gote' ? PIECE_VALUES[p.type] : 0
}

export function matchesFirst(state: BoardState, m: LegalMove, rule: FirstRule): boolean {
  if (rule.from && !(m.move.type === 'move' && samePos(m.move.from, rule.from))) return false
  if (rule.drop && !(m.move.type === 'drop' && m.move.piece === rule.drop)) return false
  if (rule.check && !isCheck(applyMove(state, m.move).board, 'gote')) return false
  return true
}

/** 最後の手 m（局面 state で指す）がゴールに届くか。gained は1手目までに取った価値 */
export function reachesGoal(goal: Goal, state: BoardState, m: LegalMove, gained: number): boolean {
  const target = state.board[m.move.to.row][m.move.to.col]
  switch (goal.kind) {
    case 'capture-at':
      return target?.owner === 'gote' && samePos(m.move.to, goal.pos)
    case 'capture-value': {
      if (!target || target.owner !== 'gote' || PIECE_VALUES[target.type] < goal.min) return false
      if (!goal.safe) return true
      const next = { ...applyMove(state, m.move), turn: 'gote' as const }
      return !legalMoves(next, 'gote').some((r) => samePos(r.move.to, m.move.to))
    }
    case 'gain':
      return gained + value(state, m) >= goal.min
  }
}

/** ゴールに1手で届く手があるか（あれば2手の問題にならない） */
function reachableInOne(goal: Goal, state: BoardState): boolean {
  const moves = legalMoves(state, 'sente')
  if (goal.kind === 'gain') return moves.some((m) => value(state, m) >= goal.min)
  return moves.some((m) => reachesGoal(goal, state, m, 0))
}

const asSente = (s: BoardState): BoardState => ({ ...s, turn: 'sente' })
const asGote = (s: BoardState): BoardState => ({ ...s, turn: 'gote' })

export interface Solved {
  paths: Step[][]
  firsts: LegalMove[]
  /** reply のとき、正解の1手目それぞれに対する相手の応手（pass なら空） */
  replies: LegalMove[]
  /** 正解の1手目の後の局面（2手目の局面。reply なら相手の応手の後） */
  seconds: BoardState[]
}

export function solve<P extends Params>(spec: SeqSpec<P>, ctx: PatternContext, p: P): Solved {
  const goal = spec.goal(ctx, p)
  const rule = spec.first(ctx, p)
  const text = spec.second(ctx, p)
  const paths: Step[][] = []
  const firsts: LegalMove[] = []
  const seconds: BoardState[] = []
  const replies: LegalMove[] = []
  const candidates = ctx.legal
    .filter((m) => matchesFirst(ctx.state, m, rule))
    .sort((a, b) => a.sfen.localeCompare(b.sfen))
  for (const m1 of candidates) {
    const gained = value(ctx.state, m1)
    const s1 = applyMove(ctx.state, m1.move)
    if (spec.mode === 'pass') {
      const s2 = asSente(s1)
      const goals = legalMoves(s2, 'sente').filter((m2) => reachesGoal(goal, s2, m2, gained))
      if (goals.length === 0) continue
      firsts.push(m1)
      seconds.push(s2)
      for (const m2 of goals) paths.push([m1.sfen, 'pass', { move: m2.sfen, instruction: text }])
      continue
    }
    // reply: 1手目でねらいが生まれ（相手が何もしなければゴールに届く）、
    // 相手のどの応手にも、ゴールに届く2手目がある
    const threat = asSente(s1)
    if (!legalMoves(threat, 'sente').some((m2) => reachesGoal(goal, threat, m2, gained))) continue
    const answers = legalMoves(asGote(s1), 'gote')
    if (answers.length === 0) continue
    let best: { reply: LegalMove; state: BoardState; goals: LegalMove[]; score: number } | null =
      null
    let ok = true
    for (const reply of answers.sort((a, b) => a.sfen.localeCompare(b.sfen))) {
      const s2 = asSente(applyMove(asGote(s1), reply.move))
      const goals = legalMoves(s2, 'sente').filter((m2) => reachesGoal(goal, s2, m2, gained))
      if (goals.length === 0) {
        ok = false
        break
      }
      // 相手は、こちらが取れる駒の価値がいちばん小さくなる応手を選ぶ（同じなら正解の手が少ない方）
      const score = Math.max(...goals.map((g) => value(s2, g))) * 100 + goals.length
      if (!best || score < best.score) best = { reply, state: s2, goals, score }
    }
    if (!ok || !best) continue
    firsts.push(m1)
    replies.push(best.reply)
    seconds.push(best.state)
    for (const m2 of best.goals) {
      paths.push([m1.sfen, best.reply.sfen, { move: m2.sfen, instruction: text }])
    }
  }
  return { paths, firsts, replies, seconds }
}

export function seqPattern<P extends Params>(spec: SeqSpec<P>): Pattern {
  const asP = (params: Params) => params as P
  return {
    id: spec.id,
    description: spec.description,
    sample: spec.sample,
    reject: (ctx, params) => {
      const p = asP(params)
      const forbid = (spec.promotion ?? 'forbid') === 'forbid'
      if (forbid && ctx.legal.some(isPromotion))
        return '成る/成らないの選択が出る（まだ習っていない）'
      if (reachableInOne(spec.goal(ctx, p), ctx.state)) return '1手でゴールに届いてしまう'
      const solved = solve(spec, ctx, p)
      const { paths, firsts, seconds } = solved
      if (firsts.length === 0) return '2手でゴールに届く手順がない'
      if (firsts.length === ctx.legal.length) return '1手目に間違えようがない'
      if (firsts.length > (spec.maxFirst ?? 2)) return '正解の1手目が多すぎる'
      if (paths.length > (spec.maxPaths ?? 6)) return '正解の手順が多すぎる'
      if (forbid && seconds.some((s) => legalMoves(s, 'sente').some(isPromotion))) {
        return '2手目で成る/成らないの選択が出る'
      }
      // 2手目に間違える手がある
      for (const s of seconds) {
        const goals = legalMoves(s, 'sente').filter((m) =>
          paths.some((path) => (path[2] as { move: string }).move === m.sfen),
        )
        if (goals.length === legalMoves(s, 'sente').length) return '2手目に間違えようがない'
      }
      return spec.check?.(ctx, p, solved) ?? null
    },
    solve: (ctx, params) => solve(spec, ctx, asP(params)).paths,
    instruction: (ctx, params) => spec.instruction(ctx, asP(params)),
    explanation: (ctx, params) => spec.explanation(ctx, asP(params), solve(spec, ctx, asP(params))),
    meta: (ctx, params): SeqMeta => ({
      kind: 'seq',
      mode: spec.mode,
      goal: spec.goal(ctx, asP(params)),
      first: spec.first(ctx, asP(params)),
    }),
    marks: (ctx, params) => {
      const { firsts } = solve(spec, ctx, asP(params))
      const goal = spec.goal(ctx, asP(params))
      return {
        from: firsts.flatMap((m) => (m.move.type === 'move' ? [m.move.from] : [])),
        to: firsts.map((m) => m.move.to),
        targets: goal.kind === 'capture-at' ? [goal.pos] : [],
      }
    },
  }
}

/** 詰みかどうか（1手詰めの型と同じ判定） */
export function matesAfter(state: BoardState, m: LegalMove): boolean {
  const next = applyMove(state, m.move)
  return isCheck(next.board, 'gote') && isCheckmate(next, 'gote')
}

/** 取った駒の価値（後手の駒なら） */
export function captureValue(state: BoardState, m: LegalMove): number {
  return value(state, m)
}

/** 自分が2手続けて指したとき（相手は待つ）に取れる駒の価値の合計の最大 */
export function bestGain(state: BoardState): number {
  let best = 0
  for (const m1 of legalMoves(state, 'sente')) {
    const v1 = value(state, m1)
    const s2 = asSente(applyMove(state, m1.move))
    for (const m2 of legalMoves(s2, 'sente')) best = Math.max(best, v1 + value(s2, m2))
  }
  return best
}
