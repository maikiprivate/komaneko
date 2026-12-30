/**
 * バックアップのアップロード取り込み: 本文の形式・大きさで 500 にならないこと
 *
 * Fastify は本文を読んでから認証のフック（preHandler）を動かすので、
 * 認証なしでも本文の形式のエラーが先に返る。
 * 上書き（duplicateAction=overwrite）で学習記録が残ることは DB が要るので、
 * 使い捨ての DB で確かめた（docs/designs/admin-backup.md の「上書き」）。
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
  '/api/admin/backup/lesson/import/upload',
  '/api/admin/backup/tsumeshogi/import/upload',
]

describe('POST /api/admin/backup/*/import/upload', () => {
  for (const url of URLS) {
    it(`${url}: multipart/form-data は 415 と分かるメッセージ`, async () => {
      app = await buildApp()
      const res = await app.inject({
        method: 'POST',
        url,
        headers: { 'content-type': 'multipart/form-data; boundary=x' },
        payload:
          '--x\r\nContent-Disposition: form-data; name="file"; filename="a.json"\r\n\r\n{}\r\n--x--\r\n',
      })
      expect(res.statusCode).toBe(415)
      const body = res.json()
      expect(body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE')
      expect(body.error.message).toContain('application/json')
    })

    it(`${url}: 1 MiB をこえる JSON も受け付ける（認証で 401）`, async () => {
      app = await buildApp()
      const res = await app.inject({
        method: 'POST',
        url,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ pad: 'x'.repeat(2 * 1024 * 1024) }),
      })
      expect(res.statusCode).toBe(401)
    })

    it(`${url}: 10 MiB をこえると 413`, async () => {
      app = await buildApp()
      const res = await app.inject({
        method: 'POST',
        url,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ pad: 'x'.repeat(11 * 1024 * 1024) }),
      })
      expect(res.statusCode).toBe(413)
      expect(res.json().error.code).toBe('PAYLOAD_TOO_LARGE')
    })
  }
})
