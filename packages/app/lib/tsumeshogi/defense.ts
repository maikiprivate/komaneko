/**
 * 詰将棋画面の玉方（相手）の応手
 *
 * ソルバー（mateSolver.ts）で読み、詰みをいちばん長く逃れる手（最長の応手）を選ぶ。
 * 同じだけ粘れる手が複数あるときは、これまでの応手の優先順（lib/shogi/ai.ts の sortEvasions:
 * 玉で取る > ほかの駒で取る > 玉が逃げる > 合駒）で先のものを選ぶ。
 *
 * 端末の中で動くので、読む局面の数と時間に上限を付ける。上限に達したら、読み終えた深さまでで
 * いちばん長く粘れる手を選ぶ（7手詰めで1手 200ms 以内が目安）。
 *
 * このファイルは相対パスだけで import する（api のスクリプトから tsx で読むため）。
 */

import { encodeMove } from '../cpu/engine/position'
import { sortEvasions } from '../shogi/ai'
import type { BoardState, Move, Player } from '../shogi/types'
import { MateSolver } from './mateSolver'

/** 1手で読む局面の数の上限（シミュレータの Hermes で約4万局面/秒） */
export const DEFENSE_NODE_LIMIT = 6000
/** 1手で読む時間の上限（ミリ秒） */
export const DEFENSE_TIME_LIMIT_MS = 150

export interface DefenseOptions {
  nodeLimit?: number
  timeLimitMs?: number
}

export interface DefenseResult {
  move: Move
  /** 選んだ手のあと、攻め方が最短で何手で詰ませられるか（逃れる・読み切れないときは null） */
  mateIn: number | null
  /** 上限に達せず読み切れたか */
  complete: boolean
  /** 読んだ局面の数 */
  nodes: number
}

/**
 * 玉方の応手を選ぶ
 *
 * @param state 攻め方が指したあとの盤面（手番は玉方）
 * @param defender 玉方
 * @param remainingPlies 玉方が指したあと、攻め方に残っている手数（例: 7手詰めの1手目のあとなら 5）
 * @returns 指せる手がなければ null（詰み）
 */
export function chooseDefense(
  state: BoardState,
  defender: Player,
  remainingPlies: number,
  options: DefenseOptions = {},
): DefenseResult | null {
  const ordered = sortEvasions(state, defender)
  if (ordered.length === 0) return null
  if (remainingPlies < 1 || ordered.length === 1) {
    return { move: ordered[0], mateIn: null, complete: true, nodes: 0 }
  }

  const solver = new MateSolver(
    { ...state, turn: defender },
    {
      nodeLimit: options.nodeLimit ?? DEFENSE_NODE_LIMIT,
      deadline: Date.now() + (options.timeLimitMs ?? DEFENSE_TIME_LIMIT_MS),
    },
  )
  const codes = ordered.map(encodeMove)
  const result = solver.longestDefense(codes, remainingPlies)
  if (!result) return null
  const move = ordered[codes.indexOf(result.move)]
  return { move, mateIn: result.mateIn, complete: result.complete, nodes: solver.nodes }
}
