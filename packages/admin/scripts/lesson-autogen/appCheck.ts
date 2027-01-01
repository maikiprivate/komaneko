/**
 * 自動生成したレッスン問題を、アプリのレッスン画面と同じ進め方で確かめる部品（テスト用）
 *
 * minimum.test.ts（最小コース）と winning.test.ts（勝ち方の基本）で使う。
 * 「指示文どおりの手」は生成とは別に、アプリ側のルール（app/lib/shogi の合法手・王手・詰み）で決める。
 * appSequence.ts を読むので、Vitest からだけ使う。
 */

import type { SequenceMove, SequenceProblem } from '../../../app/mocks/lessonData'
import type { BoardState, PieceType, Position } from '../../src/lib/shogi/types'
import { encodeUsi, moveKey } from '../content-audit/engine'
import { fromState, rootScores } from '../content-audit/matSearch'
import {
  appGetAllLegalMoves,
  appGetDropPositions,
  appGetPossibleMoves,
  appGetPromotionOptions,
  appIsCheck,
  appIsCheckmate,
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
import { type GeneratedProblem, stepMove } from './generator'
import type { FirstRule, Goal, SeqMeta } from './patterns/seq'

// =============================================================================
// アプリの操作をまねる
// =============================================================================

/** アプリの盤面で先手が指せる手をすべて列挙する（駒を動かす手＋持ち駒を打つ手） */
export function allUiMoves(state: BoardState): SequenceMove[] {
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
export function appApply(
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

export const asTurn = (s: BoardState, turn: 'sente' | 'gote'): BoardState => ({ ...s, turn })

export function toSequenceMove(m: {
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
export const appLegal = (state: BoardState, player: 'sente' | 'gote'): SequenceMove[] =>
  appGetAllLegalMoves(asTurn(state, player), player).map(toSequenceMove)

/** 生成した問題を、アプリが API から受け取る形にしてレッスン画面の問題に変換する */
export function toAppProblem(p: GeneratedProblem): SequenceProblem {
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

export interface Ctx {
  state: BoardState
  instruction: string
  legal: SequenceMove[]
}

export const pieceOf = (s: BoardState, m: SequenceMove): PieceType | undefined =>
  m.type === 'drop' ? m.piece : m.from ? s.board[m.from.row][m.from.col]?.type : undefined
export const capturedOf = (s: BoardState, m: SequenceMove) => {
  const p = m.type === 'move' ? s.board[m.to.row][m.to.col] : null
  return p?.owner === 'gote' ? p : null
}
const capturedValue = (s: BoardState, m: SequenceMove) => {
  const p = capturedOf(s, m)
  return p ? appPieceValues[p.type] : 0
}
const delta = (m: SequenceMove) =>
  m.from ? { dr: m.to.row - m.from.row, dc: m.to.col - m.from.col } : null
export const samePos = (a: Position, b: Position) => a.row === b.row && a.col === b.col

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

export const movesPiece = (type: PieceType) => (m: SequenceMove, c: Ctx) =>
  pieceOf(c.state, m) === type
export const captures = (m: SequenceMove, c: Ctx) => capturedOf(c.state, m) !== null
export const both =
  (...fs: ((m: SequenceMove, c: Ctx) => boolean)[]) =>
  (m: SequenceMove, c: Ctx) =>
    fs.every((f) => f(m, c))
const towardInstruction = (m: SequenceMove, c: Ctx) => {
  const d = delta(m)
  const want = directionInInstruction(c.instruction)
  return d !== null && d.dr === want.dr && d.dc === want.dc
}
export const givesCheck = (m: SequenceMove, c: Ctx) =>
  appIsCheck(appApply(c.state, m).board, 'gote')
export const mates = (m: SequenceMove, c: Ctx) => {
  const next = appApply(c.state, m)
  return appIsCheck(next.board, 'gote') && appIsCheckmate(next, 'gote')
}

/** 指示文どおりの手か */
export type Intended = (m: SequenceMove, c: Ctx) => boolean

/** 型ごとの「指示文どおりの手」（合法手であることは別に確かめる） */
export const INTENDED: Record<string, Intended> = {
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

// --- 序盤の規則（第4章「序盤と作戦」。生成の patterns/joban.ts とは別に書いたもの） ---

/** 自分の駒 type のマス */
export function findOwn(state: BoardState, types: PieceType[]): Position | null {
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (p && p.owner === 'sente' && types.includes(p.type)) return { row, col }
    }
  }
  return null
}

const reachSize = (s: BoardState, at: Position | null) => {
  if (!at) return 0
  const piece = s.board[at.row][at.col]
  return piece ? appGetPossibleMoves(s.board, at, piece).length : 0
}
const chebyshev = (a: Position, b: Position) =>
  Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col))

/** 序盤の規則の「点」（大きいほど規則に合う。規則に合わない手は -Infinity） */
export function openingScore(
  state: BoardState,
  m: SequenceMove,
  rule: 'kakumichi' | 'hishasaki' | 'ou-away',
): number {
  const piece = pieceOf(state, m)
  if (m.type !== 'move' || !m.from) return Number.NEGATIVE_INFINITY
  if (rule === 'kakumichi') {
    if (piece !== 'fu') return Number.NEGATIVE_INFINITY
    const before = reachSize(state, findOwn(state, ['kaku']))
    const next = appApply(state, m)
    const gain = reachSize(next, findOwn(next, ['kaku'])) - before
    return gain > 0 ? gain : Number.NEGATIVE_INFINITY
  }
  const hi = findOwn(state, ['hi'])
  if (!hi) return Number.NEGATIVE_INFINITY
  if (rule === 'hishasaki') {
    const ok = piece === 'fu' && m.from.col === hi.col && m.to.col === hi.col && m.from.row < hi.row
    return ok ? 0 : Number.NEGATIVE_INFINITY
  }
  if (piece !== 'ou') return Number.NEGATIVE_INFINITY
  const d = chebyshev(m.to, hi)
  return d > chebyshev(m.from, hi) ? d : Number.NEGATIVE_INFINITY
}

/** 序盤の規則に合う手（合法手のうち、点がいちばん大きい手すべて） */
export function openingBest(
  state: BoardState,
  rule: 'kakumichi' | 'hishasaki' | 'ou-away',
): SequenceMove[] {
  const legal = appLegal(state, 'sente')
  const scores = legal.map((m) => openingScore(state, m, rule))
  const best = Math.max(...scores)
  return best === Number.NEGATIVE_INFINITY ? [] : legal.filter((_, i) => scores[i] === best)
}

/** meta に書かれた問題の意図（1手の型）を、アプリのルールで判定する */
/** アプリの手 → USI（"7g7f"・"G*5b"） */
export function usiOf(m: SequenceMove): string {
  const sq = (p: Position) => `${9 - p.col}${'abcdefghi'[p.row]}`
  if (m.type === 'drop') {
    const c: Record<string, string> = {
      fu: 'P',
      kyo: 'L',
      kei: 'N',
      gin: 'S',
      kin: 'G',
      kaku: 'B',
      hi: 'R',
    }
    return `${c[m.piece as string]}*${sq(m.to)}`
  }
  return `${sq(m.from as Position)}${sq(m.to)}${m.promote ? '+' : ''}`
}

const evasionCache = new Map<string, Map<string, number>>()

/**
 * 応用・実戦のかわし方（meta.kind = evasion）: 駒の損得の読み（4手）でいちばん良い手。
 * 2番目に良い手との差が2（歩2枚分）より小さければ、どの手も「指示文どおり」にしない（問題として成り立たない）
 */
function bestEvasion(m: SequenceMove, c: Ctx): boolean {
  const k = JSON.stringify(c.state)
  let scores = evasionCache.get(k)
  if (!scores) {
    scores = new Map()
    for (const [mv, sc] of rootScores(fromState({ ...c.state, turn: 'sente' }), 4, 2_000_000)) {
      const key = moveKey(mv)
      scores.set(key, Math.max(scores.get(key) ?? Number.NEGATIVE_INFINITY, sc))
    }
    evasionCache.set(k, scores)
  }
  const best = Math.max(...scores.values())
  const second = Math.max(Number.NEGATIVE_INFINITY, ...[...scores.values()].filter((x) => x < best))
  const bestCount = [...scores.values()].filter((x) => x === best).length
  if (best - second < 2 || bestCount > 2) return false
  return scores.get(moveKey(encodeUsi(usiOf(m)))) === best
}

export const BY_META: Record<
  string,
  (m: SequenceMove, c: Ctx, meta: Record<string, unknown>) => boolean
> = {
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
    // ねらう駒と同じ種類の相手の駒が2枚あるときは、どちらをねらっても正解（指示文は駒の種類しか言わない）
    const target = meta.target as Position
    const tt = c.state.board[target.row][target.col]?.type
    const aims = appGetPossibleMoves(next.board, m.to, { type: piece, owner: 'sente' }).some(
      (p: Position) => {
        const x = c.state.board[p.row][p.col]
        return x?.owner === 'gote' && x.type === tt
      },
    )
    return aims && !recapturable(c.state, m)
  },
  mate: mates,
  evasion: bestEvasion,
  // 取らずに進めて、進んだ駒が取られない
  'safe-move': (m, c, meta) =>
    pieceOf(c.state, m) === meta.piece && !captures(m, c) && !recapturable(c.state, m),
  // 駒の損得がいちばん大きい手（第3章「損をしない」の交換・ねらってきた駒を取る）
  // sameSquare（交換の型）: いちばん得な手と同じ駒・同じマスへの手（成る・成らない）も正解
  'best-gain': (m, c, meta) => {
    const best = Math.max(...c.legal.map((x) => appMoveGain(c.state, x)))
    if (appMoveGain(c.state, m) === best) return true
    if (!meta.sameSquare || !m.from) return false
    const from = m.from
    return c.legal.some(
      (x) =>
        x.from !== undefined &&
        samePos(x.from, from) &&
        samePos(x.to, m.to) &&
        appMoveGain(c.state, x) === best,
    )
  },
  // 指したあと、相手が取り合いで得をできない手（第3章「損をしない」の守る型）
  defend: (m, c) => appMoveGain(c.state, m) >= 0,
  // 序盤の次の一手（第4章「序盤と作戦」）。規則の手は、規則に合う手のうち点がいちばん大きい手すべて。
  // plan（棒銀の手順）は型で決めた手だけ（棋譜とくらべるのはテストの boginErrors）
  opening: (m, c, meta) => {
    const rule = meta.rule as 'kakumichi' | 'hishasaki' | 'ou-away' | 'plan'
    if (rule === 'plan') {
      return (meta.next as string[]).some((n) => {
        const want = parseSfenMove(n)
        return !!want && movesMatch(want, m)
      })
    }
    return openingBest(c.state, rule).some((b) => movesMatch(b, m))
  },
  // ---- 攻めと守りの考え方（第4章。patterns/kangaePatterns.ts）。利いている駒の数はアプリの駒の動きで数える ----
  // 数の攻め: 取るマスに利く自分の駒が相手の駒より多く、駒の損得がいちばん大きい取る手
  'kazu-capture': (m, c) =>
    captures(m, c) &&
    appAttackers(c.state, m.to, 'sente') > appAttackers(c.state, m.to, 'gote') &&
    appMoveGain(c.state, m) === Math.max(...c.legal.map((x) => appMoveGain(c.state, x))),
  // 攻めの数を足す: 取らずに、square に利く自分の駒を相手の駒より多くし、相手が取り合いで得をできない
  'add-attacker': (m, c, meta) => {
    if (captures(m, c)) return false
    const square = meta.square as Position
    const next = appApply(c.state, m)
    return (
      appAttackers(next, square, 'sente') > appAttackers(next, square, 'gote') &&
      appExchange(next, 'gote') === 0
    )
  },
  // 歩で突破口: 歩を相手の駒にぶつけ、そのマスに利く自分の駒が相手の駒以上で、駒を損しない
  'pawn-break': (m, c) => {
    if (m.type !== 'move' || pieceOf(c.state, m) !== 'fu' || m.to.row === 0) return false
    if (c.state.board[m.to.row - 1][m.to.col]?.owner !== 'gote') return false
    if (appMoveGain(c.state, m) < 0) return false
    const next = appApply(c.state, m)
    return appAttackers(next, m.to, 'sente') >= appAttackers(next, m.to, 'gote')
  },
  // 守りの駒を足す: square の駒を動かさず、取らずに、square に利く自分の駒を足して、相手が取り合いで得をできない
  'add-defender': (m, c, meta) => {
    const square = meta.square as Position
    if (captures(m, c) || (m.from && samePos(m.from, square))) return false
    const next = appApply(c.state, m)
    const mine = appAttackers(next, square, 'sente')
    return (
      mine > appAttackers(c.state, square, 'sente') &&
      mine >= appAttackers(next, square, 'gote') &&
      appExchange(next, 'gote') === 0
    )
  },
  // 攻めのゴール: 飛車・角を成る手で、駒を損しない（成った駒を取られない）
  'safe-promote': (m, c) => {
    const piece = pieceOf(c.state, m)
    return (
      m.promote === true && (piece === 'hi' || piece === 'kaku') && appMoveGain(c.state, m) >= 0
    )
  },
  // ---- 中盤の考え方（第5章。patterns/chubanPatterns.ts）。距離は縦・横の差の大きいほう ----
  // 遊び駒を働かせる: 戦いから遠い自分の駒が idle の1枚だけのとき、idle を取らずに動かして戦いに近づき、相手が取り合いで得をできない
  activate: (m, c, meta) => {
    const battle = meta.battle as Position
    const idle = meta.idle as Position
    const dist = (p: Position) =>
      Math.max(Math.abs(p.row - battle.row), Math.abs(p.col - battle.col))
    const far = ownSquares(c.state).filter((p) => dist(p) >= 4)
    if (far.length !== 1 || !samePos(far[0], idle)) return false
    if (captures(m, c) || !m.from || !samePos(m.from, idle)) return false
    // 近づく: 縦の差も横の差も広がらず、どちらかが縮まる
    const dr = (p: Position) => Math.abs(p.row - battle.row)
    const dc = (p: Position) => Math.abs(p.col - battle.col)
    if (
      !(
        dr(m.to) <= dr(idle) &&
        dc(m.to) <= dc(idle) &&
        (dr(m.to) < dr(idle) || dc(m.to) < dc(idle))
      )
    )
      return false
    return appExchange(appApply(c.state, m), 'gote') === 0
  },
  // 大駒の筋を通す: 飛車・角がいま敵陣に利いていないとき、ほかの駒を取らずに動かして敵陣に利くようにし、相手が取り合いで得をできない
  'open-line': (m, c, meta) => {
    const major = meta.major as Position
    const piece = c.state.board[major.row][major.col]?.type
    if (piece !== 'hi' && piece !== 'kaku') return false
    if (appReachesCamp(c.state, major)) return false
    if (captures(m, c) || (m.from && samePos(m.from, major))) return false
    const next = appApply(c.state, m)
    return appReachesCamp(next, major) && appExchange(next, 'gote') === 0
  },
  // ---- 終盤の勝ち方（第6章。patterns/shubanPatterns.ts）。詰み・詰めろ・必至は、相手のすべての応手を指して確かめる ----
  // 詰めろ: 王手でなく、相手が何もしなければ次に1手で詰む
  tsumero: (m, c) => !givesCheck(m, c) && appIsTsumero(c.state, m),
  // 必至: 王手でなく、相手がどう指しても次に1手で詰む
  hisshi: (m, c) => !givesCheck(m, c) && appIsHisshi(c.state, m),
  // 受け: 自玉に詰めろがかかっている局面で、王手でなく、指したあと相手に1手詰めがない
  uke: (m, c) => appThreatened(c.state) && !givesCheck(m, c) && appDefends(c.state, m),
}

// --- 終盤の読み（第6章「終盤の勝ち方」。生成の patterns/yose.ts とは別に、アプリのルールで書いたもの） ---

type Player = 'sente' | 'gote'
const enemyOf = (p: Player): Player => (p === 'sente' ? 'gote' : 'sente')

/** player が m を指した局面（手番は相手） */
export function appPlay(s: BoardState, m: SequenceMove, player: Player = 'sente'): BoardState {
  return asTurn(appApply(asTurn(s, player), m, player), enemyOf(player))
}

/** player の手 m で相手の玉が詰むか */
export function appMatesBy(s: BoardState, m: SequenceMove, player: Player = 'sente'): boolean {
  const next = appPlay(s, m, player)
  const enemy = enemyOf(player)
  return appIsCheck(next.board, enemy) && appIsCheckmate(next, enemy)
}

/** player の1手詰めの手すべて */
export function appMateMoves(s: BoardState, player: Player = 'sente'): SequenceMove[] {
  return appLegal(s, player).filter((m) => appMatesBy(s, m, player))
}

/** player に1手詰めがあるか */
export function appHasMate1(s: BoardState, player: Player = 'sente'): boolean {
  return appLegal(s, player).some((m) => appMatesBy(s, m, player))
}

/** 先手の手 m が王手か */
export const appGivesCheck = (s: BoardState, m: SequenceMove) =>
  appIsCheck(appApply(asTurn(s, 'sente'), m).board, 'gote')

/** 詰めろ: 王手でなく、もう1手指せれば1手で詰む */
export function appIsTsumero(s: BoardState, m: SequenceMove): boolean {
  const next = appPlay(s, m)
  return !appIsCheck(next.board, 'gote') && appHasMate1(next, 'sente')
}

/** 必至: 詰めろで、相手のどの手のあとにも1手で詰む */
export function appIsHisshi(s: BoardState, m: SequenceMove): boolean {
  if (!appIsTsumero(s, m)) return false
  const next = appPlay(s, m)
  const replies = appLegal(next, 'gote')
  return replies.length > 0 && replies.every((r) => appHasMate1(appPlay(next, r, 'gote'), 'sente'))
}

/** 自分（先手）の玉に詰めろがかかっているか（相手の番なら、相手に1手詰めがある） */
export function appThreatened(s: BoardState): boolean {
  return findOwn(s, ['ou']) !== null && appHasMate1(s, 'gote')
}

/** 先手の手 m のあと、相手に1手詰めがない */
export function appDefends(s: BoardState, m: SequenceMove): boolean {
  return !appHasMate1(appPlay(s, m), 'gote')
}

/** 相手の玉が動けるマスの数（相手の番として） */
export function appKingEscapes(s: BoardState): number {
  const g = asTurn(s, 'gote')
  let king: Position | null = null
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++) {
      const p = g.board[row][col]
      if (p?.type === 'ou' && p.owner === 'gote') king = { row, col }
    }
  if (!king) return 0
  const k = king
  const to = appLegal(g, 'gote')
    .filter((m) => m.type === 'move' && m.from && samePos(m.from, k))
    .map((m) => `${m.to.row},${m.to.col}`)
  return new Set(to).size
}

/** 3手詰めの1手目か: 王手で、相手の応手があり、どの応手のあとにも1手で詰む */
export function appMate3First(s: BoardState, m: SequenceMove): boolean {
  if (!appGivesCheck(s, m)) return false
  const s1 = appPlay(s, m)
  const replies = appLegal(s1, 'gote')
  return replies.length > 0 && replies.every((r) => appHasMate1(appPlay(s1, r, 'gote')))
}

/** 手の分類（座学の言葉） */
export type AppYoseKind = 'mate' | 'check' | 'hisshi' | 'tsumero' | 'none'

export function appYoseKind(s: BoardState, m: SequenceMove): AppYoseKind {
  if (appMatesBy(s, m)) return 'mate'
  if (appGivesCheck(s, m)) return 'check'
  if (appIsHisshi(s, m)) return 'hisshi'
  if (appIsTsumero(s, m)) return 'tsumero'
  return 'none'
}

/** 先手の駒（盤上）のマス */
function ownSquares(state: BoardState): Position[] {
  const out: Position[] = []
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < 9; col++)
      if (state.board[row][col]?.owner === 'sente') out.push({ row, col })
  return out
}

