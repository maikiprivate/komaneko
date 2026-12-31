/**
 * 総当たり（bruteForce.ts）で使う、管理画面の盤のルールの小さな橋渡し
 */

import { makeDrop, makeMove } from '../shogi/moveGenerator'
import { parseSfen as parseAdminSfen } from '../shogi/sfen'
import type { BoardState, Move, Player } from '../shogi/types'

export function parseSfen(sfen: string): BoardState {
  return parseAdminSfen(sfen)
}

/** 手を指した局面（手番は mover の相手にする） */
export function applyMove(state: BoardState, move: Move, mover: Player): BoardState {
  const next =
    move.type === 'drop'
      ? makeDrop(state, move.piece, move.to, mover)
      : makeMove(state, move.from, move.to, move.promote)
  return { ...next, turn: mover === 'sente' ? 'gote' : 'sente' }
}
