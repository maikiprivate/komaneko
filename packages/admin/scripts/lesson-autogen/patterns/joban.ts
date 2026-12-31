/**
 * 序盤の次の一手の型（コース「序盤と作戦」。駒塾 入門 第4章）
 *
 * 局面は、平手の初期配置から実際に指して作る（駒を置いて作らない）。
 *   先手: 型で決めた手（定跡の手順）を順に指す。途中に、関係のない自然な手（extras）をいくつかはさんでよい
 *   後手: 先手の手のあとに1手ずつ。決まった応手（reply。▲２四歩に△同歩など）がなければ、
 *         ふつうの序盤の手（gote の計画）から1つ選ぶ。計画の中の手は順に指す（８四歩 → ８五歩）
 * 手順はすべて合法手で、途中で王手がかからないことを確かめる。
 *
 * 正解は合法手から計算する（手で書かない）:
 *   kakumichi: 指したあと、自分の角の動ける先がいちばん増える歩の手（増えないなら不採用）
 *   hishasaki: 自分の飛車の前にいる、同じ筋の歩をまっすぐ1つ進める手
 *   ou-away:   玉を動かして、自分の飛車からいちばん遠くなる手（今より遠くならないなら不採用）
 *   plan:      定跡の次の1手（棒銀の手順）。型で決めた手だけ
 * どの型も「型で決めた次の手（定跡の手）」が正解の中にあることを確かめる。正解の手は駒を損しない（minGain）。
 *
 * テスト（jobanSakusen.test.ts）は、同じ決め方をアプリ側のルールで書き直して確かめ（appCheck.ts の BY_META の opening）、
 * 棒銀の手順は、テストに別に書いた棋譜（▲２六歩 …）と同じかも確かめる。
 */

import { getPossibleMoves } from '../../../src/lib/shogi/moveGenerator'
import { applyMove } from '../../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../../src/lib/shogi/rules'
import { parseSfen } from '../../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Player, Position } from '../../../src/lib/shogi/types'
import { type Placement, legalMoves } from '../board'
import type { LegalMove, Pattern, PatternContext, Sampled, Step } from '../generator'
import { moveGain } from '../material'
import type { Rng } from '../rng'

/** 平手の初期配置 */
export const INITIAL_SFEN = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1'

const withTurn = (s: BoardState, turn: Player): BoardState => ({ ...s, turn })

/**
 * 局面 start から、手 moves を先手・後手の順に交互に指す。指せない手や王手がかかる手があれば null。
 * firstPlayer は1手目を指す側
 */
export function playLine(
  moves: string[],
  start: string = INITIAL_SFEN,
  firstPlayer: Player = 'sente',
): BoardState | null {
  let s = parseSfen(start)
  for (const [i, mv] of moves.entries()) {
    const player: Player = (i % 2 === 0) === (firstPlayer === 'sente') ? 'sente' : 'gote'
    const m = legalMoves(withTurn(s, player), player).find((x) => x.sfen === mv)
    if (!m) return null
    s = applyMove(withTurn(s, player), m.move)
    if (isCheck(s.board, 'sente') || isCheck(s.board, 'gote')) return null
  }
  return withTurn(s, 'sente')
}

export function placementsOf(state: BoardState): Placement[] {
  const result: Placement[] = []
  state.board.forEach((row, r) =>
    row.forEach((p, c) => {
      if (p) result.push({ type: p.type, owner: p.owner, pos: { row: r, col: c } })
    }),
  )
  return result
}

// =============================================================================
// 手順の作り方
// =============================================================================

/** 先手の1手と、その応手（決まっていれば） */
export interface PlanMove {
  move: string
  /** 相手の決まった応手（なければ、相手はふつうの序盤の手を指す） */
  reply?: string
}

export interface LineSpec {
  /** 先手が指す手（この順。問題の局面までに指す手） */
  sente: PlanMove[]
  /** 先手がはさんでよい、関係のない自然な手（いくつか選び、決まった応手のある手より前に入れる） */
  extras?: string[]
  /** はさむ手の数の最大（既定 2） */
  maxExtras?: number
  /** 相手のふつうの序盤の手（計画ごと。計画の中は順に指す） */
  gote: string[][]
  /** 相手が必ず指す手（相手のふつうの手の番が足りるとき、はじめの3回のうちに指す） */
  goteMust?: string[]
}

