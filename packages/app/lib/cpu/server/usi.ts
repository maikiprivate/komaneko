/**
 * アプリの指し手（lib/shogi/types.ts の Move）と USI の指し手（"7g7f" "2b3c+" "P*5e"）の変換
 *
 * サーバーの CPU（やねうら王）とは USI の指し手でやりとりする。
 */

import { getAllLegalMoves } from '../../shogi/rules'
import type { BoardState, Move, PieceType, Position } from '../../shogi/types'

const RANKS = 'abcdefghi'

const DROP_LETTER: Partial<Record<PieceType, string>> = {
  fu: 'P',
  kyo: 'L',
  kei: 'N',
  gin: 'S',
  kin: 'G',
  kaku: 'B',
  hi: 'R',
}

/** row 0 = 一段目、col 0 = 9筋 */
function square(pos: Position): string {
  return `${9 - pos.col}${RANKS[pos.row]}`
}

function parseSquare(file: string, rank: string): Position | null {
  const col = 9 - Number.parseInt(file, 10)
  const row = RANKS.indexOf(rank)
  if (Number.isNaN(col) || col < 0 || col > 8 || row < 0) return null
  return { row, col }
}

/** アプリの指し手を USI にする */
export function toUsiMove(move: Move): string {
  if (move.type === 'drop') return `${DROP_LETTER[move.piece] ?? '?'}*${square(move.to)}`
  return `${square(move.from)}${square(move.to)}${move.promote ? '+' : ''}`
}

/**
 * USI の指し手を、この局面で指せるアプリの指し手にする
 * 指せない手・読めない手なら null（サーバーがおかしな手を返したときに盤を壊さない）
 */
export function fromUsiMove(state: BoardState, usi: string): Move | null {
  const legal = getAllLegalMoves(state, state.turn)
  if (usi[1] === '*') {
    const to = parseSquare(usi[2] ?? '', usi[3] ?? '')
    if (!to || usi.length !== 4) return null
    return (
      legal.find(
        (m) =>
          m.type === 'drop' &&
          DROP_LETTER[m.piece] === usi[0] &&
          m.to.row === to.row &&
          m.to.col === to.col,
      ) ?? null
    )
  }
  const from = parseSquare(usi[0] ?? '', usi[1] ?? '')
  const to = parseSquare(usi[2] ?? '', usi[3] ?? '')
  const promote = usi[4] === '+'
  if (!from || !to || usi.length !== (promote ? 5 : 4)) return null
  return (
    legal.find(
      (m) =>
        m.type === 'move' &&
        m.from.row === from.row &&
        m.from.col === from.col &&
        m.to.row === to.row &&
        m.to.col === to.col &&
        m.promote === promote,
    ) ?? null
  )
}
