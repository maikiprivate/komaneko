/**
 * 対局の進行（棋譜・終局判定・千日手・待った）
 *
 * 盤面のルールは rules.ts / moveGenerator.ts を使う。ここは「1局の流れ」だけを扱う純粋関数。
 */

import { applyMove } from './moveGenerator'
import { getAllLegalMoves, hasAnyLegalMove, isCheck } from './rules'
import { createInitialBoard } from './sfen'
import type { BoardState, Move, Player } from './types'
import { HAND_PIECE_TYPES } from './types'

/** 終局の理由 */
export type GameEndReason =
  /** 詰み（指せる手がない場合も含む） */
  | 'checkmate'
  /** 投了 */
  | 'resign'
  /** 千日手（同一局面4回）で引き分け */
  | 'sennichite'
  /** 連続王手の千日手（王手をかけ続けた側の負け） */
  | 'perpetualCheck'

/** 終局の結果。winner が null なら引き分け */
export interface GameResult {
  winner: Player | null
  reason: GameEndReason
}

/** 1局の記録 */
export interface GameRecord {
  /** states[0] が開始局面、states[k] は k 手目のあとの局面 */
  states: BoardState[]
  /** moves[k] は k+1 手目 */
  moves: Move[]
  /** checks[k] は k+1 手目が王手だったか */
  checks: boolean[]
  /** 局面のキー（千日手判定用）。keys[k] は states[k] のキー */
  keys: string[]
  result: GameResult | null
}

/** 千日手になる同一局面の回数 */
export const SENNICHITE_REPETITIONS = 4

export function opponentOf(player: Player): Player {
  return player === 'sente' ? 'gote' : 'sente'
}

const PIECE_CODE: Record<string, string> = {
  fu: 'p',
  kyo: 'l',
  kei: 'n',
  gin: 's',
  kin: 'g',
  kaku: 'b',
  hi: 'r',
  ou: 'k',
  to: 'P',
  narikyo: 'L',
  narikei: 'N',
  narigin: 'S',
  uma: 'B',
  ryu: 'R',
}

/**
 * 局面のキー（盤・持ち駒・手番）。同じ局面なら同じ文字列になる
 */
export function positionKey(state: BoardState): string {
  let key = ''
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      if (!piece) {
        key += '.'
      } else {
        key += (piece.owner === 'sente' ? '+' : '-') + PIECE_CODE[piece.type]
      }
    }
  }
  for (const player of ['sente', 'gote'] as const) {
    key += '|'
    for (const type of HAND_PIECE_TYPES) {
      key += state.capturedPieces[player][type] ?? 0
    }
  }
  return `${key}|${state.turn}`
}

/** 対局を始める（既定は平手の初期局面、先手番） */
export function createGame(initial: BoardState = createInitialBoard()): GameRecord {
  return {
    states: [initial],
    moves: [],
    checks: [],
    keys: [positionKey(initial)],
    result: null,
  }
}

/** いまの局面 */
export function currentState(game: GameRecord): BoardState {
  return game.states[game.states.length - 1]
}

/** 2つの手が同じか */
export function isSameMove(a: Move, b: Move): boolean {
  if (a.type !== b.type || a.to.row !== b.to.row || a.to.col !== b.to.col) return false
  if (a.type === 'drop' && b.type === 'drop') return a.piece === b.piece
  if (a.type === 'move' && b.type === 'move') {
    return a.from.row === b.from.row && a.from.col === b.from.col && a.promote === b.promote
  }
  return false
}

/** 手番の側にとって合法な手か（行き所のない駒・二歩・打ち歩詰め・自玉への王手放置を含めて判定） */
export function isLegalMove(state: BoardState, move: Move): boolean {
  return getAllLegalMoves(state, state.turn).some((m) => isSameMove(m, move))
}

/**
 * 千日手の判定（いまの局面が4回目かどうか）
 *
 * 連続王手の千日手: 最初に同じ局面になってから今までの手が、片方の側すべて王手なら、その側の負け。
 */