/** 手順を1つ作る（先手・後手の交互。最後は後手の手で、問題の局面は先手番） */
export function sampleLine(spec: LineSpec, rng: Rng): string[] {
  const forcedFrom = spec.sente.findIndex((p) => p.reply !== undefined)
  const head = forcedFrom < 0 ? spec.sente.length : forcedFrom
  const sente = [...spec.sente]
  // 関係のない手を、決まった応手のある手より前の好きな所にはさむ
  const pool = [...(spec.extras ?? [])]
  const nExtras = Math.min(pool.length, rng.int(0, spec.maxExtras ?? 2))
  let limit = head
  for (let i = 0; i < nExtras; i++) {
    const extra = pool.splice(rng.int(0, pool.length - 1), 1)[0]
    sente.splice(rng.int(0, limit), 0, { move: extra })
    limit++
  }
  // 相手のふつうの手の番
  const freeSlots = sente.filter((p) => p.reply === undefined).length
  const must = [...(spec.goteMust ?? [])]
  const mustAt = new Map<number, string>()
  if (freeSlots >= must.length) {
    const slots = Array.from({ length: Math.min(freeSlots, Math.max(3, must.length)) }, (_, i) => i)
    for (const m of must) mustAt.set(slots.splice(rng.int(0, slots.length - 1), 1)[0], m)
  }
  const plans = spec.gote.map((p) => p.filter((m) => !must.includes(m))).filter((p) => p.length)
  const line: string[] = []
  let free = 0
  for (const p of sente) {
    line.push(p.move)
    if (p.reply !== undefined) {
      line.push(p.reply)
      continue
    }
    const forced = mustAt.get(free++)
    if (forced) {
      line.push(forced)
      continue
    }
    const open = plans.filter((x) => x.length > 0)
    if (open.length === 0) throw new Error('相手の手が足りない')
    line.push(rng.pick(open).shift() as string)
  }
  return line
}

/** 手順を作って指し、問題の局面にする（指せない手順は作り直す） */
export function sampleLinePosition(spec: LineSpec, rng: Rng): Sampled {
  for (let i = 0; i < 100; i++) {
    const line = sampleLine(spec, rng)
    const s = playLine(line)
    if (!s) continue
    return {
      placements: placementsOf(s),
      subject: { row: 8, col: 4 },
      hand: { ...s.capturedPieces.sente },
      goteHand: { ...s.capturedPieces.gote },
      params: { line },
    }
  }
  throw new Error('指せる手順が作れなかった')
}

// =============================================================================
// 正解の決め方
// =============================================================================

export type OpeningRule = 'kakumichi' | 'hishasaki' | 'ou-away' | 'plan'

function find(state: BoardState, type: PieceType): Position | null {
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (p && p.owner === 'sente' && p.type === type) return { row, col }
    }
  }
  return null
}

const reachCount = (s: BoardState, at: Position | null) => {
  if (!at) return 0
  const piece = s.board[at.row][at.col]
  return piece ? getPossibleMoves(s.board, at, piece).length : 0
}
const dist = (a: Position, b: Position) =>
  Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col))
const pieceOf = (s: BoardState, m: LegalMove) =>
  m.move.type === 'move' ? s.board[m.move.from.row][m.move.from.col]?.type : m.move.piece

/** 規則どおりの手（合法手から計算する） */
export function ruleMoves(rule: OpeningRule, ctx: PatternContext, plan: string[]): LegalMove[] {
  const { state, legal } = ctx
  const moves = legal.filter((m) => m.move.type === 'move')
  switch (rule) {
    case 'kakumichi': {
      const before = reachCount(state, find(state, 'kaku'))
      const gains = moves.map((m) => {
        if (pieceOf(state, m) !== 'fu') return 0
        const next = applyMove(state, m.move)
        return reachCount(next, find(next, 'kaku')) - before
      })
      const best = Math.max(0, ...gains)
      return best > 0 ? moves.filter((_, i) => gains[i] === best) : []
    }
    case 'hishasaki': {
      const hi = find(state, 'hi')
      if (!hi) return []
      return moves.filter(
        (m) =>
          m.move.type === 'move' &&
          pieceOf(state, m) === 'fu' &&
          m.move.from.col === hi.col &&
          m.move.from.row < hi.row &&
          m.move.to.col === hi.col,
      )
    }
    case 'ou-away': {
      const hi = find(state, 'hi')
      const ou = find(state, 'ou')
      if (!hi || !ou) return []
      const kingMoves = moves.filter((m) => pieceOf(state, m) === 'ou')
      const ds = kingMoves.map((m) => dist(m.move.to, hi))
      const best = Math.max(...ds)
      return best > dist(ou, hi) ? kingMoves.filter((_, i) => ds[i] === best) : []
    }
    case 'plan':
      return legal.filter((m) => plan.includes(m.sfen))
  }
}

// =============================================================================
// 型
// =============================================================================

export interface OpeningSpec {
  /** 型 ID */
  id: string
  description: string
  line: LineSpec
  rule: OpeningRule
  /** 型で決めた次の手（定跡の手）。正解の中にあること（どれか1つ。歩の位置で変わるときは並べる） */
  next: string | string[]
  /** 正解の手の数の最大（既定 1） */
  maxAnswers?: number
  /** 正解の手の駒の損得の下限（既定 0 = 駒を損しない） */
  minGain?: number
  instruction: string
  explanation: string
  /** 棒銀の手順の何手目か（テストが棋譜とくらべる） */
  step?: number
}

