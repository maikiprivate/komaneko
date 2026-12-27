/**
 * CPU 同士の対局（強さの段階の確かめ用。アプリからは使わない）
 */

import { type GameResult, createGame, currentState, playMoveUnchecked } from '../shogi/game'
import type { Player } from '../shogi/types'
import { type Rng, chooseMove } from './chooseMove'
import type { CpuLevelId } from './levels'

export interface SelfPlayResult {
  /** 勝った側。引き分け・手数切れは null */
  winner: Player | null
  reason: GameResult['reason'] | 'maxPlies'
  plies: number
  /** 1手にかかったいちばん長い時間（ミリ秒） */
  maxThinkMs: number
}

export function playCpuGame(
  sente: CpuLevelId,
  gote: CpuLevelId,
  rng: Rng,
  maxPlies = 300,
): SelfPlayResult {
  let game = createGame()
  let maxThinkMs = 0
  while (!game.result && game.moves.length < maxPlies) {
    const state = currentState(game)
    const level = state.turn === 'sente' ? sente : gote
    const start = Date.now()
    const move = chooseMove(state, level, { rng })
    maxThinkMs = Math.max(maxThinkMs, Date.now() - start)
    if (!move) break
    game = playMoveUnchecked(game, move)
  }
  if (game.result) {
    return { ...game.result, plies: game.moves.length, maxThinkMs }
  }
  return { winner: null, reason: 'maxPlies', plies: game.moves.length, maxThinkMs }
}
