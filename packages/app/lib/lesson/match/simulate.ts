/**
 * 対局のステップの達成率（CPU 同士で指して確かめる）
 *
 * 学ぶ人の役を CPU にして、駒猫（ステップの強さ・手のしぼり）と何局も指す。
 * - beginner（はじめて役）: 「はじめて」の段で指し、目的を知っている（1手で目的を果たせる手があれば指す。
 *   マスへ・形を作るは、ときどき目的にいちばん近づく手（なければ道をあける手）を選ぶ。駒を取るは、得になる取り（ただの駒・安い駒で高い駒）が
 *   あれば取り、ときどき相手の駒をいちばん多くねらう手＝両取りなどを選ぶ。詰ますは、ときどき王手をかける（ただで
 *   取られる王手はかけない）。習った手筋を試す人のつもり）
 * - random（でたらめ役）: 指せる手からでたらめに選ぶ（取れる駒は7割取る）。目的は知らない
 *
 * 目安: はじめて役が7〜9割達成し、でたらめ役が5割以下なら「ちょうどいい」。
 * 管理画面の保存の前と、報告の表（scripts）で使う。
 */

import type { MatchStepContent } from '@komaneko/shared'

import { type Rng, chooseMove, createSeededRng } from '../../cpu/chooseMove'
import {
  type GameRecord,
  createGame,
  currentState,
  opponentOf,
  playMoveUnchecked,
} from '../../shogi/game'
import { applyMove, unpromote } from '../../shogi/moveGenerator'
import { PIECE_VALUES } from '../../shogi/pieceValue'
import { getAllLegalMoves, isCheck } from '../../shogi/rules'
import { parseSfen } from '../../shogi/sfen'
import type { BoardState, Move, Player, Position } from '../../shogi/types'

import { cpuMoveFilter } from './cpu'
import { type MatchStatus, judgeMatch } from './judge'
import { usiToSquare } from './usi'

export type LearnerRole = 'beginner' | 'random'

export const LEARNER_ROLE_LABELS: Record<LearnerRole, string> = {
  beginner: 'はじめて役',
  random: 'でたらめ役',
}

export interface MatchSimResult {
  role: LearnerRole
  games: number
  /** 達成した局の数 */
  cleared: number
  /** 詰まされた局の数 */
  mated: number
  /** 達成した局の、あなたの手数の平均（達成が0なら null） */
  averageMoves: number | null
  /** いちばん早く達成した手数（達成が0なら null） */
  fastest: number | null
}

/** 目的までの遠さ（マスへ・形を作る。小さいほど近い） */
function goalDistance(state: BoardState, side: Player, goal: MatchStepContent['goal']): number {
  // 成らせる目的なら、成っていない駒は1つ遠い
  const mustPromote = goal.type === 'reach' && !!goal.promote
  const dist = (pieceType: string, squares: string[]) => {
    let best = 99
    for (const sq of squares) {
      const target = usiToSquare(sq)
      if (!target) continue
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          const p = state.board[r][c]
          if (p?.owner !== side || unpromote(p.type) !== pieceType) continue
          const extra = mustPromote && p.type === pieceType ? 1 : 0
          best = Math.min(
            best,
            Math.max(Math.abs(r - target.row), Math.abs(c - target.col)) + extra,
          )
        }
      }
    }
    return best
  }
  if (goal.type === 'reach') return dist(goal.piece, goal.squares)
  if (goal.type === 'shape') {
    return goal.placements.reduce((sum, p) => sum + Math.min(dist(p.piece, [p.square]), 9), 0)
  }
  return 0
}

/**
 * side の駒がねらっている、取れば得になる相手の駒の価値の合計（両取りなら2つ分）
 * moved を指したあとなら、その駒がただで取られる形は 0 にする
 */
function threatValue(state: BoardState, side: Player, moved?: Position): number {
  const opp = opponentOf(side)
  if (
    moved &&
    getAllLegalMoves({ ...state, turn: opp }, opp).some(
      (m) => m.type === 'move' && m.to.row === moved.row && m.to.col === moved.col,
    )
  ) {
    return 0
  }
  const best = new Map<string, number>()
  for (const m of getAllLegalMoves({ ...state, turn: side }, side)) {
    if (m.type !== 'move') continue
    const target = state.board[m.to.row][m.to.col]
    if (!target || target.owner === side || target.type === 'ou') continue
    const gain = captureGain({ ...state, turn: side }, m, side)
    if (gain <= 0) continue
    const key = `${m.to.row},${m.to.col}`
    best.set(key, Math.max(best.get(key) ?? 0, gain))
  }
  let total = 0
  for (const v of best.values()) total += v
  return total
}

