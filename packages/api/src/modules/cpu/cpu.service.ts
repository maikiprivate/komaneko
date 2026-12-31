/**
 * サーバーの CPU（やねうら王）のサービス
 *
 * 1. 局面と指し手を確かめる（正しくない手・終わった局面は受けない）
 * 2. エンジンを借りて、段の局面数・候補手の数で読ませる
 * 3. 候補手から段の温度・損の上限で1手選ぶ
 */

import { AppError } from '../../shared/errors/AppError.js'
import { SERVER_CPU_LEVELS, type ServerCpuLevelId, pickCandidate } from './cpu.levels.js'
import { toUsiPosition } from './cpu.position.js'
import type { CpuMoveInput } from './cpu.schema.js'
import type { EnginePool, PoolStats } from './engine-pool.js'

export interface CpuMoveResult {
  /** CPU の指し手（USI）。'resign' は投了 */
  move: string
  level: ServerCpuLevelId
  /** 選んだ手の点数（CPU から見て。詰みは ±100000 近く） */
  score: number
  /** いちばんよいと読んだ手 */
  bestMove: string
  bestScore: number
  /** 読んだ局面の数・時間 */
  nodes: number
  elapsedMs: number
}

export class CpuService {
  constructor(
    private readonly pool: Pick<EnginePool, 'run' | 'stats'>,
    private readonly rng: () => number = Math.random,
  ) {}

  stats(): PoolStats {
    return this.pool.stats()
  }

  async getMove(input: CpuMoveInput): Promise<CpuMoveResult> {
    const level = SERVER_CPU_LEVELS[input.level]
    const { position } = toUsiPosition(input)
    const result = await this.pool.run((engine) =>
      engine.search({
        position,
        moves: input.moves,
        nodes: level.nodes,
        timeMs: level.timeMs,
        multipv: level.multipv,
      }),
    )
    const best = result.candidates[0]
    const chosen = pickCandidate(result.candidates, level, this.rng)
    if (!chosen || !best) {
      // 指せる手がない（詰んでいる）
      if (result.bestmove === 'resign' || result.bestmove === 'win') {
        throw new AppError('CPU_GAME_OVER')
      }
      // 候補手が出なかった（読む量がとても少ないとき）。エンジンの最善手を使う
      return {
        move: result.bestmove,
        level: level.id,
        score: 0,
        bestMove: result.bestmove,
        bestScore: 0,
        nodes: result.nodes,
        elapsedMs: result.elapsedMs,
      }
    }
    return {
      move: chosen.move,
      level: level.id,
      score: chosen.score,
      bestMove: best.move,
      bestScore: best.score,
      nodes: result.nodes,
      elapsedMs: result.elapsedMs,
    }
  }
}