/** at の駒が、敵陣（一〜三段目）のどこかに動ける（利いている）か */
export function appReachesCamp(state: BoardState, at: Position): boolean {
  const piece = state.board[at.row][at.col]
  if (!piece) return false
  return appGetPossibleMoves(state.board, at, piece).some((p: Position) => p.row <= 2)
}

/** from の駒が target のマスに利いているか（target の駒の持ち主によらない） */
export function appCovers(state: BoardState, from: Position, target: Position): boolean {
  const piece = state.board[from.row][from.col]
  if (!piece) return false
  const board = state.board.map((r) => [...r])
  board[target.row][target.col] = { type: 'fu', owner: piece.owner === 'sente' ? 'gote' : 'sente' }
  return appGetPossibleMoves(board, from, piece).some(
    (p: Position) => p.row === target.row && p.col === target.col,
  )
}

/** マス target に利いている side の駒の数（target にいる駒は数えない） */
export function appAttackers(state: BoardState, target: Position, side: 'sente' | 'gote'): number {
  let n = 0
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      if (row === target.row && col === target.col) continue
      const p = state.board[row][col]
      if (p && p.owner === side && appCovers(state, { row, col }, target)) n++
    }
  }
  return n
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
export function appExchange(s: BoardState, player: Side, depth = EXCHANGE_PLIES): number {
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
export function appMoveGain(s: BoardState, m: SequenceMove, player: Side = 'sente'): number {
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
export function appReplyGain(s1: BoardState, r: SequenceMove): number {
  const s2 = asTurn(appApply(asTurn(s1, 'gote'), r, 'gote'), 'sente')
  return takenBy(s1, r, 'gote') - appBestMoveGain(s2)
}

/** 2手の問題の1手目の点: 取った駒の価値 − 相手のいちばん良い応手の点 */
export function appSeqGain(s: BoardState, m1: SequenceMove): number {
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
export const FREE = new Set([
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

/** checkProblem の追加の確かめ方（コースごとの型） */
export interface CheckOptions {
  /** 型ID → 指示文どおりの手（meta の無い1手の型） */
  intended?: Record<string, Intended>
  /** 指せる手がすべて正解でもよい型（1問目だけ） */
  free?: Iterable<string>
}

/**
 * 1問を、レッスン画面と同じ進め方で確かめる。問題があればその説明を返す
 * index はレッスンの中の何問目か（0 始まり）
 */
export function checkProblem(
  label: string,
  p: GeneratedProblem,
  index: number,
  options: CheckOptions = {},
): string[] {
  const intendedById = { ...INTENDED, ...options.intended }
  const free = new Set([...FREE, ...(options.free ?? [])])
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
  } else if (meta.kind === 'mate3') {
    // 3手詰め: 王手で、相手のどの応手のあとにも1手で詰む手（王手の連続）
    expected = (m) => isLegal(m) && appMate3First(state, m)
  } else if (typeof meta.kind === 'string') {
    const f = BY_META[meta.kind]
    if (!f) return [`${label}: meta ${meta.kind} の確かめ方がない`]
    expected = (m) => isLegal(m) && f(m, c, meta)
  } else {
    const f = intendedById[p.patternId]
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
  if ((index > 0 || !free.has(p.patternId)) && ui.every((m) => matched(m).length > 0)) {
    errors.push(`${label}: 1手目に間違える手がない`)
  }
  if (index > 0 && free.has(p.patternId)) errors.push(`${label}: どこでも正解の問題が1問目でない`)

  // 2手目以降（正解の1手目それぞれについて、相手の手番を進めてから確かめる）
  for (const m1 of ui.filter((m) => matched(m).length > 0)) {
    const active = matched(m1)
    let s = appApply(state, m1)
    if (appIsSequenceComplete(problem, active, 1)) {
      if (meta.kind === 'seq' || meta.kind === 'mate3')
        errors.push(`${label}: 2手の問題が1手で終わる`)
      continue
    }
    if (meta.kind === 'mate3') {
      errors.push(...checkMate3Rest(label, problem, active, s, p.instruction))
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

/**
 * 3手詰めの2手目・3手目: アプリが指す相手の応手は合法手で、相手にいちばん良い手（3手目の詰ませ方がいちばん少ない）。
 * 3手目は、詰む手だけがちょうど正解。3手で終わり、3手目の前に指示文が出る
 */
function checkMate3Rest(
  label: string,
  problem: SequenceProblem,
  active: number[],
  s1: BoardState,
  instruction: string,
): string[] {
  const errors: string[] = []
  const picked = appPickOpponentStep(problem, active, 1)
  if (!picked) return [`${label}: 相手の手がない`]
  const step = picked.step
  if (step.type === 'pass') return [`${label}: 相手がパスする（相手は必ず指す）`]
  const after = asTurn(s1, 'gote')
  const replies = appLegal(after, 'gote')
  if (!replies.some((r) => movesMatch(r, step)))
    return [`${label}: 相手の手 ${JSON.stringify(step)} が合法手でない`]
  const fewest = Math.min(...replies.map((r) => appMateMoves(appPlay(after, r, 'gote')).length))
  const s2 = appPlay(after, step, 'gote')
  const mates2 = appMateMoves(s2)
  if (mates2.length !== fewest)
    errors.push(`${label}: 相手の手 ${JSON.stringify(step)} が相手にいちばん良い手でない`)
  const matched2 = (m: SequenceMove) => appMatchPlayerMove(problem, picked.activePathIndices, 2, m)
  const ui2 = allUiMoves(s2)
  judge(
    errors,
    `${label} 3手目`,
    ui2,
    (m) => matched2(m).length > 0,
    (m) => mates2.some((x) => movesMatch(x, m)),
  )
  if (!ui2.some((m) => matched2(m).length > 0)) errors.push(`${label}: 3手目の正解がない`)
  if (ui2.every((m) => matched2(m).length > 0)) errors.push(`${label}: 3手目に間違える手がない`)
  for (const m2 of ui2.filter((m) => matched2(m).length > 0)) {
    if (!appIsSequenceComplete(problem, matched2(m2), 3)) errors.push(`${label}: 3手で終わらない`)
  }
  const text = appGetStepInstruction(problem, picked.activePathIndices, 2)
  if (text === instruction || !/にゃ/.test(text)) {
    errors.push(`${label}: 3手目の前の指示文が出ない（${text}）`)
  }
  return errors
}

/** 問題の中で先手が指す局面（1手目の局面と、2手の問題なら3手目の局面） */
export function playerStates(p: GeneratedProblem): BoardState[] {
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
