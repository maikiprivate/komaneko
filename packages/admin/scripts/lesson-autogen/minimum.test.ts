/**
 * 最小コース「駒の動かし方」の自動生成のテスト
 *
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - アプリの判定: レッスン画面と同じ関数（convertProblem / sequence）で問題を進め、
 *   アプリの盤面で指せる手をすべて試して、正解になる手が「指示文どおりの手」とちょうど一致するか。
 *   2手の問題（自分→相手の応手→自分）は、相手の応手が相手にいちばん良い手かと、応手の後の局面でも同じことを確かめる。
 *   「指示文どおりの手」は生成とは別に、アプリ側のルール（app/lib/shogi の合法手・王手・詰み）で決める
 * - 多数のシードで壊れた問題が出ないか
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { SequenceMove, SequenceProblem } from '../../../app/mocks/lessonData'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import { applyMove } from '../../src/lib/shogi/moveGenerator'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Position } from '../../src/lib/shogi/types'
import {
  appGetAllLegalMoves,
  appGetDropPositions,
  appGetPossibleMoves,
  appGetPromotionOptions,
  appIsCheck,
  appIsCheckmate,
  appIsDropPawnMate,
  appMakeDrop,
  appMakeMove,
  appParseSfen,
  appPieceValues,
  movesMatch,
  parseSfenMove,
} from './appLogic'
import {
  appConvertProblem,
  appGetStepInstruction,
  appIsSequenceComplete,
  appMatchPlayerMove,
  appPickOpponentStep,
} from './appSequence'
import {
  type GeneratedLesson,
  type GeneratedProblem,
  type LessonFullExport,
  generateCourse,
  stepMove,
} from './generator'
import { MATE3_SOURCES, deriveMate1, matingMoves } from './patterns/mate'
import { minimumCourse } from './patterns/minimum'
import type { FirstRule, Goal, SeqMeta } from './patterns/seq'
import { createRng } from './rng'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(minimumCourse, createRng(seed), EXPORTED_AT)

/** 生成を1シード1回にする（同じシードを何度も使うテストがあるため） */
const cache = new Map<number, ReturnType<typeof generate>>()
const generated = (seed: number) => {
  const hit = cache.get(seed)
  if (hit) return hit
  const g = generate(seed)
  cache.set(seed, g)
  return g
}

// =============================================================================
// アプリの操作をまねる
// =============================================================================

/** アプリの盤面で先手が指せる手をすべて列挙する（駒を動かす手＋持ち駒を打つ手） */
function allUiMoves(state: BoardState): SequenceMove[] {
  const moves: SequenceMove[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      if (!piece || piece.owner !== 'sente') continue
      const from = { row, col }
      for (const to of appGetPossibleMoves(state.board, from, piece)) {
        for (const promote of appGetPromotionOptions(piece.type, from, to, 'sente')) {
          moves.push({ type: 'move', from, to, ...(promote && { promote: true }) })
        }
      }
    }
  }
  for (const [piece, n] of Object.entries(state.capturedPieces.sente)) {
    if (!n) continue
    for (const to of appGetDropPositions(state.board, piece as PieceType, 'sente')) {
      moves.push({ type: 'drop', piece: piece as PieceType, to })
    }
  }
  return moves
}

/** アプリの盤面で手を指す（レッスン画面と同じ makeMove / makeDrop） */
function appApply(
  state: BoardState,
  move: SequenceMove,
  player: 'sente' | 'gote' = 'sente',
): BoardState {
  if (move.type === 'drop' && move.piece) return appMakeDrop(state, move.piece, move.to, player)
  if (move.type === 'move' && move.from) {
    return appMakeMove(state, move.from, move.to, move.promote ?? false)
  }
  throw new Error('不正な手')
}

const asTurn = (s: BoardState, turn: 'sente' | 'gote'): BoardState => ({ ...s, turn })

function toSequenceMove(m: {
  type: string
  from?: Position
  to: Position
  promote?: boolean
  piece?: PieceType
}): SequenceMove {
  return m.type === 'drop'
    ? { type: 'drop', to: m.to, piece: m.piece }
    : { type: 'move', from: m.from, to: m.to, ...(m.promote && { promote: true }) }
}

/** アプリのルールでの合法手 */
const appLegal = (state: BoardState, player: 'sente' | 'gote'): SequenceMove[] =>
  appGetAllLegalMoves(asTurn(state, player), player).map(toSequenceMove)

/** 生成した問題を、アプリが API から受け取る形にしてレッスン画面の問題に変換する */
function toAppProblem(p: GeneratedProblem): SequenceProblem {
  const problem = appConvertProblem({
    id: 'test',
    sfen: p.sfen,
    playerTurn: 'black',
    moveTree: JSON.parse(JSON.stringify(p.moveTree)),
    instruction: p.instruction,
    explanation: p.explanation,
  })
  if (!problem) throw new Error('アプリで問題に変換できない')
  return problem
}

