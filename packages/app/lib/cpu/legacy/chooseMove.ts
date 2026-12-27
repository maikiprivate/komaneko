/**
 * 比較用: 以前の CPU（559fe2b「ねこと対局」を追加した時点）。アプリからは使わない
 * lib/cpu/strength.test.ts で、新しい段と勝率を比べるためだけに残している
 */

/**
 * CPU の手の選び方
 *
 * 1. 合法手を全部出す（rules.ts の getAllLegalMoves。禁じ手はここで除かれる）
 * 2. 強さの段階（levels.ts）の考え方で各手に点数を付ける
 * 3. 点数から重み付きの乱択で1手選ぶ
 *
 * 考える時間を区切れるように、点数付けは1手ずつ進むジェネレーターにしている。
 * chooseMoveAsync は数ミリ秒ごとに setTimeout で UI に処理を返す。
 * 時間切れになったら、残りの手は「指したあとの局面の点数」だけで比べる。
 */

import {
  applyMove,
  getPossibleMoves,
  getPromotionOptions,
  promote,
} from '../../shogi/moveGenerator'
import { getAllLegalMoves, hasAnyLegalMove, isCheck } from '../../shogi/rules'
import type { Board, BoardState, Move, Piece, PieceType, Player, Position } from '../../shogi/types'
import { MATE_SCORE, boardValue, captureSwing, evaluate } from './evaluate'
import { type CpuLevel, type CpuLevelId, getCpuLevel } from './levels'

/** 0 以上 1 未満の乱数を返す関数 */
export type Rng = () => number

/** 種から同じ並びの乱数を作る（テスト・CPU 同士の対局用） */
export function createSeededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface ScoredMove {
  move: Move
  score: number
}

export interface ChooseMoveOptions {
  rng?: Rng
  /** 考える時間の上限（ミリ秒）。既定 800 */
  timeBudgetMs?: number
  /** 現在時刻（テストで差し替える） */
  now?: () => number
}

export const DEFAULT_TIME_BUDGET_MS = 800

function opponentOf(player: Player): Player {
  return player === 'sente' ? 'gote' : 'sente'
}

/**
 * pos に by 側の駒が利いている駒の種類を返す
 * （pos に by 側以外の駒があるつもりで数える。自分の駒が乗っているマスの「ひも」も分かる）
 */
export function attackersOf(board: Board, pos: Position, by: Player): PieceType[] {
  const probe: Board = board.slice()
  probe[pos.row] = board[pos.row].slice()
  probe[pos.row][pos.col] = { type: 'fu', owner: opponentOf(by) }

  const attackers: PieceType[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = probe[row][col]
      if (!piece || piece.owner !== by) continue
      const targets = getPossibleMoves(probe, { row, col }, piece)
      if (targets.some((t) => t.row === pos.row && t.col === pos.col)) {
        attackers.push(piece.type)
      }
    }
  }
  return attackers
}

/** 取る駒の中でいちばん安いもの（取られたあと取り返されるときに失う駒） */
function cheapest(types: PieceType[]): PieceType | null {
  let best: PieceType | null = null
  for (const type of types) {
    if (type === 'ou') continue
    if (best === null || boardValue(type) < boardValue(best)) best = type
  }
  // 玉しか利いていなければ玉で取る（取り返されない前提で 0 点扱い）
  if (best === null && types.includes('ou')) return 'ou'
  return best
}

/**
 * 駒がいる pos を相手に取られたときの損（こちらから見て。0 以上）
 * 取り返せるなら、相手のいちばん安い駒と交換になったとみなす
 */
function hangingLoss(board: Board, pos: Position, piece: Piece): number {
  const enemy = opponentOf(piece.owner)
  const attackers = attackersOf(board, pos, enemy)
  if (attackers.length === 0) return 0
  const lost = captureSwing(piece.type)
  const defenders = attackersOf(board, pos, piece.owner)
  if (defenders.length === 0) return lost
  const attacker = cheapest(attackers)
  if (!attacker || attacker === 'ou') {
    // 玉では、ひものある駒は取れない
    return 0
  }
  return Math.max(0, lost - captureSwing(attacker))
}

/**
 * 手番の側（state.turn）が次の1手で得られるいちばん大きな得（0 以上）
 *
 * 駒を取る手と成る手を見る。取ったあと取り返されるなら、その分を引く。
 * 自玉が王手されている局面では合法手だけで数える。
 * 合法手がなければ（詰み） MATE_SCORE。
 */
