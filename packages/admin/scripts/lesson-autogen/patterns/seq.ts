/**
 * 2手の問題の型（最小コースの各レッスンの終盤）
 *
 * moveTree の形式（docs/designs/lesson-multimove.md）: [自分, 相手, { move: 自分, instruction }]
 * 自分 → 相手の応手（アプリが自動で指す）→ 自分。相手が「パス」する問題は作らない（実際の将棋にない動きなので）。
 *
 * 正解は手で書かず、読みで決める:
 *   - 1手目: 条件（first）を満たし、ねらいが生まれ（相手が何もしなければゴールに届く）、
 *            相手が「どう応じても」2手目でゴールに届く手すべて
 *   - 相手の応手: 浅い読みで相手にとっていちばん良い手（replyScore。駒を逃がす・取り返す・王手を防ぐ…）。
 *            同じくらい良い手がいくつあっても、どの応手の後にもゴールに届くことは上で確かめてある
 *   - 2手目: 応手の後、ゴールに届く手すべて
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
  goal: Goal
  first: FirstRule
}

/** 相手の応手と、その前後の局面（2手目の指示文を作るのに使う） */
export interface ReplyInfo {
  /** 自分の1手目の後（相手の手番） */
  before: BoardState
  reply: LegalMove
  /** 相手の応手の後（自分の手番） */
  after: BoardState
}

type Params = Record<string, unknown>

export interface SeqSpec<P extends Params = Params> {
  id: string
  description: string
  sample(rng: Rng): Sampled & { params?: P }
  goal(ctx: PatternContext, params: P): Goal
  first(ctx: PatternContext, params: P): FirstRule
  /** 2手目の前に出す指示文（相手の応手を受けて、いまの様子を伝える） */
  second(ctx: PatternContext, params: P, info: ReplyInfo): string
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

/** 最後の手 m（局面 state で指す）がゴールに届くか */
export function reachesGoal(goal: Goal, state: BoardState, m: LegalMove): boolean {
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
  }
}

/** ゴールに1手で届く手があるか（あれば2手の問題にならない） */
function reachableInOne(goal: Goal, state: BoardState): boolean {
  return legalMoves(state, 'sente').some((m) => reachesGoal(goal, state, m))
}

const asSente = (s: BoardState): BoardState => ({ ...s, turn: 'sente' })
const asGote = (s: BoardState): BoardState => ({ ...s, turn: 'gote' })

export interface Solved {
  paths: Step[][]
  firsts: LegalMove[]
  /** 正解の1手目それぞれに対する相手の応手 */
  replies: LegalMove[]
  /** 正解の1手目の後、相手の応手の後の局面（2手目の局面） */
  seconds: BoardState[]
  /** 相手の応手の点（replyScore。負ならこちらの得） */
  scores: number[]
}

/** 詰ませられるときの点（どんな駒得よりも大きい） */
const MATE_SCORE = 1000

/** 動かす（打つ）駒の種類 */
export function moverType(state: BoardState, m: LegalMove): PieceType | undefined {
  if (m.move.type === 'drop') return m.move.piece
  return state.board[m.move.from.row][m.move.from.col]?.type
}

/**
 * 自分の手番の局面で、次の1手で得られるいちばん大きい得（浅い読み）
 *   - 詰ませられる: MATE_SCORE
 *   - 駒を取る: 取った駒の価値。取り返されるなら、取った自分の駒の価値を引く
 */
export function bestNextGain(state: BoardState): number {
  let best = 0
  for (const m of legalMoves(state, 'sente')) {
    if (matesAfter(state, m)) return MATE_SCORE
    const gain = value(state, m)
    if (gain === 0) continue
    const next = asGote(applyMove(state, m.move))
    const lost = legalMoves(next, 'gote').some((r) => samePos(r.move.to, m.move.to))
      ? PIECE_VALUES[moverType(state, m) ?? 'fu']
      : 0
    best = Math.max(best, gain - lost)
  }
  return best
}

/**
 * 相手の応手の点（相手から見て。大きいほど相手に良い）:
 * 応手で取った自分の駒の価値 − その後に自分が次の1手で得られるいちばん大きい得
 */
export function replyScore(before: BoardState, reply: LegalMove): number {
  const target = before.board[reply.move.to.row][reply.move.to.col]
  const taken = target?.owner === 'sente' ? PIECE_VALUES[target.type] : 0
  return taken - bestNextGain(asSente(applyMove(asGote(before), reply.move)))
}

export function solve<P extends Params>(spec: SeqSpec<P>, ctx: PatternContext, p: P): Solved {
  const goal = spec.goal(ctx, p)
  const rule = spec.first(ctx, p)
  const paths: Step[][] = []
  const firsts: LegalMove[] = []
  const seconds: BoardState[] = []
  const replies: LegalMove[] = []
  const scores: number[] = []
  const candidates = ctx.legal
    .filter((m) => matchesFirst(ctx.state, m, rule))
    .sort((a, b) => a.sfen.localeCompare(b.sfen))
  for (const m1 of candidates) {
    const s1 = applyMove(ctx.state, m1.move)
    // 1手目でねらいが生まれ（相手が何もしなければゴールに届く）、
    // 相手のどの応手にも、ゴールに届く2手目がある
    const threat = asSente(s1)
    if (!legalMoves(threat, 'sente').some((m2) => reachesGoal(goal, threat, m2))) continue
    const answers = legalMoves(asGote(s1), 'gote')
    if (answers.length === 0) continue
    let best: {
      reply: LegalMove
      state: BoardState
      goals: LegalMove[]
      score: number
      exposed: number
    } | null = null
    let ok = true
    for (const reply of answers.sort((a, b) => a.sfen.localeCompare(b.sfen))) {
      const s2 = asSente(applyMove(asGote(s1), reply.move))
      const goals = legalMoves(s2, 'sente').filter((m2) => reachesGoal(goal, s2, m2))
      if (goals.length === 0) {
        ok = false
        break
      }
      // 相手は浅い読みでいちばん良い応手を選ぶ。同じ点なら、こちらが取れる駒の数が少ない方
      // （逃げた駒をわざわざ取られる所に置かない）、さらに同じなら正解の手が少ない方、手の文字の順
      const score = replyScore(s1, reply)
      const exposed = legalMoves(s2, 'sente').filter((m) => value(s2, m) > 0).length
      const better =
        !best ||
        score > best.score ||
        (score === best.score &&
          (exposed < best.exposed ||
            (exposed === best.exposed && goals.length < best.goals.length)))
      if (better) best = { reply, state: s2, goals, score, exposed }
    }
    if (!ok || !best) continue
    firsts.push(m1)
    replies.push(best.reply)
    seconds.push(best.state)
    scores.push(best.score)
    const text = spec.second(ctx, p, { before: s1, reply: best.reply, after: best.state })
    for (const m2 of best.goals) {
      paths.push([m1.sfen, best.reply.sfen, { move: m2.sfen, instruction: text }])
    }
  }
  return { paths, firsts, replies, seconds, scores }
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
      // 相手がいちばん良く応じても、こちらが得をする（取られた駒より取る駒の方が大きい）
      if (solved.scores.some((x) => x >= 0))
        return '相手がいちばん良く応じると、こちらが得にならない'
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