export function detectRepetition(game: GameRecord): GameResult | null {
  const lastIndex = game.keys.length - 1
  const key = game.keys[lastIndex]
  let count = 0
  let firstIndex = lastIndex
  for (let i = lastIndex; i >= 0; i--) {
    if (game.keys[i] === key) {
      count++
      firstIndex = i
    }
  }
  if (count < SENNICHITE_REPETITIONS) return null

  // firstIndex の局面のあとに指された手: moves[firstIndex .. lastIndex-1]
  // moves[k] を指したのは states[k].turn の側
  const allChecks: Record<Player, boolean> = { sente: true, gote: true }
  const hasMoves: Record<Player, boolean> = { sente: false, gote: false }
  for (let k = firstIndex; k < lastIndex; k++) {
    const mover = game.states[k].turn
    hasMoves[mover] = true
    if (!game.checks[k]) allChecks[mover] = false
  }
  for (const player of ['sente', 'gote'] as const) {
    if (hasMoves[player] && allChecks[player]) {
      return { winner: opponentOf(player), reason: 'perpetualCheck' }
    }
  }
  return { winner: null, reason: 'sennichite' }
}

/**
 * 手を指す。合法でない手・終局後の手は例外にする
 *
 * 指したあと、相手に指せる手がなければ詰み（指した側の勝ち）。
 * 打ち歩詰めは合法手に入らないので、歩を打って詰ませることはない。
 */
export function playMove(game: GameRecord, move: Move): GameRecord {
  if (game.result) throw new Error('Game is already over')
  const state = currentState(game)
  if (!isLegalMove(state, move)) throw new Error('Illegal move')
  return playMoveUnchecked(game, move)
}

/**
 * 手を指す（合法かどうかの確認を省く。CPU が合法手から選んだ手に使う）
 */
export function playMoveUnchecked(game: GameRecord, move: Move): GameRecord {
  const state = currentState(game)
  const mover = state.turn
  const next = applyMove(state, move)
  const opponent = opponentOf(mover)
  const givesCheck = isCheck(next.board, opponent)

  const record: GameRecord = {
    states: [...game.states, next],
    moves: [...game.moves, move],
    checks: [...game.checks, givesCheck],
    keys: [...game.keys, positionKey(next)],
    result: null,
  }

  if (!hasAnyLegalMove(next, opponent)) {
    record.result = { winner: mover, reason: 'checkmate' }
    return record
  }
  record.result = detectRepetition(record)
  return record
}

/** 投了する */
export function resign(game: GameRecord, player: Player): GameRecord {
  if (game.result) return game
  return { ...game, result: { winner: opponentOf(player), reason: 'resign' } }
}

/**
 * 待った: count 手ぶん戻す（終局していても戻せる）
 */
export function undoMoves(game: GameRecord, count: number): GameRecord {
  const n = Math.max(0, Math.min(count, game.moves.length))
  if (n === 0 && !game.result) return game
  const length = game.states.length - n
  return {
    states: game.states.slice(0, length),
    moves: game.moves.slice(0, length - 1),
    checks: game.checks.slice(0, length - 1),
    keys: game.keys.slice(0, length),
    result: null,
  }
}

/**
 * プレイヤーの「待った」で戻す手数
 *
 * いまプレイヤーの手番なら、CPU の手と自分の手の2手。
 * CPU の手番（考えている途中）か、自分の手で終局したなら自分の手の1手。
 * 戻した先がプレイヤーの手番になるように数える。
 */
export function undoCountForPlayer(game: GameRecord, player: Player): number {
  const moves = game.moves.length
  if (moves === 0) return 0
  const turn = currentState(game).turn
  const count = turn === player ? 2 : 1
  if (count > moves) {
    // 先手が CPU で、CPU の初手しか指されていない
    return 0
  }
  return count
}
