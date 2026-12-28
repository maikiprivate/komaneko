/**
 * 詰将棋ソルバー（アプリの lib/tsumeshogi/mateSolver.ts）を、SFEN から使えるようにしたもの
 *
 * 攻め方は王手だけ、玉方はすべての合法手（合駒・無駄合も1手と数える）。打ち歩詰めは反則。
 */

import { AppMateSolver, SearchLimitError, appParseSfen } from './appBridge'

export { SearchLimitError as NodeLimitError }

export interface SolverOptions {
  /** 読む局面の数の上限（既定 200万） */
  nodeLimit?: number
}

export class MateSolver extends AppMateSolver {
  /** はじめの局面の手番（攻め方） */
  readonly attacker: number

  constructor(sfen: string, options: SolverOptions = {}) {
    super(appParseSfen(sfen), { nodeLimit: options.nodeLimit })
    this.attacker = this.pos.side
  }
}