export function bestReplyGain(state: BoardState): number {
  const side = state.turn
  const inCheck = isCheck(state.board, side)

  const candidates: ScoredMove[] = []
  const consider = (move: Move) => {
    if (move.type !== 'move') return
    const target = state.board[move.to.row][move.to.col]
    const piece = state.board[move.from.row][move.from.col]
    if (!piece) return
    const promoted = move.promote ? promote(piece.type) : piece.type
    let gain = boardValue(promoted) - boardValue(piece.type)
    if (target) gain += captureSwing(target.type)
    if (gain <= 0) return
    // 取ったあと（成ったあと）の駒が取り返されるか
    const after = applyMove(state, move)
    const loss = hangingLoss(after.board, move.to, { type: promoted, owner: side })
    const net = gain - loss
    if (net > 0) candidates.push({ move, score: net })
  }

  if (inCheck) {
    const legal = getAllLegalMoves(state, side)
    if (legal.length === 0) return MATE_SCORE
    for (const move of legal) consider(move)
    return candidates.reduce((max, c) => Math.max(max, c.score), 0)
  }

  // 王手されていなければ、盤上の駒の動きだけを見る（打つ手は駒得にならない）
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      if (!piece || piece.owner !== side) continue
      const from = { row, col }
      for (const to of getPossibleMoves(state.board, from, piece)) {
        for (const promoteOption of getPromotionOptions(piece.type, from, to, side)) {
          consider({ type: 'move', from, to, piece: piece.type, promote: promoteOption })
        }
      }
    }
  }

  // 得の大きい順に、自玉を王手にさらさない（合法な）手を探す
  candidates.sort((a, b) => b.score - a.score)
  for (const candidate of candidates) {
    const after = applyMove(state, candidate.move)
    if (!isCheck(after.board, side)) return candidate.score
  }
  return 0
}

/** 指したあとの局面で、相手が詰んでいるか */
function isMateAfter(after: BoardState, mover: Player): boolean {
  const opponent = opponentOf(mover)
  return isCheck(after.board, opponent) && !hasAnyLegalMove(after, opponent)
}

/** 1手の点数（指した側から見て） */
function scoreMove(state: BoardState, move: Move, level: CpuLevel): number {
  const mover = state.turn
  const after = applyMove(state, move)
  if (level.findsMateInOne && isMateAfter(after, mover)) return MATE_SCORE

  const base = evaluate(after, mover)
  switch (level.thinking) {
    case 'random':
      return base
    case 'safe': {
      const piece = after.board[move.to.row][move.to.col]
      if (!piece) return base
      return base - hangingLoss(after.board, move.to, piece)
    }
    case 'twoPly':
      return base - bestReplyGain(after)
  }
}

/** 点数を付けずに、指したあとの局面だけで比べる（時間切れのとき） */
function quickScore(state: BoardState, move: Move): number {
  return evaluate(applyMove(state, move), state.turn)
}

/** 時間切れで読めなかった手から引く点数 */
const UNREAD_PENALTY = 300

/**
 * 各合法手に点数を付ける（1手ごとに yield）
 *
 * 先に quickScore の高い順に並べるので、時間切れでも良さそうな手から読み終わっている。
 */
export function* scoreMovesStepwise(
  state: BoardState,
  level: CpuLevel,
  moves: Move[],
): Generator<number, ScoredMove[], boolean | undefined> {
  const ordered = moves
    .map((move) => ({ move, score: quickScore(state, move) }))
    .sort((a, b) => b.score - a.score)

  const result: ScoredMove[] = []
  for (let i = 0; i < ordered.length; i++) {
    const { move } = ordered[i]
    // yield の戻り値が true なら時間切れ。残りは quickScore のまま
    const timeUp = yield i
    if (timeUp) {
      // 読み終わった手より有利にならないよう、相手の応手を見ていない分を引く
      for (let j = i; j < ordered.length; j++) {
        result.push({ move: ordered[j].move, score: ordered[j].score - UNREAD_PENALTY })
      }
      return result
    }
    result.push({ move, score: scoreMove(state, move, level) })
  }
  return result
}

/** 点数から重み付きの乱択で1手選ぶ */
export function pickWeighted(scored: ScoredMove[], level: CpuLevel, rng: Rng): Move {
  const best = scored.reduce((max, s) => Math.max(max, s.score), Number.NEGATIVE_INFINITY)
  if (best >= MATE_SCORE) {
    const mates = scored.filter((s) => s.score >= MATE_SCORE)
    return mates[Math.floor(rng() * mates.length)].move
  }
  const { margin } = level
  const pool = margin === null ? scored : scored.filter((s) => s.score >= best - margin)
  const temperature = Math.max(1, level.temperature)
  const weights = pool.map((s) => Math.exp((s.score - best) / temperature))
  return pickByWeights(
    pool.map((s) => s.move),
    weights,
    rng,
  )
}

