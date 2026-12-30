/**
 * ご意見ルーターのテスト（認証・管理者権限が必須であること）
 */

import { describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'

describe('FeedbackRouter', () => {
  it('POST /api/feedback は認証なしで401', async () => {
    const app = await buildApp()
    const response = await app.inject({
      method: 'POST',
      url: '/api/feedback',
      payload: { kind: 'general', message: 'たのしい' },
    })
    expect(response.statusCode).toBe(401)
  })

  it('PATCH /api/feedback/:id は認証なしで401', async () => {
    const app = await buildApp()
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/feedback/x',
      payload: { message: 'ひとこと' },
    })
    expect(response.statusCode).toBe(401)
  })

  it('GET /api/admin/feedback は認証なしで401', async () => {
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/api/admin/feedback' })
    expect(response.statusCode).toBe(401)
  })

  it('GET /api/admin/feedback/lessons は認証なしで401', async () => {
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/api/admin/feedback/lessons' })
    expect(response.statusCode).toBe(401)
  })
})
