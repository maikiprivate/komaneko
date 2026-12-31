/**
 * エンジンのプールのテスト（順番待ち・混雑・落ちたときの作り直し）
 */

import { describe, expect, it } from 'vitest'

import { AppError } from '../../shared/errors/AppError.js'
import { EnginePool, type PoolEngine } from './engine-pool.js'
import { UsiEngineError, type UsiSearchResult } from './usi-engine.js'

class FakeEngine implements PoolEngine {
  isAlive = true
  constructor(readonly id: number) {}
  async search(): Promise<UsiSearchResult> {
    return { bestmove: '7g7f', candidates: [], nodes: 1, elapsedMs: 1, stoppedByTime: false }
  }
  async quit() {
    this.isAlive = false
  }
  kill() {
    this.isAlive = false
  }
}

function makePool(overrides: Partial<ConstructorParameters<typeof EnginePool>[0]> = {}) {
  const created: FakeEngine[] = []
  const pool = new EnginePool({
    size: 1,
    maxQueue: 2,
    queueTimeoutMs: 1_000,
    restartBackoffMs: 0,
    create: async () => {
      const e = new FakeEngine(created.length)
      created.push(e)
      return e
    },
    ...overrides,
  })
  return { pool, created }
}

const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('EnginePool', () => {
  it('同じプロセスを使い回す', async () => {
    const { pool, created } = makePool()
    const ids: number[] = []
    for (let i = 0; i < 3; i++) await pool.run(async (e) => ids.push((e as FakeEngine).id))
    expect(ids).toEqual([0, 0, 0])
    expect(created).toHaveLength(1)
  })

  it('ふさがっているときは順番待ちになり、来た順に動く', async () => {
    const { pool } = makePool()
    const gate = deferred()
    const order: string[] = []
    const first = pool.run(async () => {
      await gate.promise
      order.push('a')
    })
    const second = pool.run(async () => {
      order.push('b')
    })
    const third = pool.run(async () => {
      order.push('c')
    })
    await new Promise((r) => setTimeout(r, 10))
    expect(pool.stats()).toMatchObject({ busy: 1, queued: 2 })
    gate.resolve()
    await Promise.all([first, second, third])
    expect(order).toEqual(['a', 'b', 'c'])
    expect(pool.stats()).toMatchObject({ busy: 0, queued: 0 })
  })

  it('待つ人が多すぎると CPU_BUSY', async () => {
    const { pool } = makePool({ maxQueue: 1 })
    const gate = deferred()
    const first = pool.run(() => gate.promise)
    const second = pool.run(async () => {})
    await expect(pool.run(async () => {})).rejects.toMatchObject({ code: 'CPU_BUSY' })
    gate.resolve()
    await Promise.all([first, second])
  })

  it('待ちすぎると CPU_BUSY', async () => {
    const { pool } = makePool({ queueTimeoutMs: 20 })
    const gate = deferred()
    const first = pool.run(() => gate.promise)
    await expect(pool.run(async () => {})).rejects.toMatchObject({ code: 'CPU_BUSY' })
    gate.resolve()
    await first
  })

  it('エンジンが落ちたら CPU_ENGINE_UNAVAILABLE にして、次は作り直す', async () => {
    const { pool, created } = makePool()
    await expect(
      pool.run(async (e) => {
        e.kill()
        throw new UsiEngineError('落ちた')
      }),
    ).rejects.toMatchObject({ code: 'CPU_ENGINE_UNAVAILABLE' })
    const id = await pool.run(async (e) => (e as FakeEngine).id)
    expect(id).toBe(1)
    expect(created).toHaveLength(2)
    expect(pool.stats().restarts).toBe(1)
  })

  it('起動できないときは CPU_ENGINE_UNAVAILABLE', async () => {
    const pool = new EnginePool({
      size: 1,
      maxQueue: 1,
      queueTimeoutMs: 100,
      create: async () => {
        throw new UsiEngineError('起動できない')
      },
    })
    const err = await pool.run(async () => {}).catch((e) => e)
    expect(err).toBeInstanceOf(AppError)
    expect(err.code).toBe('CPU_ENGINE_UNAVAILABLE')
  })

  it('エンジン以外の失敗はそのまま投げる', async () => {
    const { pool } = makePool()
    await expect(
      pool.run(async () => {
        throw new AppError('CPU_GAME_OVER')
      }),
    ).rejects.toMatchObject({ code: 'CPU_GAME_OVER' })
  })
})