function pickByWeights<T>(items: T[], weights: number[], rng: Rng): T {
  const total = weights.reduce((sum, w) => sum + w, 0)
  let r = rng() * total
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]
    if (r < 0) return items[i]
  }
  return items[items.length - 1]
}

/** 「はじめて」で駒を取りにいく確率 */
const RANDOM_CAPTURE_RATE = 0.9
/** 「はじめて」の乱択で、玉を動かす手・駒を打つ手の重み（ふつうの手は 1） */
const RANDOM_KING_WEIGHT = 0.3
const RANDOM_DROP_WEIGHT = 0.3

/**
 * 「はじめて」: タダで取れる駒（取ったあと取り返されない、または取り返されても得）を取る。
 * なければ乱択（玉を動かす手と打つ手は選ばれにくくする）
 */
export function chooseRandomMove(state: BoardState, moves: Move[], rng: Rng): Move {
  const free: ScoredMove[] = []
  for (const move of moves) {
    if (move.type !== 'move') continue
    const target = state.board[move.to.row][move.to.col]
    if (!target) continue
    const after = applyMove(state, move)
    const piece = after.board[move.to.row][move.to.col]
    if (!piece) continue
    const net = captureSwing(target.type) - hangingLoss(after.board, move.to, piece)
    if (net > 0) free.push({ move, score: net })
  }
  if (free.length > 0 && rng() < RANDOM_CAPTURE_RATE) {
    const best = Math.max(...free.map((f) => f.score))
    const bests = free.filter((f) => f.score === best)
    return bests[Math.floor(rng() * bests.length)].move
  }
  const weights = moves.map((move) => {
    if (move.type === 'drop') return RANDOM_DROP_WEIGHT
    return move.piece === 'ou' ? RANDOM_KING_WEIGHT : 1
  })
  return pickByWeights(moves, weights, rng)
}

function resolveLevel(level: CpuLevel | CpuLevelId): CpuLevel {
  return typeof level === 'string' ? getCpuLevel(level) : level
}

/**
 * CPU の手を選ぶ（同期版。テスト・CPU 同士の対局用）
 * 指せる手がなければ null
 */
export function chooseMove(
  state: BoardState,
  levelOrId: CpuLevel | CpuLevelId,
  options: ChooseMoveOptions = {},
): Move | null {
  const level = resolveLevel(levelOrId)
  const rng = options.rng ?? Math.random
  const now = options.now ?? Date.now
  const moves = getAllLegalMoves(state, state.turn)
  if (moves.length === 0) return null
  if (level.thinking === 'random') return chooseRandomMove(state, moves, rng)

  const deadline = now() + (options.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS)
  const steps = scoreMovesStepwise(state, level, moves)
  let step = steps.next()
  while (!step.done) {
    step = steps.next(now() > deadline)
  }
  return pickWeighted(step.value, level, rng)
}

export interface ChooseMoveAsyncOptions extends ChooseMoveOptions {
  /** 一度に続けて考える時間（ミリ秒）。過ぎたら UI に処理を返す。既定 12 */
  sliceMs?: number
  /** true になったら考えるのをやめて null を返す（待った・画面を閉じたとき） */
  isCancelled?: () => boolean
}

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/**
 * CPU の手を選ぶ（非同期版。アプリ用）
 * 数ミリ秒ごとに UI へ処理を返すので、考えている間も画面は止まらない
 */
export async function chooseMoveAsync(
  state: BoardState,
  levelOrId: CpuLevel | CpuLevelId,
  options: ChooseMoveAsyncOptions = {},
): Promise<Move | null> {
  const level = resolveLevel(levelOrId)
  const rng = options.rng ?? Math.random
  const now = options.now ?? Date.now
  const sliceMs = options.sliceMs ?? 12
  const isCancelled = options.isCancelled ?? (() => false)

  await yieldToUi()
  if (isCancelled()) return null
  const start = now()
  const moves = getAllLegalMoves(state, state.turn)
  if (moves.length === 0) return null
  if (level.thinking === 'random') return chooseRandomMove(state, moves, rng)

  const deadline = start + (options.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS)
  const steps = scoreMovesStepwise(state, level, moves)
  let sliceStart = now()
  let step = steps.next()
  while (!step.done) {
    if (now() - sliceStart > sliceMs) {
      await yieldToUi()
      if (isCancelled()) return null
      sliceStart = now()
    }
    step = steps.next(now() > deadline)
  }
  return pickWeighted(step.value, level, rng)
}