// =============================================================================
// 指示文どおりの手か（生成とは別に、アプリ側のルールで決める）
// =============================================================================

interface Ctx {
  state: BoardState
  instruction: string
  legal: SequenceMove[]
}

const pieceOf = (s: BoardState, m: SequenceMove): PieceType | undefined =>
  m.type === 'drop' ? m.piece : m.from ? s.board[m.from.row][m.from.col]?.type : undefined
const capturedOf = (s: BoardState, m: SequenceMove) => {
  const p = m.type === 'move' ? s.board[m.to.row][m.to.col] : null
  return p?.owner === 'gote' ? p : null
}
const capturedValue = (s: BoardState, m: SequenceMove) => {
  const p = capturedOf(s, m)
  return p ? appPieceValues[p.type] : 0
}
const delta = (m: SequenceMove) =>
  m.from ? { dr: m.to.row - m.from.row, dc: m.to.col - m.from.col } : null
const samePos = (a: Position, b: Position) => a.row === b.row && a.col === b.col

/** 指した後、相手がそのマスの駒を取り返せるか */
function recapturable(s: BoardState, m: SequenceMove): boolean {
  return appLegal(appApply(s, m), 'gote').some((r) => samePos(r.to, m.to))
}

/** 指した後、その駒が相手の駒をねらっているか（次に取れるか） */
function attacksEnemyAfter(s: BoardState, m: SequenceMove): boolean {
  const next = appApply(s, m)
  const piece = next.board[m.to.row][m.to.col]
  if (!piece) return false
  return appGetPossibleMoves(next.board, m.to, piece).some(
    (p: Position) => next.board[p.row][p.col]?.owner === 'gote',
  )
}

/** 指示文の向き（「右斜め後ろ」「真後ろ」「右に」など）を、駒の動いた向きに直す */
function directionInInstruction(text: string): { dr: number; dc: number } {
  const dc = text.includes('右') ? 1 : text.includes('左') ? -1 : 0
  const dr = text.includes('後ろ') ? 1 : text.includes('前') ? -1 : 0
  return { dr, dc }
}

const movesPiece = (type: PieceType) => (m: SequenceMove, c: Ctx) => pieceOf(c.state, m) === type
const captures = (m: SequenceMove, c: Ctx) => capturedOf(c.state, m) !== null
const both =
  (...fs: ((m: SequenceMove, c: Ctx) => boolean)[]) =>
  (m: SequenceMove, c: Ctx) =>
    fs.every((f) => f(m, c))
const towardInstruction = (m: SequenceMove, c: Ctx) => {
  const d = delta(m)
  const want = directionInInstruction(c.instruction)
  return d !== null && d.dr === want.dr && d.dc === want.dc
}
const givesCheck = (m: SequenceMove, c: Ctx) => appIsCheck(appApply(c.state, m).board, 'gote')
const mates = (m: SequenceMove, c: Ctx) => {
  const next = appApply(c.state, m)
  return appIsCheck(next.board, 'gote') && appIsCheckmate(next, 'gote')
}

