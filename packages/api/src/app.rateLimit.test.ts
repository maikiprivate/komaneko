/**
 * 利用回数の制限が「利用者の IP ごと」に効くことのテスト
 *
 * 本番（Fly.io）ではソケットの相手がいつも Fly のプロキシなので、
 * Fly-Client-IP で数えないと全員がひとまとめになる。
 * 逆に Fly の外では Fly-Client-IP を信じない（偽ってすり抜けられないように）。
 */

import type { FastifyInstance } from 'fastify'
import { afterEach, describe, expect, it } from 'vitest'

import { buildApp } from './app.js'
import { LOGIN_PER_MINUTE_LIMIT, REGISTER_PER_MINUTE_LIMIT } from './modules/auth/auth.router.js'

const GLOBAL_LIMIT = 100
const PROXY_IP = '172.16.0.2'

let app: FastifyInstance | undefined

afterEach(async () => {
  await app?.close()
  app = undefined
})

function get(target: FastifyInstance, headers: Record<string, string> = {}) {
  return target.inject({ method: 'GET', url: '/', remoteAddress: PROXY_IP, headers })
}

async function exhaust(target: FastifyInstance, headers: Record<string, string>) {
  for (let i = 0; i < GLOBAL_LIMIT; i++) {
    const res = await get(target, headers)
    expect(res.statusCode).toBe(200)
  }
}

describe('利用回数の制限（Fly の後ろ）', () => {
  it('同じプロキシから来ても、Fly-Client-IP が違えば別々に数える', async () => {
    app = await buildApp({ trustFlyClientIp: true })

    await exhaust(app, { 'fly-client-ip': '203.0.113.1' })
    const over = await get(app, { 'fly-client-ip': '203.0.113.1' })
    expect(over.statusCode).toBe(429)
    expect(over.json().error.code).toBe('RATE_LIMITED')

    // 別の利用者はまだ使える
    const other = await get(app, { 'fly-client-ip': '203.0.113.2' })
    expect(other.statusCode).toBe(200)
  })

  it('X-Forwarded-For を変えても、すり抜けられない', async () => {
    app = await buildApp({ trustFlyClientIp: true })

    await exhaust(app, { 'fly-client-ip': '203.0.113.1', 'x-forwarded-for': '198.51.100.1' })
    const over = await get(app, {
      'fly-client-ip': '203.0.113.1',
      'x-forwarded-for': '198.51.100.99',
    })
    expect(over.statusCode).toBe(429)
  })

  it('Fly-Client-IP が IP でないときは、接続元の IP で数える', async () => {
    app = await buildApp({ trustFlyClientIp: true })

    await exhaust(app, { 'fly-client-ip': 'not-an-ip' })
    const over = await get(app, { 'fly-client-ip': 'also-not-an-ip' })
    expect(over.statusCode).toBe(429)
  })

  it('ルートごとの制限（ご意見）も利用者ごとに数える', async () => {
    app = await buildApp({ trustFlyClientIp: true })
    const post = (ip: string) =>
      (app as FastifyInstance).inject({
        method: 'POST',
        url: '/api/feedback',
        remoteAddress: PROXY_IP,
        headers: { 'fly-client-ip': ip },
        payload: { kind: 'general', message: 'たのしい' },
      })

    // 認証の前に数える。上限までは 401、こえたら 429
    let status = 0
    for (let i = 0; i < 50 && status !== 429; i++) {
      status = (await post('203.0.113.1')).statusCode
    }
    expect(status).toBe(429)
    expect((await post('203.0.113.2')).statusCode).toBe(401)
  })
})

describe('利用回数の制限（Fly の外）', () => {
  it('Fly-Client-IP を変えても、すり抜けられない', async () => {
    app = await buildApp({ trustFlyClientIp: false })

    for (let i = 0; i < GLOBAL_LIMIT; i++) {
      const res = await get(app, { 'fly-client-ip': `203.0.113.${(i % 250) + 1}` })
      expect(res.statusCode).toBe(200)
    }
    const over = await get(app, { 'fly-client-ip': '198.51.100.1' })
    expect(over.statusCode).toBe(429)
  })
})

describe('ログイン・登録の回数制限', () => {
  // 入力が不正なら DB に行く前に 400 になる。制限はその前に数える
  const post = (target: FastifyInstance, url: string, ip: string) =>
    target.inject({
      method: 'POST',
      url,
      remoteAddress: PROXY_IP,
      headers: { 'fly-client-ip': ip },
      payload: { email: 'not-an-email', password: 'x' },
    })

  it.each([
    ['/api/auth/login', LOGIN_PER_MINUTE_LIMIT],
    ['/api/auth/register', REGISTER_PER_MINUTE_LIMIT],
  ])('%s は1分に %i 回をこえると 429（AUTH_RATE_LIMITED）', async (url, limit) => {
    app = await buildApp({ trustFlyClientIp: true })

    for (let i = 0; i < limit; i++) {
      expect((await post(app, url, '203.0.113.1')).statusCode).toBe(400)
    }
    const over = await post(app, url, '203.0.113.1')
    expect(over.statusCode).toBe(429)
    expect(over.json().error.code).toBe('AUTH_RATE_LIMITED')

    // 別の利用者はまだ使える
    expect((await post(app, url, '203.0.113.2')).statusCode).toBe(400)
  })

  it('全体の上限より厳しい', () => {
    expect(LOGIN_PER_MINUTE_LIMIT).toBeLessThan(GLOBAL_LIMIT)
    expect(REGISTER_PER_MINUTE_LIMIT).toBeLessThan(GLOBAL_LIMIT)
  })

  it('ログインと登録は別々に数える', async () => {
    app = await buildApp({ trustFlyClientIp: true })

    for (let i = 0; i < LOGIN_PER_MINUTE_LIMIT; i++) {
      await post(app, '/api/auth/login', '203.0.113.1')
    }
    expect((await post(app, '/api/auth/login', '203.0.113.1')).statusCode).toBe(429)
    expect((await post(app, '/api/auth/register', '203.0.113.1')).statusCode).toBe(400)
  })
})
