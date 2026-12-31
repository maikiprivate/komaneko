/**
 * 参考棋譜ルーターのテスト（手元だけ出す・認証が必須）
 */

import { afterEach, describe, expect, it } from 'vitest'

import { buildApp } from '../../../app.js'
import { isKifuEnabled } from './kifu.enabled.js'

const saved = { ...process.env }

afterEach(() => {
  process.env = { ...saved }
})

describe('isKifuEnabled', () => {
  it('KIFU_DATABASE_URL があり、本番でないときだけ', () => {
    expect(isKifuEnabled({ KIFU_DATABASE_URL: 'postgresql://x' })).toBe(true)
    expect(isKifuEnabled({})).toBe(false)
    expect(isKifuEnabled({ KIFU_DATABASE_URL: 'postgresql://x', NODE_ENV: 'production' })).toBe(
      false,
    )
    expect(
      isKifuEnabled({ KIFU_DATABASE_URL: 'postgresql://x', FLY_APP_NAME: 'komaneko-api' }),
    ).toBe(false)
  })
})

describe('adminKifuRouter', () => {
  it('参考棋譜の DB がなければ API を出さない（404）', async () => {
    Reflect.deleteProperty(process.env, 'KIFU_DATABASE_URL')
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/api/admin/kifu' })
    expect(response.statusCode).toBe(404)
  })

  it('本番では、参考棋譜の DB があっても出さない（404）', async () => {
    process.env.KIFU_DATABASE_URL = 'postgresql://localhost/none'
    process.env.NODE_ENV = 'production'
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/api/admin/kifu/counts' })
    expect(response.statusCode).toBe(404)
  })

  const routes: [string, string, unknown?][] = [
    ['GET', '/api/admin/kifu'],
    ['GET', '/api/admin/kifu/counts'],
    ['GET', '/api/admin/kifu/strategies'],
    ['GET', '/api/admin/kifu/k1'],
    ['POST', '/api/admin/kifu/preview', { text: 'position startpos moves 7g7f' }],
    ['POST', '/api/admin/kifu', { text: 'position startpos moves 7g7f', sourceNote: 'x' }],
    ['DELETE', '/api/admin/kifu/k1'],
  ]

  for (const [method, url, payload] of routes) {
    it(`手元では ${method} ${url} を出し、認証なしで401`, async () => {
      process.env.KIFU_DATABASE_URL = 'postgresql://localhost/none'
      const app = await buildApp()
      const response = await app.inject({
        method: method as 'GET' | 'POST' | 'DELETE',
        url,
        ...(payload !== undefined && { payload: payload as object }),
      })
      expect(response.statusCode).toBe(401)
    })
  }
})
