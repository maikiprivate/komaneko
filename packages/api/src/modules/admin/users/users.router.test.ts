/**
 * ユーザー・ダッシュボードの管理API: ログインしていなければ個人情報を返さない
 *
 * 管理者かどうかの確かめ（403）は admin.middleware.test.ts で確かめている。
 */

import type { FastifyInstance } from 'fastify'
import { afterEach, describe, expect, it } from 'vitest'

import { buildApp } from '../../../app.js'

let app: FastifyInstance | undefined

afterEach(async () => {
  await app?.close()
  app = undefined
})

const URLS = [
  '/api/admin/users',
  '/api/admin/users?q=taro&sort=lastActiveAt',
  '/api/admin/users/00000000-0000-4000-8000-000000000000',
  '/api/admin/dashboard',
]

describe('管理者用 ユーザー・ダッシュボードAPI', () => {
  for (const url of URLS) {
    it(`${url}: トークンなしは 401`, async () => {
      app = await buildApp()
      const res = await app.inject({ method: 'GET', url })
      expect(res.statusCode).toBe(401)
      expect(res.json().error.code).toBe('UNAUTHORIZED')
    })
  }
})
