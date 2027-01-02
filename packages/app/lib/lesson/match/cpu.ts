/**
 * 駒猫の手のしぼり（対局のステップ）
 *
 * - はじめの決まった手（cpuOpening）: 駒猫の i 手目は、i 番目の候補のうち指せる手だけ
 * - 動かしてよい駒（cpuPieces）: その駒を動かす手・打つ手だけ（成り駒は元の駒として数える）
 * どちらも、しぼった手が1つも指せなければ、しぼらない（駒猫は必ず指す）。
 * 返した関数は CPU の手の選び方（chooseMove の allowMove）に渡す。
 */

import type { MatchPiece, MatchStepContent } from '@komaneko/shared'

import { type GameRecord, currentState } from '../../shogi/game'
import { unpromote } from '../../shogi/moveGenerator'
import { getAllLegalMoves } from '../../shogi/rules'
import type { Move, Player } from '../../shogi/types'

import { moveToUsi } from './usi'

export type MoveFilter = (move: Move) => boolean

/** いまの駒猫の手番でのしぼり（しぼらないときは undefined） */
export function cpuMoveFilter(
  content: Pick<MatchStepContent, 'cpuPieces' | 'cpuOpening'>,
  game: GameRecord,
  cpuSide: Player,
): MoveFilter | undefined {
  const state = currentState(game)
  const cpuIndex = game.moves.filter((_, k) => game.states[k].turn === cpuSide).length
  const candidates = content.cpuOpening?.[cpuIndex]
  const pieces = content.cpuPieces
  if (!candidates?.length && !pieces?.length) return undefined
  const legal = getAllLegalMoves(state, cpuSide)

  if (candidates?.length) {
    const set = new Set(candidates)
    const opening: MoveFilter = (m) => set.has(moveToUsi(m))
    if (legal.some(opening)) return opening
  }
  if (pieces?.length) {
    const byPiece: MoveFilter = (m) => pieces.includes(unpromote(m.piece) as MatchPiece)
    if (legal.some(byPiece)) return byPiece
  }
  return undefined
}
