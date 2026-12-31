/**
 * サーバーの CPU サービスのテスト（エンジンは偽物）
 */

import { describe, expect, it, vi } from 'vitest'

import { SERVER_CPU_LEVELS } from './cpu.levels.js'
import { CpuService } from './cpu.service.js'
import type { EnginePool, PoolEngine } from './engine-pool.js'
import type { UsiSearchOptions, UsiSearchResult } from './usi-engine.js'

function fakePool(result: UsiSearchResult) {
  const search = vi.fn(async (_opts: UsiSearchOptions) => result)
  const engine = {
    isAlive: true,
    search,
    quit: async () => {},
    kill: () => {},
  } as unknown as PoolEngine
  const pool: Pick<EnginePool, 'run' | 'stats'> = {
    run: (fn) => fn(engine),
    stats: () => ({ size: 1, busy: 0, queued: 0, restarts: 0 }),
  }
  return { pool, search }
}

const result: UsiSearchResult = {
  bestmove: '7g7f',
  candidates: [
    { rank: 1, score: 50, move: '7g7f', pv: ['7g7f'], depth: 3 },
    { rank: 2, score: 20, move: '2g2f', pv: ['2g2f'], depth: 3 },
    { rank: 3, score: -3000, move: '9g9f', pv: ['9g9f'], depth: 3 },
  ],
  nodes: 400,
  elapsedMs: 3,
  stoppedByTime: false,
}

describe('CpuService.getMove', () => {
  it('段の局面数・候補手の数でエンジンに聞く', async () => {
    const { pool, search } = fakePool(result)
    const service = new CpuService(pool, () => 0)
    await service.getMove({ level: 'jokyu', moves: ['7g7f', '3c3d'] })
    const level = SERVER_CPU_LEVELS.jokyu
    expect(search).toHaveBeenCalledWith({
      position: 'startpos',
      moves: ['7g7f', '3c3d'],
      nodes: level.nodes,
      timeMs: level.timeMs,
      multipv: level.multipv,
    })
  })

  it('候補から選んだ手と、いちばんよい手を返す', async () => {
    const { pool } = fakePool(result)
    // 乱数がいちばん大きいとき: 損の上限の中で、いちばん悪い手
    const r = await new CpuService(pool, () => 0.999999).getMove({ level: 'oyo', moves: [] })
    expect(r.move).toBe('2g2f')
    expect(r.bestMove).toBe('7g7f')
    expect(r.score).toBe(20)
  })

  it('正しくない手順はエンジンに聞く前に断る', async () => {
    const { pool, search } = fakePool(result)
    await expect(
      new CpuService(pool).getMove({ level: 'oyo', moves: ['7g7f', '7g7f'] }),
    ).rejects.toMatchObject({
      code: 'CPU_ILLEGAL_POSITION',
    })
    expect(search).not.toHaveBeenCalled()
  })

  it('指す手がない（エンジンが投了）なら CPU_GAME_OVER', async () => {
    const { pool } = fakePool({ ...result, bestmove: 'resign', candidates: [] })
    await expect(new CpuService(pool).getMove({ level: 'oyo', moves: [] })).rejects.toMatchObject({
      code: 'CPU_GAME_OVER',
    })
  })
})
