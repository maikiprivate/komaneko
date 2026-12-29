/**
 * 今日の1問ルーターのテスト（認証が必須であること）
 */

import { describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'

describe('DailyRouter', () => {
  it('GET /api/daily/today は認証なしで401', async () => {
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/api/daily/today' })
    expect(response.statusCode).toBe(401)
  })

  it('POST /api/daily/record は認証なしで401', async () => {
    const app = await buildApp()
    const response = await app.inject({
      method: 'POST',
      url: '/api/daily/record',
      payload: { dailyProblemId: 'x', isCorrect: true },
    })
    expect(response.statusCode).toBe(401)
  })
})
