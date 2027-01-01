/**
 * 強制アップデート（アプリの版）ルーターのテスト（公開・管理者の区別）
 */

import { describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'

describe('AppVersionRouter', () => {
  it('GET /api/app-version はログインなしで読める（platform がちがえば400で、401ではない）', async () => {
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/api/app-version?platform=web' })
    expect(response.statusCode).toBe(400)
    expect(response.json().error.code).toBe('INVALID_INPUT')
  })

  it('X-Min-App-Version ヘッダはもう付けない', async () => {
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/' })
    expect(response.headers['x-min-app-version']).toBeUndefined()
  })

  it('GET /api/admin/app-version は認証なしで401', async () => {
    const app = await buildApp()
    const response = await app.inject({ method: 'GET', url: '/api/admin/app-version' })
    expect(response.statusCode).toBe(401)
  })

  it('PUT /api/admin/app-version/:platform は認証なしで401', async () => {
    const app = await buildApp()
    const response = await app.inject({
      method: 'PUT',
      url: '/api/admin/app-version/ios',
      payload: { minVersion: '9.0.0', recommendedVersion: null, storeUrl: null, message: null },
    })
    expect(response.statusCode).toBe(401)
  })
})