/** 序盤の次の一手の型のメタ情報（テストがアプリ側のルールで確かめるため） */
export interface OpeningMeta {
  kind: 'opening'
  rule: OpeningRule
  /** 型で決めた次の手（どれか1つが正解の中にある） */
  next: string[]
  /** 初期配置からの手順（先手・後手の交互） */
  line: string[]
  minGain: number
  /** 棒銀の手順の何手目か */
  step?: number
}

interface Params {
  line: string[]
  answers?: string[]
}

/**
 * 先手がただで取れる相手の駒があるか（取っても取り返されないか、取り合いで歩1枚分以上得をする）。
 * 序盤の局面で相手の駒がただで取れると、経験者は定跡の手よりその駒を取る（例: 後手が３四歩より先に４四歩を突くと、
 * ２二の角が４四を守れず、▲４四角で歩がただで取れる）。正解の手（answers）と、正解の手が取る駒を取る手は数えない
 */
export function freeCaptureIssue(state: BoardState, answers: readonly string[]): string | null {
  const s = { ...state, turn: 'sente' as const }
  const moves = legalMoves(s, 'sente')
  // 正解の手が取る駒（棒銀の ▲同銀 など）は、ほかの駒で取っても同じなので数えない
  const answerTo = moves.filter((m) => answers.includes(m.sfen)).map((m) => m.move.to)
  for (const m of moves) {
    if (answers.includes(m.sfen)) continue
    if (answerTo.some((t) => t.row === m.move.to.row && t.col === m.move.to.col)) continue
    if (s.board[m.move.to.row][m.move.to.col]?.owner !== 'gote') continue
    if (moveGain(s, m) >= 1) return `ただで取れる相手の駒がある（${m.sfen}）`
  }
  return null
}

export function openingPattern(spec: OpeningSpec): Pattern {
  const minGain = spec.minGain ?? 0
  const nexts = typeof spec.next === 'string' ? [spec.next] : spec.next
  const answersOf = (raw: Record<string, unknown>) => (raw as unknown as Params).answers ?? []
  return {
    id: spec.id,
    description: spec.description,
    sample: (rng) => sampleLinePosition(spec.line, rng),
    reject: (ctx, raw) => {
      const params = raw as unknown as Params
      if (isCheck(ctx.state.board, 'sente')) return '王手がかかっている'
      const answers = ruleMoves(spec.rule, ctx, nexts)
      if (answers.length === 0) return '規則どおりの手がない'
      if (!answers.some((m) => nexts.includes(m.sfen))) return '定跡の手が規則どおりの手にない'
      if (answers.length > (spec.maxAnswers ?? 1)) return '規則どおりの手が多すぎる'
      if (answers.some((m) => moveGain(ctx.state, m) < minGain)) return '正解の手で駒を損する'
      params.answers = answers.map((m) => m.sfen)
      return null
    },
    solve: (_ctx, raw): Step[][] => answersOf(raw).map((m) => [m]),
    // 問題の確かめ: ただで取れる相手の駒がない局面だけを使う
    soundCheck: (ctx, raw) => freeCaptureIssue(ctx.state, answersOf(raw)),
    instruction: () => spec.instruction,
    explanation: () => spec.explanation,
    meta: (_ctx, raw): OpeningMeta => ({
      kind: 'opening',
      rule: spec.rule,
      next: nexts,
      line: (raw as unknown as Params).line,
      minGain,
      ...(spec.step !== undefined && { step: spec.step }),
    }),
  }
}

/** 同じ型 ID の型のどれか1つで作る（囲いの問題で、相手の陣形を変えて局面を増やすため） */
export function oneOf(patterns: Pattern[]): Pattern {
  const [first] = patterns
  if (!first || patterns.some((p) => p.id !== first.id))
    throw new Error('oneOf: 型 ID がそろわない')
  type Raw = Record<string, unknown>
  const pick = (raw: Raw) => patterns[raw.variant as number]
  return {
    ...first,
    sample: (rng) => {
      const variant = rng.int(0, patterns.length - 1)
      const s = patterns[variant].sample(rng)
      return { ...s, params: { ...(s.params ?? {}), variant } }
    },
    reject: (ctx, raw) => pick(raw).reject(ctx, raw),
    ...(first.soundCheck && {
      soundCheck: (ctx: PatternContext, raw: Raw, tree: Step[][]) =>
        pick(raw).soundCheck?.(ctx, raw, tree) ?? null,
    }),
    solve: (ctx, raw) => pick(raw).solve(ctx, raw),
    instruction: (ctx, raw) => pick(raw).instruction(ctx, raw),
    explanation: (ctx, raw, tree) => pick(raw).explanation(ctx, raw, tree),
    ...(first.marks && {
      marks: (ctx: PatternContext, raw: Raw, tree: Step[][]) =>
        pick(raw).marks?.(ctx, raw, tree) ?? { from: [], to: [], targets: [] },
    }),
    ...(first.meta && { meta: (ctx: PatternContext, raw: Raw) => pick(raw).meta?.(ctx, raw) }),
    ...(first.signature && {
      signature: (ctx: PatternContext, raw: Raw) => pick(raw).signature?.(ctx, raw) ?? ctx.sfen,
    }),
  }
}
