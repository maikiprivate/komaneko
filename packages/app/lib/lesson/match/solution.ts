/**
 * 対局のステップのお手本（USI の手の並び）を盤で進める
 */

import { type GameRecord, createGame, currentState, playMoveUnchecked } from '../../shogi/game'
import { parseSfen } from '../../shogi/sfen'

import { usiToMove } from './usi'

export interface SolutionLine {
  /** お手本を進めた対局の記録（指せなかった手の手前まで） */
  game: GameRecord
  /** 指せなかった手の番号（0 始まり）。すべて指せたら null */
  illegalAt: number | null
}

/** 局面からお手本の手を順に指す */
export function playSolution(sfen: string, solution: readonly string[]): SolutionLine {
  let game = createGame(parseSfen(sfen))
  for (const [i, usi] of solution.entries()) {
    if (game.result) return { game, illegalAt: i }
    const move = usiToMove(currentState(game), usi)
    if (!move) return { game, illegalAt: i }
    game = playMoveUnchecked(game, move)
  }
  return { game, illegalAt: null }
}
