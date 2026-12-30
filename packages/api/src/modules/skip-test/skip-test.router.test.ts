/**
 * 飛び級テストのルーターのテスト（認証・管理者権限が必須であること）
 */

import { describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'

describe('SkipTestRouter', () => {
  const routes: [string, string, unknown?][] = [
    ['GET', '/api/skip-test/courses'],
    ['POST', '/api/skip-test/start', { courseId: 'c1' }],
    ['POST', '/api/skip-test/attempts/a1/answer', { problemIndex: 0, moves: ['7g7f'] }],
    ['POST', '/api/skip-test/attempts/a1/abandon'],
    ['GET', '/api/admin/skip-test/courses'],
    ['PUT', '/api/admin/skip-test/courses/c1', { enabled: true }],
    ['POST', '/api/admin/skip-test/import', {}],
    ['GET', '/api/admin/skip-test/attempts'],
  ]

  for (const [method, url, payload] of routes) {
    it(`${method} ${url} は認証なしで401`, async () => {
      const app = await buildApp()
      const response = await app.inject({
        method: method as 'GET' | 'POST' | 'PUT',
        url,
        ...(payload !== undefined && { payload: payload as object }),
      })
      expect(response.statusCode).toBe(401)
    })
  }
})
