/**
 * 詰将棋 管理ルーターのテスト（認証が必須であること）
 */

import { describe, expect, it } from 'vitest'

import { buildApp } from '../../../app.js'

describe('AdminTsumeshogiRouter', () => {
  const routes: [string, string, unknown?][] = [
    ['GET', '/api/admin/tsumeshogi'],
    ['GET', '/api/admin/tsumeshogi/t1'],
    ['POST', '/api/admin/tsumeshogi', { sfen: '9/9/9/9/9/9/9/9/9 b -', moveCount: 1 }],
    ['PUT', '/api/admin/tsumeshogi/t1', { status: 'published' }],
    ['PUT', '/api/admin/tsumeshogi/reorder', { moveCount: 1, orderedIds: ['t1'] }],
    ['DELETE', '/api/admin/tsumeshogi/t1'],
  ]

  for (const [method, url, payload] of routes) {
    it(`${method} ${url} は認証なしで401`, async () => {
      const app = await buildApp()
      const response = await app.inject({
        method: method as 'GET' | 'POST' | 'PUT' | 'DELETE',
        url,
        ...(payload !== undefined && { payload: payload as object }),
      })
      expect(response.statusCode).toBe(401)
    })
  }
})
