/**
 * 詰将棋の正解手順を求める（間違えたあとに見せる用）
 *
 * 問題には正解手順が入っていないので、端末のソルバーで読む。
 * - 攻め方: いちばん早く詰む王手
 * - 玉方: 詰将棋画面と同じ応手（いちばん長く粘る手。chooseDefense）
 *
 * 1手詰め・3手詰めなら一瞬で読み終わる。
 */

import { applyMove } from '../shogi/moveGenerator'
import { parseSfen } from '../shogi/sfen'
import type { BoardState, Move } from '../shogi/types'
import { chooseDefense } from './defense'
import { MateSolver, SearchLimitError } from './mateSolver'

/** 解答の1手（hooks/useSolutionPlayer の SolutionMove と同じ形） */
export interface SolutionStep {
  from?: { row: number; col: number }
  to: { row: number; col: number }
  piece?: string
  promote?: boolean
}

/** 正解手順を読むときの局面の数の上限 */
const SOLUTION_NODE_LIMIT = 500_000

/** lib/shogi の Move を解答の1手にする */
export function toSolutionStep(move: Move): SolutionStep {
  if (move.type === 'drop') return { to: move.to, piece: move.piece }
  return { from: move.from, to: move.to, promote: move.promote }
}

/**
 * 正解手順（攻め方・玉方の手を交互に）を返す。読み切れなければ null
 *
 * @param sfen 問題の局面
 * @param moveCount 手数（3手詰めなら 3）
 */
export function findSolutionMoves(sfen: string, moveCount: number): Move[] | null {
  let state: BoardState = parseSfen(sfen)
  const attacker = state.turn
  const defender = attacker === 'sente' ? 'gote' : 'sente'
  const moves: Move[] = []

  try {
    for (let remaining = moveCount; remaining >= 1; remaining -= 2) {
      // 攻め方の手（残りの手数以内で詰む、いちばん早い王手）
      const solver = new MateSolver(state, { nodeLimit: SOLUTION_NODE_LIMIT })
      const found = solver.fastestMatingMove(remaining)
      if (!found) return null
      const attack = solver.pos.toMove(found.move)
      moves.push(attack)
      state = applyMove(state, attack)
      if (found.depth === 1) return moves

      // 玉方の手（詰将棋画面と同じ選び方。ただし読み切る）
      const defense = chooseDefense({ ...state, turn: defender }, defender, remaining - 2, {
        nodeLimit: SOLUTION_NODE_LIMIT,
        timeLimitMs: 2000,
      })
      if (!defense) return moves
      moves.push(defense.move)
      state = applyMove(state, defense.move)
    }
  } catch (error) {
    if (error instanceof SearchLimitError) return null
    throw error
  }
  return null
}