/** pos の side の駒が、守りなしで取られるか */
function hanging(after: BoardState, pos: Position, side: Player): boolean {
  const opp = opponentOf(side)
  const attacked = getAllLegalMoves({ ...after, turn: opp }, opp).some(
    (m) => m.type === 'move' && m.to.row === pos.row && m.to.col === pos.col,
  )
  if (!attacked) return false
  // 自分の別の駒でそのマスに利いていれば守りあり（取られた駒を取り返せる）
  const piece = after.board[pos.row][pos.col]
  const without = after.board.map((r) => [...r])
  without[pos.row][pos.col] = piece ? { ...piece, owner: opp } : null
  return !getAllLegalMoves({ ...after, board: without, turn: side }, side).some(
    (m) => m.type === 'move' && m.to.row === pos.row && m.to.col === pos.col,
  )
}

/** 取る手の得（取り返されるなら、取った駒 − 取った自分の駒。取る手でなければ 0） */
function captureGain(state: BoardState, move: Move, side: Player): number {
  if (move.type !== 'move') return 0
  const target = state.board[move.to.row][move.to.col]
  if (!target || target.owner === side) return 0
  const gain = PIECE_VALUES[unpromote(target.type)]
  const after = applyMove(state, move)
  const opp = opponentOf(side)
  const recaptured = getAllLegalMoves({ ...after, turn: opp }, opp).some(
    (m) => m.type === 'move' && m.to.row === move.to.row && m.to.col === move.to.col,
  )
  if (!recaptured) return gain
  const mover = state.board[move.from.row][move.from.col]
  return gain - (mover ? PIECE_VALUES[unpromote(mover.type)] : 0)
}

function randomMove(state: BoardState, side: Player, rng: Rng): Move | null {
  const moves = getAllLegalMoves(state, side)
  if (moves.length === 0) return null
  const captures = moves.filter((m) => m.type === 'move' && state.board[m.to.row][m.to.col])
  const pool = captures.length > 0 && rng() < 0.7 ? captures : moves
  return pool[Math.floor(rng() * pool.length)]
}

function beginnerMove(
  game: GameRecord,
  content: MatchStepContent,
  side: Player,
  rng: Rng,
): Move | null {
  const state = currentState(game)
  const moves = getAllLegalMoves(state, side)
  // 1手で目的を果たせる手（詰ます・取る・形）があれば指す
  for (const m of moves) {
    if (judgeMatch(playMoveUnchecked(game, m), content, side).outcome === 'cleared') return m
  }
  // マスへ・形を作る: 半分くらいは目的に近づく手を選ぶ
  const goal = content.goal
  if ((goal.type === 'reach' || goal.type === 'shape') && rng() < 0.5) {
    const now = goalDistance(state, side, goal)
    const canGetCloser = (after: BoardState) => {
      const s = { ...after, turn: side }
      const d = goalDistance(s, side, goal)
      return getAllLegalMoves(s, side).some((m) => goalDistance(applyMove(s, m), side, goal) < d)
    }
    // いちばん近づく手（同じなら、どれか）
    let bestDist = now
    let closer: Move[] = []
    for (const m of moves) {
      const d = goalDistance(applyMove(state, m), side, goal)
      if (d < bestDist) {
        bestDist = d
        closer = [m]
      } else if (d === bestDist && d < now) closer.push(m)
    }
    if (closer.length > 0) return closer[Math.floor(rng() * closer.length)]
    // 近づく手がなければ、道をあける手（指したあとで目的の駒が近づけるようになる手）
    const opening = moves.filter((m) => canGetCloser(applyMove(state, m)))
    if (opening.length > 0) return opening[Math.floor(rng() * opening.length)]
  }
  // 詰ます: 半分くらいは、ただで取られない王手をかける
  if (goal.type === 'mate' && rng() < 0.5) {
    const opp = opponentOf(side)
    const checks = moves.filter((m) => {
      const after = applyMove(state, m)
      return isCheck(after.board, opp) && !hanging(after, m.to, side)
    })
    if (checks.length > 0) return checks[Math.floor(rng() * checks.length)]
  }
  // 駒を取る: 得になる取り（取り返されない・安い駒で高い駒）があれば取る
  if (goal.type === 'capture') {
    const gains = moves.filter((m) => captureGain(state, m, side) > 0)
    if (gains.length > 0) return gains[Math.floor(rng() * gains.length)]
  }
  // 駒を取る: 半分くらいは、相手の駒をいちばん多くねらう手（両取りなど）を選ぶ
  if (goal.type === 'capture' && rng() < 0.5) {
    const now = threatValue(state, side)
    let best = now
    let picks: Move[] = []
    for (const m of moves) {
      const v = threatValue(applyMove(state, m), side, m.to)
      if (v > best) {
        best = v
        picks = [m]
      } else if (v === best && v > now) picks.push(m)
    }
    if (picks.length > 0) return picks[Math.floor(rng() * picks.length)]
  }
  return chooseMove(state, 'hajimete', { rng, game })
}