/** 型ごとの「指示文どおりの手」（合法手であることは別に確かめる） */
const INTENDED: Record<string, (m: SequenceMove, c: Ctx) => boolean> = {
  'fu-free': movesPiece('fu'),
  'fu-capture': both(movesPiece('fu'), captures),
  'fu-blocked': movesPiece('fu'),
  'kyo-free': movesPiece('kyo'),
  'kyo-capture': both(movesPiece('kyo'), captures),
  'kyo-which': both(movesPiece('kyo'), captures),
  'kei-free': movesPiece('kei'),
  'kei-jump': movesPiece('kei'),
  'kei-capture': both(movesPiece('kei'), captures),
  'gin-free': movesPiece('gin'),
  'gin-back': both(movesPiece('gin'), towardInstruction),
  'gin-capture': both(movesPiece('gin'), captures),
  'kin-free-basic': movesPiece('kin'),
  'kin-target': both(movesPiece('kin'), towardInstruction),
  'kin-capture': both(movesPiece('kin'), captures),
  'kin-vs-gin': captures,
  'kaku-free': movesPiece('kaku'),
  'kaku-capture': both(movesPiece('kaku'), captures),
  'kaku-blocked': both(movesPiece('kaku'), captures),
  'kaku-back': both(movesPiece('kaku'), captures),
  'hi-free': movesPiece('hi'),
  'hi-side': both(movesPiece('hi'), captures),
  'hi-blocked': both(movesPiece('hi'), captures),
  'hi-back': both(movesPiece('hi'), captures),
  'ou-free': movesPiece('ou'),
  'ou-safe': movesPiece('ou'),
  'ou-capture': both(movesPiece('ou'), captures),
  'take-to-hand': captures,
  'take-value': (m, c) => {
    const target = capturedOf(c.state, m)
    if (!target) return false
    const best = Math.max(
      ...c.legal.map((x) => capturedOf(c.state, x)).map((p) => (p ? appPieceValues[p.type] : 0)),
    )
    return appPieceValues[target.type] === best
  },
  'take-safe': (m, c) => {
    if (!captures(m, c) || pieceOf(c.state, m) !== 'kin') return false
    const next = appApply(c.state, m)
    return !appGetAllLegalMoves(next, 'gote').some(
      (r: { to: Position }) => r.to.row === m.to.row && r.to.col === m.to.col,
    )
  },
  'naru-fu': (m, c) => movesPiece('fu')(m, c) && m.promote === true,
  'naru-hi': (m, c) => movesPiece('hi')(m, c) && captures(m, c) && m.promote === true,
  'naru-gin-narazu': (m, c) => movesPiece('gin')(m, c) && m.to.row <= 2 && !m.promote,
  'naru-to': both(movesPiece('to'), towardInstruction),
  'utsu-free': (m) => m.type === 'drop' && m.piece === 'kin',
  'utsu-fu': (m, c) => m.type === 'drop' && m.piece === 'fu' && attacksEnemyAfter(c.state, m),
  'utsu-kei': (m, c) => m.type === 'drop' && m.piece === 'kei' && attacksEnemyAfter(c.state, m),
  'oute-give': givesCheck,
  'oute-escape': movesPiece('ou'),
  'oute-capture': captures,
  'oute-aigoma': (m) => m.type === 'drop',
  'nifu-all': (m) => m.type === 'drop' && m.piece === 'fu',
  'nifu-target': (m, c) => m.type === 'drop' && m.piece === 'fu' && attacksEnemyAfter(c.state, m),
  uchifuzume: (m, c) => m.type === 'drop' && givesCheck(m, c),
  ikidokoro: movesPiece('kei'),
  'ikidokoro-kyo': (m, c) => movesPiece('kyo')(m, c) && captures(m, c) && m.to.row === 0,
}

/** meta に書かれた問題の意図（1手の型）を、アプリのルールで判定する */
const BY_META: Record<string, (m: SequenceMove, c: Ctx, meta: Record<string, unknown>) => boolean> =
  {
    capture: captures,
    'best-capture': (m, c) =>
      captures(m, c) &&
      capturedValue(c.state, m) === Math.max(...c.legal.map((x) => capturedValue(c.state, x))),
    'safe-capture': (m, c) => captures(m, c) && !recapturable(c.state, m),
    'best-safe-capture': (m, c) => {
      if (!captures(m, c) || recapturable(c.state, m)) return false
      const safe = c.legal.filter((x) => captures(x, c) && !recapturable(c.state, x))
      return capturedValue(c.state, m) === Math.max(...safe.map((x) => capturedValue(c.state, x)))
    },
    'drop-aim': (m, c, meta) => {
      const piece = meta.piece as PieceType
      if (m.type !== 'drop' || m.piece !== piece) return false
      const next = appApply(c.state, m)
      const target = meta.target as Position
      const aims = appGetPossibleMoves(next.board, m.to, { type: piece, owner: 'sente' }).some(
        (p: Position) => samePos(p, target),
      )
      return aims && !recapturable(c.state, m)
    },
    mate: mates,
    // 取らずに進めて、進んだ駒が取られない
    'safe-move': (m, c, meta) =>
      pieceOf(c.state, m) === meta.piece && !captures(m, c) && !recapturable(c.state, m),
  }

// --- 2手の型（seq.ts）。ゴールと1手目の条件を、アプリのルールで読み直す ---

function firstOk(s: BoardState, m: SequenceMove, rule: FirstRule): boolean {
  if (rule.from && !(m.type === 'move' && m.from && samePos(m.from, rule.from))) return false
  if (rule.drop && !(m.type === 'drop' && m.piece === rule.drop)) return false
  if (rule.check && !appIsCheck(appApply(s, m).board, 'gote')) return false
  return true
}

function goalOk(goal: Goal, s: BoardState, m: SequenceMove): boolean {
  const target = capturedOf(s, m)
  switch (goal.kind) {
    case 'capture-at':
      return target !== null && samePos(m.to, goal.pos)
    case 'capture-value':
      if (!target || appPieceValues[target.type] < goal.min) return false
      return !goal.safe || !recapturable(s, m)
  }
}

/** 2手の問題の1手目として正しいか */
function seqFirstOk(meta: SeqMeta, s: BoardState, m: SequenceMove): boolean {
  if (!firstOk(s, m, meta.first)) return false
  const s1 = appApply(s, m)
  const reach = (s2: BoardState) =>
    appLegal(s2, 'sente').some((m2) => goalOk(meta.goal, asTurn(s2, 'sente'), m2))
  // 相手が何もしなければゴールに届く（ねらいがある）
  if (!reach(asTurn(s1, 'sente'))) return false
  // 相手がどう応じても、ゴールに届く
  const replies = appLegal(s1, 'gote')
  return replies.length > 0 && replies.every((r) => reach(appApply(asTurn(s1, 'gote'), r, 'gote')))
}

