/**
 * 手と USI（"7g7f"・"2b8h+"・"P*5e"）の行き来
 *
 * 対局のステップのお手本・はじめの駒猫の手は USI で書く。
 */

import { getAllLegalMoves } from '../../shogi/rules'
import type { BoardState, Move, PieceType, Position } from '../../shogi/types'

const DROP_LETTER: Partial<Record<PieceType, string>> = {
  fu: 'P',
  kyo: 'L',
  kei: 'N',
  gin: 'S',
  kin: 'G',
  kaku: 'B',
  hi: 'R',
}

/** 盤の位置を USI のマス（"5e"）にする */
export function squareToUsi(pos: Position): string {
  return `${9 - pos.col}${String.fromCharCode(97 + pos.row)}`
}

/** USI のマスを盤の位置にする（形が違えば null） */
export function usiToSquare(square: string): Position | null {
  if (!/^[1-9][a-i]$/.test(square)) return null
  return { row: square.charCodeAt(1) - 97, col: 9 - Number(square[0]) }
}

/** 手を USI にする */
export function moveToUsi(move: Move): string {
  if (move.type === 'drop') return `${DROP_LETTER[move.piece] ?? '?'}*${squareToUsi(move.to)}`
  return `${squareToUsi(move.from)}${squareToUsi(move.to)}${move.promote ? '+' : ''}`
}

/** USI の手を、その局面で手番の側が指せる手にする（指せなければ null） */
export function usiToMove(state: BoardState, usi: string): Move | null {
  return getAllLegalMoves(state, state.turn).find((m) => moveToUsi(m) === usi) ?? null
}
