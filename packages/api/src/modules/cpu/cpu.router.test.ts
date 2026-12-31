/**
 * サーバーの CPU ルーターのテスト（設定がなければ出ない・認証が必須）
 */

import { describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { EnginePool } from './engine-pool.js'

const fakePool = () =>
  new EnginePool({
    size: 1,
    maxQueue: 1,
    queueTimeoutMs: 100,
    create: async () => {
      throw new Error('使わない')
    },
  })

describe('CpuRouter', () => {
  it('プールがなければ /api/cpu は出ない（404）', async () => {
    const app = await buildApp({ cpuPool: null })
    const response = await app.inject({ method: 'POST', url: '/api/cpu/move', payload: {} })
    expect(response.statusCode).toBe(404)
    await app.close()
  })

  it('POST /api/cpu/move は認証なしで401', async () => {
    const app = await buildApp({ cpuPool: fakePool() })
    const response = await app.inject({
      method: 'POST',
      url: '/api/cpu/move',
      payload: { level: 'oyo', moves: [] },
    })
    expect(response.statusCode).toBe(401)
    await app.close()
  })

  it('GET /api/cpu/levels は認証なしで401', async () => {
    const app = await buildApp({ cpuPool: fakePool() })
    const response = await app.inject({ method: 'GET', url: '/api/cpu/levels' })
    expect(response.statusCode).toBe(401)
    await app.close()
  })
})