// --- 駒の損得（material.ts と同じ読みを、アプリのルールで書き直したもの） ---

type Side = 'sente' | 'gote'
const otherSide = (p: Side): Side => (p === 'sente' ? 'gote' : 'sente')
const MATE_GAIN = 1000
const EXCHANGE_PLIES = 4

/** player の手 m で取る相手の駒の価値 */
function takenBy(s: BoardState, m: SequenceMove, player: Side): number {
  const p = m.type === 'move' ? s.board[m.to.row][m.to.col] : null
  return p && p.owner !== player ? appPieceValues[p.type] : 0
}

/** player が取る手だけを続けたときの、いちばん大きい得（取らずにやめれば 0） */
function appExchange(s: BoardState, player: Side, depth = EXCHANGE_PLIES): number {
  if (depth <= 0) return 0
  let best = 0
  for (const m of appLegal(s, player)) {
    const v = takenBy(s, m, player)
    if (v <= best) continue
    const next = appApply(asTurn(s, player), m, player)
    best = Math.max(best, v - appExchange(next, otherSide(player), depth - 1))
  }
  return best
}

/** player の1手 m の点（詰ませる手は MATE_GAIN） */
function appMoveGain(s: BoardState, m: SequenceMove, player: Side = 'sente'): number {
  const next = appApply(asTurn(s, player), m, player)
  const enemy = otherSide(player)
  if (appIsCheck(next.board, enemy) && appIsCheckmate(asTurn(next, enemy), enemy)) return MATE_GAIN
  return takenBy(s, m, player) - appExchange(next, enemy)
}

function appBestMoveGain(s: BoardState): number {
  const gains = appLegal(s, 'sente').map((m) => appMoveGain(s, m))
  return gains.length > 0 ? Math.max(...gains) : 0
}

/** 相手の応手 r の点（相手から見て）: 応手で取った駒の価値 − その後の先手のいちばん良い1手の点 */
function appReplyGain(s1: BoardState, r: SequenceMove): number {
  const s2 = asTurn(appApply(asTurn(s1, 'gote'), r, 'gote'), 'sente')
  return takenBy(s1, r, 'gote') - appBestMoveGain(s2)
}

/** 2手の問題の1手目の点: 取った駒の価値 − 相手のいちばん良い応手の点 */
function appSeqGain(s: BoardState, m1: SequenceMove): number {
  const s1 = appApply(s, m1)
  const replies = appLegal(s1, 'gote')
  const worst = replies.length > 0 ? Math.max(...replies.map((r) => appReplyGain(s1, r))) : 0
  return takenBy(s, m1, 'sente') - worst
}

/** 1手目 m1 の点が bound 以下か（点を bound 以下にする応手が1つあればよい） */
function appSeqGainAtMost(s: BoardState, m1: SequenceMove, bound: number): boolean {
  const s1 = appApply(s, m1)
  const taken = takenBy(s, m1, 'sente')
  const replies = appLegal(s1, 'gote')
  if (replies.length === 0) return taken <= bound
  return replies.some((r) => {
    const s2 = asTurn(appApply(asTurn(s1, 'gote'), r, 'gote'), 'sente')
    const need = bound - taken + takenBy(s1, r, 'gote')
    return appLegal(s2, 'sente').every((m2) => appMoveGain(s2, m2) <= need)
  })
}

/** 成るか成らないかだけがちがう手 */
const sameSquares = (a: SequenceMove, b: SequenceMove) =>
  a.type === b.type &&
  samePos(a.to, b.to) &&
  (a.type === 'drop' ? a.piece === b.piece : !!a.from && !!b.from && samePos(a.from, b.from))

/**
 * 駒の損得: 正解の手（good）がどれも1以上得で、ほかのどの手（成る・成らないだけちがう手を除く）より
 * 歩1枚分以上得か。gain は手の点、atMost(m, bound) は「m の点が bound 以下」
 */
function materialErrors(
  label: string,
  legal: SequenceMove[],
  isGood: (m: SequenceMove) => boolean,
  gain: (m: SequenceMove) => number,
  atMost: (m: SequenceMove, bound: number) => boolean,
): string[] {
  const good = legal.filter(isGood)
  if (good.length === 0) return [`${label}: 正解の手がない`]
  const low = Math.min(...good.map(gain))
  if (low < 1) return [`${label}: 正解の手の駒の損得が ${low}（得にならない）`]
  return legal
    .filter((m) => !isGood(m) && !good.some((g) => sameSquares(g, m)))
    .filter((m) => !atMost(m, low - 1))
    .map(
      (m) => `${label}: 正解でない手 ${JSON.stringify(m)} が駒の損得で正解（${low}）と同じくらい得`,
    )
}