/** 1局指して、終わったときの状態を返す */
export function playMatchOnce(
  sfen: string,
  content: MatchStepContent,
  role: LearnerRole,
  rng: Rng,
): MatchStatus {
  return playMatchGame(sfen, content, role, rng).status
}

/** 1局指して、終わったときの状態と棋譜を返す（お手本の候補を探すのにも使う） */
export function playMatchGame(
  sfen: string,
  content: MatchStepContent,
  role: LearnerRole,
  rng: Rng,
): { status: MatchStatus; game: GameRecord } {
  const side = content.playerSide
  const cpu = opponentOf(side)
  let game = createGame(parseSfen(sfen))
  // 念のため、終わらないときの上限（あなたの手の上限の2倍 + 2）
  const limit = content.maxMoves * 2 + 2
  for (let ply = 0; ply < limit; ply++) {
    const status = judgeMatch(game, content, side)
    if (status.outcome !== 'playing') return { status, game }
    const state = currentState(game)
    let move: Move | null
    if (state.turn === side) {
      move =
        role === 'random' ? randomMove(state, side, rng) : beginnerMove(game, content, side, rng)
    } else {
      move = chooseMove(state, content.cpuLevel, {
        rng,
        game,
        allowMove: cpuMoveFilter(content, game, cpu),
      })
    }
    if (!move) break
    game = playMoveUnchecked(game, move)
  }
  return { status: judgeMatch(game, content, side), game }
}

function summarize(role: LearnerRole, results: MatchStatus[]): MatchSimResult {
  const cleared = results.filter((r) => r.outcome === 'cleared')
  return {
    role,
    games: results.length,
    cleared: cleared.length,
    mated: results.filter((r) => r.reason === 'mated').length,
    averageMoves:
      cleared.length > 0 ? cleared.reduce((s, r) => s + r.movesUsed, 0) / cleared.length : null,
    fastest: cleared.length > 0 ? Math.min(...cleared.map((r) => r.movesUsed)) : null,
  }
}

/** 何局も指す（同期。スクリプト・テスト用） */
export function simulateMatch(
  sfen: string,
  content: MatchStepContent,
  role: LearnerRole,
  games: number,
  seed = 1,
): MatchSimResult {
  const results: MatchStatus[] = []
  for (let i = 0; i < games; i++) {
    results.push(playMatchOnce(sfen, content, role, createSeededRng(seed + i * 7919)))
  }
  return summarize(role, results)
}

/** 何局も指す（非同期。1局ごとに画面へ処理を返す。管理画面用） */
export async function simulateMatchAsync(
  sfen: string,
  content: MatchStepContent,
  role: LearnerRole,
  games: number,
  options: { seed?: number; onProgress?: (done: number) => void; isCancelled?: () => boolean } = {},
): Promise<MatchSimResult | null> {
  const results: MatchStatus[] = []
  const seed = options.seed ?? 1
  for (let i = 0; i < games; i++) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    if (options.isCancelled?.()) return null
    results.push(playMatchOnce(sfen, content, role, createSeededRng(seed + i * 7919)))
    options.onProgress?.(i + 1)
  }
  return summarize(role, results)
}

/** 達成率の目安（ちょうどいい・やさしすぎ・むずかしすぎ） */
export function judgeBalance(
  beginner: MatchSimResult,
  random: MatchSimResult,
): { level: 'ok' | 'warn'; text: string } {
  const b = beginner.cleared / Math.max(1, beginner.games)
  const r = random.cleared / Math.max(1, random.games)
  if (b < 0.7)
    return { level: 'warn', text: 'むずかしすぎるかも（はじめて役の達成が7割より少ない）' }
  if (r > 0.5) return { level: 'warn', text: 'やさしすぎるかも（でたらめ役が5割より多く達成）' }
  return { level: 'ok', text: 'ちょうどいい' }
}
