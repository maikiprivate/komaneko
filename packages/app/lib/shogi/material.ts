/**
 * 駒の損得の浅い読み（取り合いまで）
 *
 * レッスンで間違えた手のあと、相手の「とがめる手」を選ぶのに使う。
 * レッスンの自動生成（packages/admin/scripts/lesson-autogen/material.ts）と同じ考え方:
 * - 取り合い: 取る手だけを最大 EXCHANGE_DEPTH 手まで続けたときの、手番側のいちばん大きい得（取らずにやめれば 0）
 * - 1手の点: その手で取った駒の価値 − 相手の取り合いの得（詰ませる手は MATE_GAIN）
 *
 * 乱数は使わない。同じ局面なら必ず同じ点になる。
 */

import { getPossibleMoves, getPromotionOptions, makeDrop, makeMove } from './moveGenerator'
import { PIECE_VALUES } from './pieceValue'
import { getAllLegalMoves, isCheckmate } from './rules'
import type { BoardState, Move, Player } from './types'

/** 取り合いを読む手の数 */
export const EXCHANGE_DEPTH = 4
/** 詰ませる手の点 */
export const MATE_GAIN = 1000

export function opponentOf(player: Player): Player {
  return player === 'sente' ? 'gote' : 'sente'
}

/** player が move を指した局面（打つ手の持ち主・手番を player にそろえる） */
export function applyFor(state: BoardState, move: Move, player: Player): BoardState {
  const turn: BoardState = { ...state, turn: player }
  if (move.type === 'move') return makeMove(turn, move.from, move.to, move.promote)
  return makeDrop(turn, move.piece, move.to, player)
}

/** player の手 move で取る相手の駒の価値（玉を取れるなら MATE_GAIN） */
export function takenValue(state: BoardState, move: Move, player: Player): number {
  if (move.type !== 'move') return 0
  const target = state.board[move.to.row][move.to.col]
  if (!target || target.owner === player) return 0
  return target.type === 'ou' ? MATE_GAIN : PIECE_VALUES[target.type]
}

/** player の駒を取る手（自玉の王手は見ない。取り合いの読みを速くするため） */
function captureMoves(state: BoardState, player: Player): Move[] {
  const moves: Move[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      if (!piece || piece.owner !== player) continue
      const from = { row, col }
      for (const to of getPossibleMoves(state.board, from, piece)) {
        const target = state.board[to.row][to.col]
        if (!target || target.owner === player) continue
        // 成れるなら成る方だけ読む（成りの価値は数えないので、どちらでも点は同じ）
        const options = getPromotionOptions(piece.type, from, to, player)
        const promote = options[options.length - 1]
        moves.push({ type: 'move', from, to, piece: piece.type, promote })
      }
    }
  }
  return moves
}

/** player が取る手だけを続けたときの、いちばん大きい得（取らずにやめれば 0） */
export function exchange(state: BoardState, player: Player, depth = EXCHANGE_DEPTH): number {
  if (depth <= 0) return 0
  let best = 0
  for (const m of captureMoves(state, player)) {
    const v = takenValue(state, m, player)
    if (v <= best) continue
    const next = applyFor(state, m, player)
    best = Math.max(best, v - exchange(next, opponentOf(player), depth - 1))
  }
  return best
}

/** player の1手 move の点 */
export function moveGain(state: BoardState, move: Move, player: Player): number {
  const next = applyFor(state, move, player)
  const enemy = opponentOf(player)
  if (isCheckmate({ ...next, turn: enemy }, enemy)) return MATE_GAIN
  return takenValue(state, move, player) - exchange(next, enemy)
}

/** player が次の1手で得られるいちばん大きい得（得になる手がなければ 0） */
export function bestMoveGain(state: BoardState, player: Player): number {
  let best = 0
  const enemy = opponentOf(player)
  for (const m of getAllLegalMoves({ ...state, turn: player }, player)) {
    if (takenValue(state, m, player) === 0) {
      // 取らない手の点は 0 以下なので、詰ませる手かどうかだけ見る
      const next = applyFor(state, m, player)
      if (isCheckmate({ ...next, turn: enemy }, enemy)) return MATE_GAIN
      continue
    }
    best = Math.max(best, moveGain(state, m, player))
    if (best >= MATE_GAIN) break
  }
  return best
}