/** 指せる手がすべて正解でもよい型（「好きな所へ」。どのレッスンでも1問目だけ） */
const FREE = new Set([
  'fu-free',
  'kei-free',
  'gin-free',
  'kin-free-basic',
  'ou-free',
  'utsu-free',
  'nifu-all',
])

/** 判定の食いちがいを集める */
function judge(
  errors: string[],
  label: string,
  ui: SequenceMove[],
  judged: (m: SequenceMove) => boolean,
  expected: (m: SequenceMove) => boolean,
): void {
  for (const m of ui) {
    const j = judged(m)
    const e = expected(m)
    if (j !== e) errors.push(`${label}: ${JSON.stringify(m)} の判定が ${j}（期待 ${e}）`)
  }
}

/**
 * 1問を、レッスン画面と同じ進め方で確かめる。問題があればその説明を返す
 * index はレッスンの中の何問目か（0 始まり）
 */
function checkProblem(label: string, p: GeneratedProblem, index: number): string[] {
  const errors: string[] = []
  const meta = (p.meta ?? {}) as Record<string, unknown>
  const problem = toAppProblem(p)
  const all = problem.correctSequences.map((_, i) => i)
  const state = appParseSfen(p.sfen)
  const legal = appLegal(state, 'sente')
  const isLegal = (m: SequenceMove) => legal.some((l) => movesMatch(m, l))
  const c: Ctx = { state, instruction: p.instruction, legal }
  const ui = allUiMoves(state)
  const matched = (m: SequenceMove) => appMatchPlayerMove(problem, all, 0, m)

  // 1手目
  let expected: (m: SequenceMove) => boolean
  if (meta.kind === 'seq') {
    expected = (m) => isLegal(m) && seqFirstOk(meta as unknown as SeqMeta, state, m)
  } else if (typeof meta.kind === 'string') {
    const f = BY_META[meta.kind]
    if (!f) return [`${label}: meta ${meta.kind} の確かめ方がない`]
    expected = (m) => isLegal(m) && f(m, c, meta)
  } else {
    const f = INTENDED[p.patternId]
    if (!f) return [`${label}: 型 ${p.patternId} の確かめ方がない`]
    expected = (m) => isLegal(m) && f(m, c)
  }
  judge(errors, label, ui, (m) => matched(m).length > 0, expected)

  // 駒の損得: 正解の手が、ほかのどの手より歩1枚分以上得
  const good = (m: SequenceMove) => matched(m).length > 0
  if (p.material === 'single') {
    errors.push(
      ...materialErrors(
        label,
        legal,
        good,
        (m) => appMoveGain(state, m),
        (m, b) => appMoveGain(state, m) <= b,
      ),
    )
  } else if (p.material === 'seq') {
    errors.push(
      ...materialErrors(
        label,
        legal,
        good,
        (m) => appSeqGain(state, m),
        (m, b) => appSeqGainAtMost(state, m, b),
      ),
    )
  }

  // 正解の手はすべてアプリで指せる（指せない正解があると、解けない問題になる）
  for (const seq of p.moveTree) {
    const parsed = parseSfenMove(stepMove(seq[0]))
    if (!parsed || !ui.some((m) => movesMatch(m, parsed))) {
      errors.push(`${label}: 正解の手 ${stepMove(seq[0])} をアプリで指せない`)
    }
  }
  if ((index > 0 || !FREE.has(p.patternId)) && ui.every((m) => matched(m).length > 0)) {
    errors.push(`${label}: 1手目に間違える手がない`)
  }
  if (index > 0 && FREE.has(p.patternId)) errors.push(`${label}: どこでも正解の問題が1問目でない`)

  // 2手目以降（正解の1手目それぞれについて、相手の手番を進めてから確かめる）
  for (const m1 of ui.filter((m) => matched(m).length > 0)) {
    const active = matched(m1)
    let s = appApply(state, m1)
    if (appIsSequenceComplete(problem, active, 1)) {
      if (meta.kind === 'seq') errors.push(`${label}: 2手の問題が1手で終わる`)
      continue
    }
    if (meta.kind !== 'seq') {
      errors.push(`${label}: 1手の問題に続きがある`)
      continue
    }
    const seqMeta = meta as unknown as SeqMeta
    const picked = appPickOpponentStep(problem, active, 1)
    if (!picked) {
      errors.push(`${label}: 相手の手がない`)
      continue
    }
    const step = picked.step
    if (step.type === 'pass') {
      errors.push(`${label}: 相手がパスする（相手は必ず指す）`)
      continue
    }
    // 相手の手はアプリのルールで指せる手で、浅い読みで相手にいちばん良い手
    const replies = appLegal(asTurn(s, 'gote'), 'gote')
    if (!replies.some((r) => movesMatch(r, step))) {
      errors.push(`${label}: 相手の手 ${JSON.stringify(step)} が合法手でない`)
    }
    const bestScore = Math.max(...replies.map((r) => appReplyGain(s, r)))
    if (appReplyGain(s, step) !== bestScore) {
      errors.push(`${label}: 相手の手 ${JSON.stringify(step)} が相手にいちばん良い手でない`)
    }
    s = appApply(asTurn(s, 'gote'), step, 'gote')
    const ui2 = allUiMoves(s)
    const legal2 = appLegal(s, 'sente')
    const active2 = picked.activePathIndices
    const matched2 = (m: SequenceMove) => appMatchPlayerMove(problem, active2, 2, m)
    if (p.material === 'seq') {
      const s2 = s
      errors.push(
        ...materialErrors(
          `${label} 3手目`,
          legal2,
          (m) => matched2(m).length > 0,
          (m) => appMoveGain(s2, m),
          (m, b) => appMoveGain(s2, m) <= b,
        ),
      )
    }
    judge(
      errors,
      `${label} 3手目`,
      ui2,
      (m) => matched2(m).length > 0,
      (m) => legal2.some((l) => movesMatch(m, l)) && goalOk(seqMeta.goal, s, m),
    )
    if (ui2.every((m) => matched2(m).length > 0)) errors.push(`${label}: 3手目に間違える手がない`)
    if (!ui2.some((m) => matched2(m).length > 0)) errors.push(`${label}: 3手目の正解がない`)
    for (const m2 of ui2.filter((m) => matched2(m).length > 0)) {
      if (!appIsSequenceComplete(problem, matched2(m2), 3)) errors.push(`${label}: 3手で終わらない`)
    }
    // 3手目の前に、手ごとの指示文が出る
    const text = appGetStepInstruction(problem, active2, 2)
    if (text === p.instruction || !/にゃ/.test(text)) {
      errors.push(`${label}: 3手目の前の指示文が出ない（${text}）`)
    }
  }
  return errors
}

