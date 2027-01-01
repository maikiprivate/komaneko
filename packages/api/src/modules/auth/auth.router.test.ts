/**
 * 認証ルーターのテスト
 *
 * preHandlerフックによる認証の動作を検証
 */

import { randomUUID } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { GUEST_CREATE_PER_HOUR } from './auth.router.js'

describe('AuthRouter', () => {
  describe('認証不要なルート（PUBLIC_ROUTES）', () => {
    it('POST /api/auth/register は認証なしでアクセス可能', async () => {
      const app = await buildApp()

      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          email: 'test@example.com',
          password: 'Password123',
          username: 'testuser',
        },
      })

      // 認証エラー（401）ではないことを確認
      // 入力エラーや重複エラーは許容
      expect(response.statusCode).not.toBe(401)
    })

    it('POST /api/auth/login は認証なしでアクセス可能', async () => {
      const app = await buildApp()

      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: {
          email: 'nonexistent@example.com',
          password: 'Password123',
        },
      })

      // 401でもINVALID_CREDENTIALSなら認証は通っている
      // UNAUTHORIZEDの場合は認証フックで弾かれている
      const body = JSON.parse(response.body)
      if (response.statusCode === 401) {
        // INVALID_CREDENTIALSは認証フック通過後の正常動作
        expect(body.error.code).toBe('INVALID_CREDENTIALS')
      }
    })
  })

  describe('認証必須なルート', () => {
    it('POST /api/auth/logout は認証なしで401エラー', async () => {
      const app = await buildApp()

      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/logout',
      })

      expect(response.statusCode).toBe(401)
    })

    it('GET /api/auth/me は認証なしで401エラー', async () => {
      const app = await buildApp()

      const response = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
      })

      expect(response.statusCode).toBe(401)
    })

    it('DELETE /api/auth/me は認証なしで401エラー', async () => {
      const app = await buildApp()

      const response = await app.inject({
        method: 'DELETE',
        url: '/api/auth/me',
      })

      expect(response.statusCode).toBe(401)
    })

    it('無効なトークンで401エラー', async () => {
      const app = await buildApp()

      const response = await app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: {
          authorization: 'Bearer invalid-token',
        },
      })

      expect(response.statusCode).toBe(401)
    })
  })

  describe('ゲスト（ログインせずに始める）', () => {
    it('POST /api/auth/guest でゲストを作り、そのトークンで /me・登録・削除ができる', async () => {
      const app = await buildApp()
      const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`

      const created = await app.inject({
        method: 'POST',
        url: '/api/auth/guest',
        remoteAddress: ip,
      })
      expect(created.statusCode).toBe(201)
      const { user, accessToken } = created.json().data
      expect(user).toMatchObject({ email: null, username: null, isGuest: true })
      const auth = { authorization: `Bearer ${accessToken}` }

      const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: auth })
      expect(me.statusCode).toBe(200)
      expect(me.json().data.user).toMatchObject({ id: user.id, isGuest: true })
      // 作ったばかりなので延ばさない
      expect(me.json().data.renewedAccessToken).toBeUndefined()

      // 登録すると同じユーザーのまま本物のアカウントになる
      const suffix = randomUUID().slice(0, 8)
      const upgraded = await app.inject({
        method: 'POST',
        url: '/api/auth/upgrade',
        headers: auth,
        payload: {
          email: `guest-${suffix}@example.com`,
          password: 'Password123',
          username: `g${suffix}`,
        },
      })
      expect(upgraded.statusCode).toBe(200)
      expect(upgraded.json().data.user).toMatchObject({
        id: user.id,
        email: `guest-${suffix}@example.com`,
        isGuest: false,
      })
      const newAuth = { authorization: `Bearer ${upgraded.json().data.accessToken}` }

      // 2回目の登録はできない
      const again = await app.inject({
        method: 'POST',
        url: '/api/auth/upgrade',
        headers: newAuth,
        payload: {
          email: `x-${suffix}@example.com`,
          password: 'Password123',
          username: `x${suffix}`,
        },
      })
      expect(again.statusCode).toBe(409)
      expect(again.json().error.code).toBe('ALREADY_REGISTERED')

      // 登録したメールアドレスでログインできる
      const login = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: `guest-${suffix}@example.com`, password: 'Password123' },
      })
      expect(login.statusCode).toBe(200)
      expect(login.json().data.user.id).toBe(user.id)

      const deleted = await app.inject({
        method: 'DELETE',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${login.json().data.accessToken}` },
      })
      expect(deleted.statusCode).toBe(200)
      await app.close()
    })

    it('ゲストもアカウントを削除できる', async () => {
      const app = await buildApp()
      const created = await app.inject({
        method: 'POST',
        url: '/api/auth/guest',
        remoteAddress: '198.51.100.250',
      })
      const auth = { authorization: `Bearer ${created.json().data.accessToken}` }

      const deleted = await app.inject({ method: 'DELETE', url: '/api/auth/me', headers: auth })
      expect(deleted.statusCode).toBe(200)
      const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: auth })
      expect(me.statusCode).toBe(401)
      await app.close()
    })

    it('POST /api/auth/upgrade は認証なしで401エラー', async () => {
      const app = await buildApp()
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/upgrade',
        payload: { email: 'a@example.com', password: 'Password123', username: 'abc' },
      })
      expect(response.statusCode).toBe(401)
      await app.close()
    })

    it('ゲストを作る回数は IP ごとに1時間で上限がある', async () => {
      const app = await buildApp()
      const tokens: string[] = []
      for (let i = 0; i < GUEST_CREATE_PER_HOUR; i++) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/auth/guest',
          remoteAddress: '192.0.2.10',
        })
        expect(res.statusCode).toBe(201)
        tokens.push(res.json().data.accessToken)
      }
      const over = await app.inject({
        method: 'POST',
        url: '/api/auth/guest',
        remoteAddress: '192.0.2.10',
      })
      expect(over.statusCode).toBe(429)
      expect(over.json().error.code).toBe('RATE_LIMITED')

      // 別の IP からは作れる
      const other = await app.inject({
        method: 'POST',
        url: '/api/auth/guest',
        remoteAddress: '192.0.2.11',
      })
      expect(other.statusCode).toBe(201)
      tokens.push(other.json().data.accessToken)

      // 作ったゲストを片づける
      for (const token of tokens) {
        await app.inject({
          method: 'DELETE',
          url: '/api/auth/me',
          headers: { authorization: `Bearer ${token}` },
        })
      }
      await app.close()
    })
  })
})
