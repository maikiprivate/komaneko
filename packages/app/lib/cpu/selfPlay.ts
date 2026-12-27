/**
 * CPU 同士の対局（強さの段階の確かめ用。アプリからは使わない）
 */

import {
  type GameRecord,
  type GameResult,
  createGame,
  currentState,
  playMoveUnchecked,
} from '../shogi/game'
import type { BoardState, Move, Player } from '../shogi/types'
import { type Rng, chooseMove, createSeededRng } from './chooseMove'
import type { CpuLevelId } from './levels'

/** 対局する CPU（新しい段のほか、比較用に以前の CPU も渡せる） */
export interface CpuPlayer {
  name: string
  choose: (state: BoardState, game: GameRecord, rng: Rng) => Move | null
}

export function levelPlayer(id: CpuLevelId): CpuPlayer {
  return { name: id, choose: (state, game, rng) => chooseMove(state, id, { rng, game }) }
}

export interface SelfPlayResult {
  /** 勝った側。引き分け・手数切れは null */
  winner: Player | null
  reason: GameResult['reason'] | 'maxPlies'
  plies: number
  /** 1手にかかったいちばん長い時間（ミリ秒） */
  maxThinkMs: number
  /** 先手・後手それぞれの考えた時間の合計と手数 */
  thinkMs: Record<Player, number>
  thinkCount: Record<Player, number>
}

/**
 * 1局指す。maxPlies 手で終わらなければ、駒の損得が大きく開いていても引き分け扱い
 */
export function playCpuGame(
  sente: CpuPlayer | CpuLevelId,
  gote: CpuPlayer | CpuLevelId,
  rng: Rng,
  maxPlies = 300,
): SelfPlayResult {
  const players: Record<Player, CpuPlayer> = {
    sente: typeof sente === 'string' ? levelPlayer(sente) : sente,
    gote: typeof gote === 'string' ? levelPlayer(gote) : gote,
  }
  let game = createGame()
  let maxThinkMs = 0
  const thinkMs = { sente: 0, gote: 0 }
  const thinkCount = { sente: 0, gote: 0 }
  while (!game.result && game.moves.length < maxPlies) {
    const state = currentState(game)
    const start = Date.now()
    const move = players[state.turn].choose(state, game, rng)
    const elapsed = Date.now() - start
    maxThinkMs = Math.max(maxThinkMs, elapsed)
    thinkMs[state.turn] += elapsed
    thinkCount[state.turn]++
    if (!move) break
    game = playMoveUnchecked(game, move)
  }
  const stats = { plies: game.moves.length, maxThinkMs, thinkMs, thinkCount }
  if (game.result) return { ...game.result, ...stats }
  return { winner: null, reason: 'maxPlies', ...stats }
}

/** a が b に何局勝ったか（先後を入れ替えて games 局） */
export function matchUp(
  a: CpuPlayer | CpuLevelId,
  b: CpuPlayer | CpuLevelId,
  games: number,
  seed: number,
) {
  let wins = 0
  let losses = 0
  let draws = 0
  for (let i = 0; i < games; i++) {
    const rng = createSeededRng(seed + i)
    const aIsSente = i % 2 === 0
    const result = aIsSente ? playCpuGame(a, b, rng) : playCpuGame(b, a, rng)
    if (result.winner === null) draws++
    else if ((result.winner === 'sente') === aIsSente) wins++
    else losses++
  }
  return { wins, losses, draws }
}