/** 問題の中で先手が指す局面（1手目の局面と、2手の問題なら3手目の局面） */
function playerStates(p: GeneratedProblem): BoardState[] {
  const states = [appParseSfen(p.sfen)]
  for (const path of p.moveTree) {
    if (path.length < 3) continue
    let s = states[0]
    for (const [k, step] of path.slice(0, 2).entries()) {
      const mv = stepMove(step)
      const parsed = parseSfenMove(mv)
      if (!parsed) throw new Error(mv)
      s = appApply(s, parsed, k === 0 ? 'sente' : 'gote')
    }
    states.push(s)
  }
  return states
}

const COORD = /[１２３４５６７８９][一二三四五六七八九]|[1-9][a-i]/

const LESSON_TITLES = [
  '歩の動き',
  '香の動き',
  '桂の動き',
  '銀の動き',
  '金の動き',
  '角の動き',
  '飛車の動き',
  '玉の動き',
  '駒を取る',
  '成る',
  '持ち駒を打つ',
  '王手',
  '反則（禁じ手）',
  '1手詰め（やさしい）',
  '1手詰め（むずかしい）',
]

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) => checkProblem(`seed=${seed} ${l.lessonTitle} 問${i + 1}`, p, i)),
  )

// =============================================================================
// テスト
// =============================================================================

