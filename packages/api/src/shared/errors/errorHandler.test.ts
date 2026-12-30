/**
 * errorHandler のテスト: Fastify の既知のエラーを 500 にしないこと
 */

import Fastify, { type FastifyInstance } from 'fastify'
import { afterEach, describe, expect, it } from 'vitest'

import { AppError } from './AppError.js'
import { errorHandler } from './errorHandler.js'

let app: FastifyInstance | undefined

afterEach(async () => {
  await app?.close()
  app = undefined
})

async function build() {
  const instance = Fastify({ bodyLimit: 1024 })
  instance.setErrorHandler(errorHandler)
  instance.post('/echo', async (request) => ({ data: request.body }))
  instance.get('/app-error', async () => {
    throw new AppError('LESSON_NOT_FOUND')
  })
  instance.get('/boom', async () => {
    throw new Error('予期しない')
  })
  instance.post(
    '/validated',
    { schema: { body: { type: 'object', required: ['name'] } } },
    async () => ({ ok: true }),
  )
  await instance.ready()
  return instance
}

describe('errorHandler', () => {
  it('対応していない Content-Type は 415', async () => {
    app = await build()
    const res = await app.inject({
      method: 'POST',
      url: '/echo',
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
      payload: '--x\r\nContent-Disposition: form-data; name="file"\r\n\r\n{}\r\n--x--\r\n',
    })
    expect(res.statusCode).toBe(415)
    expect(res.json().error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
  })

  it('本文が大きすぎると 413', async () => {
    app = await build()
    const res = await app.inject({
      method: 'POST',
      url: '/echo',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ pad: 'x'.repeat(2048) }),
    })
    expect(res.statusCode).toBe(413)
    expect(res.json().error.code).toBe('PAYLOAD_TOO_LARGE')
  })

  it('JSON として読めない本文は 400 INVALID_JSON', async () => {
    app = await build()
    const res = await app.inject({
      method: 'POST',
      url: '/echo',
      headers: { 'content-type': 'application/json' },
      payload: '{"a":',
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('INVALID_JSON')
  })

  it('空の JSON 本文は 400 INVALID_JSON', async () => {
    app = await build()
    const res = await app.inject({
      method: 'POST',
      url: '/echo',
      headers: { 'content-type': 'application/json' },
      payload: '',
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('INVALID_JSON')
  })

  it('スキーマの検証エラーは 400 INVALID_INPUT', async () => {
    app = await build()
    const res = await app.inject({ method: 'POST', url: '/validated', payload: {} })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('INVALID_INPUT')
  })

  it('AppError はその状態コードとコードで返す', async () => {
    app = await build()
    const res = await app.inject({ method: 'GET', url: '/app-error' })
    expect(res.statusCode).toBe(404)
    expect(res.json().error.code).toBe('LESSON_NOT_FOUND')
  })

  it('予期しないエラーは 500 で、中身を出さない', async () => {
    app = await build()
    const res = await app.inject({ method: 'GET', url: '/boom' })
    expect(res.statusCode).toBe(500)
    expect(res.json().error).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'サーバーエラーが発生しました',
    })
  })
})