describe('最小コース「駒の動かし方」の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'minimum-course.json'), 'utf-8'),
    ) as LessonFullExport
    expect(generated(42).data).toEqual(committed)
  })

  it('コースの構成: 15レッスン・86問、歩は4問、ほかの駒とルールのレッスンは6問、1手詰めは5問ずつ', () => {
    const { data } = generated(42)
    const course = data.items[0]
    expect(course.title).toBe('駒の動かし方')
    expect(course.order).toBe(1)
    expect(course.status).toBe('draft')
    const lessons = course.sections.flatMap((s) => s.lessons)
    expect(lessons.map((l) => l.title)).toEqual(LESSON_TITLES)
    for (const l of lessons) {
      expect(l.problems.length, l.title).toBe(
        l.title.startsWith('1手詰め') ? 5 : l.title === '歩の動き' ? 4 : 6,
      )
    }
    expect(lessons.reduce((n, l) => n + l.problems.length, 0)).toBe(86)
  })

  it('難しさ: 各レッスンの中は 易→難 の順で、駒とルールのレッスンは最後の2問が ★★★ で2手の問題か実戦の形', () => {
    const multi = new Set<string>()
    for (const l of generated(42).lessons) {
      const ds = l.problems.map((p) => p.difficulty ?? 0)
      expect(
        ds.every((d) => d >= 1 && d <= 3),
        l.lessonTitle,
      ).toBe(true)
      expect([...ds].sort(), l.lessonTitle).toEqual(ds)
      if (l.lessonTitle.startsWith('1手詰め')) continue
      expect(ds[0], l.lessonTitle).toBe(1)
      expect(ds.slice(-1)[0], l.lessonTitle).toBe(3)
      for (const p of l.problems)
        if (p.moveTree.some((path) => path.length > 1)) multi.add(l.lessonTitle)
    }
    // 2手の問題が入っていないのは、実戦の形（打ち歩詰め・反則）で終わるレッスンと、
    // 歩だけのレッスン（歩しか使えないと、守られた駒も2手のねらいも作れない）だけ
    expect(LESSON_TITLES.filter((t) => !t.startsWith('1手詰め') && !multi.has(t))).toEqual([
      '歩の動き',
      '反則（禁じ手）',
    ])
  })

  it('まだ習っていない駒を使わない（盤の上の駒と、両方の持ち駒。相手の手のあとの局面も）', () => {
    const order: PieceType[] = ['fu', 'kyo', 'kei', 'gin', 'kin', 'kaku', 'hi', 'ou']
    const promoted: PieceType[] = ['to', 'narikyo', 'narikei', 'narigin', 'uma', 'ryu']
    const learned = (title: string): Set<PieceType> | null => {
      const i = LESSON_TITLES.indexOf(title)
      if (i < order.length) return new Set(order.slice(0, i + 1))
      if (title === '駒を取る') return new Set(order)
      if (title.startsWith('1手詰め')) return null
      return new Set([...order, ...promoted])
    }
    const errors: string[] = []
    for (const seed of [42, ...Array.from({ length: 100 }, (_, k) => k + 1)]) {
      for (const l of generated(seed).lessons) {
        const allowed = learned(l.lessonTitle)
        if (!allowed) continue
        for (const [i, p] of l.problems.entries()) {
          for (const s of playerStates(p)) {
            const used = new Set<PieceType>()
            for (const row of s.board) for (const piece of row) if (piece) used.add(piece.type)
            for (const side of ['sente', 'gote'] as const) {
              for (const [t, n] of Object.entries(s.capturedPieces[side])) {
                if (n) used.add(t as PieceType)
              }
            }
            for (const t of used) {
              if (!allowed.has(t)) errors.push(`seed=${seed} ${l.lessonTitle} 問${i + 1}: ${t}`)
            }
          }
        }
      }
    }
    expect(errors).toEqual([])
  })

  it('検証（validate）は、まだ習っていない駒のある問題を落とす', () => {
    const data = structuredClone(generated(42).data)
    const fu = data.items[0].sections[0].lessons[0]
    expect(fu.title).toBe('歩の動き')
    expect(validateExport(data, minimumCourse)).toEqual([])
    // 歩のレッスンの1問目の左上に、相手の飛車を置く
    const p = fu.problems[0]
    const [board, ...rest] = p.sfen.split(' ')
    const ranks = board.split('/')
    const first = ranks[0].match(/^(\d)(.*)$/)
    expect(first, ranks[0]).not.toBeNull()
    if (!first) return
    ranks[0] = `r${Number(first[1]) - 1 || ''}${first[2]}`
    p.sfen = [ranks.join('/'), ...rest].join(' ')
    expect(validateExport(data, minimumCourse).join('\n')).toMatch(
      /歩の動き 問1: 初期局面にまだ習っていない駒（hi）/,
    )
    // コースの定義を渡さなければ、駒の制限は確かめない
    expect(validateExport(data)).toEqual([])
  })

  it('指示文・解説は駒猫の口調で、指示文に座標を使わない（手ごとの指示文も）', () => {
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems) {
          expect(p.instruction).toMatch(/にゃ/)
          expect(p.explanation).toMatch(/にゃ/)
          expect(p.instruction).not.toMatch(COORD)
          expect(p.playerTurn).toBe('black')
          for (const path of p.moveTree) {
            for (const step of path) {
              if (typeof step === 'string' || !step.instruction) continue
              expect(step.instruction).toMatch(/にゃ/)
              expect(step.instruction).not.toMatch(COORD)
            }
          }
        }
      }
    }
  })

  it('「成る」を習う前のレッスン（駒の動き・駒を取る）では、どの局面でも成りの選択が出ない', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        if (l.sectionTitle !== '駒の動き' && l.lessonTitle !== '駒を取る') continue
        for (const p of l.problems) {
          for (const s of playerStates(p)) {
            const promotions = allUiMoves(s).filter((m) => m.promote)
            expect(promotions, `${l.lessonTitle} ${p.sfen}`).toHaveLength(0)
          }
        }
      }
    }
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる（2手の問題は3手目も）', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  })

  it('seed 1〜100: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 100; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, minimumCourse).map((e) => `seed=${seed}: ${e}`))
      errors.push(...checkLessons(seed, lessons))
      for (const l of lessons) {
        for (const [i, p] of l.problems.entries()) {
          problems++
          // 管理画面の手順ツリーに読み込んで、同じ moveTree に戻る
          const back = serializeMoveTree(deserializeMoveTree(p.moveTree, p.sfen))
          const key = (t: unknown[]) => JSON.stringify(t.map((x) => JSON.stringify(x)).sort())
          if (key(back) !== key(p.moveTree)) {
            errors.push(
              `seed=${seed} ${l.lessonTitle} 問${i + 1}: 管理画面の手順ツリーに読み込むと moveTree が変わる`,
            )
          }
        }
      }
    }
    expect(problems).toBe(100 * 86)
    expect(errors).toEqual([])
  }, 600_000)

  it('打ち歩詰め: 玉の前に歩を打つ手はアプリで押せるが、不正解になる', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      const lesson = generated(seed).lessons.find((l) => l.lessonTitle === '反則（禁じ手）')
      for (const id of ['uchifuzume', 'uchifuzume-mate']) {
        const p = lesson?.problems.find((x) => x.patternId === id)
        if (!p) throw new Error(`${id} の問題がない`)
        const state = appParseSfen(p.sfen)
        const king = state.board
          .flatMap((row, r) => row.map((pc, col) => ({ pc, r, col })))
          .find((x) => x.pc?.type === 'ou' && x.pc.owner === 'gote')
        if (!king) throw new Error('相手の玉がない')
        const front = { row: king.r + 1, col: king.col }
        expect(appIsDropPawnMate(state, front, 'sente')).toBe(true)
        const drop: SequenceMove = { type: 'drop', piece: 'fu', to: front }
        expect(allUiMoves(state).some((m) => movesMatch(m, drop))).toBe(true)
        expect(appMatchPlayerMove(toAppProblem(p), [0], 0, drop)).toEqual([])
      }
    }
  })

  it('1手詰め: 頭金・腹金・香・飛車・銀・桂・角・実戦の形がそろい、打つ手と動かす手の両方がある', () => {
    const ids = new Set<string>()
    let drops = 0
    let moves = 0
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons.filter((x) => x.lessonTitle.startsWith('1手詰め'))) {
        for (const p of l.problems) {
          ids.add(p.patternId)
          for (const path of p.moveTree) {
            expect(path).toHaveLength(1)
            if (stepMove(path[0]).includes('*')) drops++
            else moves++
          }
        }
      }
    }
    expect([...ids].sort()).toEqual(
      [
        'mate-atama-kin-drop',
        'mate-atama-kin-move',
        'mate-hara-kin',
        'mate-kyo-drop',
        'mate-hi',
        'mate-gin',
        'mate-kei',
        'mate-kaku',
        'mate1-from-mate3',
      ].sort(),
    )
    expect(drops).toBeGreaterThan(0)
    expect(moves).toBeGreaterThan(0)
  })
})

describe('1手詰め（3手詰めから2手進めて作る）', () => {
  it('元の3手詰めは、詰将棋の初期データ（api/prisma/seed.ts の3手詰め10問）と同じ', () => {
    const seed = readFileSync(join(__dirname, '../../../api/prisma/seed.ts'), 'utf-8')
    const mate3 = [...seed.matchAll(/sfen: '([^']+)', moveCount: 3/g)].map((m) => m[1])
    expect(mate3).toEqual([...MATE3_SOURCES])
  })

  it('元の局面から2手進めると1手詰めになり、駒を減らしても詰ませ方が変わらない', () => {
    let usable = 0
    for (let i = 0; i < MATE3_SOURCES.length; i++) {
      const d = deriveMate1(i)
      if (!d) continue
      usable++
      // 元の局面から、記録した2手を指すと「取り除く前の局面」になる
      let s = parseSfen(MATE3_SOURCES[i])
      for (const [k, m] of d.played.entries()) {
        const player = k === 0 ? 'sente' : 'gote'
        const found = appGetAllLegalMoves(s, player)
          .map(toSequenceMove)
          .find((x: SequenceMove) => {
            const parsed = parseSfenMove(m)
            return parsed !== null && movesMatch(x, parsed)
          })
        expect(found, `${i}: ${m}`).toBeDefined()
        s = applyMove(s, parseSfenMoveToAdmin(m, s))
      }
      expect(JSON.stringify(s.board)).toBe(JSON.stringify(d.before.board))
      // 1手目は王手、2手目の後は先手の番で1手詰め
      expect(matingMoves(d.before)).toEqual(d.mates)
      expect(matingMoves(d.state)).toEqual(d.mates)
      expect(d.mates.length).toBeGreaterThan(0)
    }
    expect(usable).toBe(MATE3_SOURCES.length)
  })
})

/** SFEN の手を管理画面の Move に直す（駒の種類は盤面から読む） */
function parseSfenMoveToAdmin(sfenMove: string, s: BoardState) {
  const parsed = parseSfenMove(sfenMove)
  if (!parsed) throw new Error(sfenMove)
  if (parsed.type === 'drop') {
    return { type: 'drop' as const, to: parsed.to, piece: parsed.piece as PieceType }
  }
  const from = parsed.from as Position
  const piece = s.board[from.row][from.col]
  if (!piece) throw new Error(`駒がない: ${sfenMove}`)
  return {
    type: 'move' as const,
    from,
    to: parsed.to,
    piece: piece.type,
    promote: parsed.promote ?? false,
  }
}
