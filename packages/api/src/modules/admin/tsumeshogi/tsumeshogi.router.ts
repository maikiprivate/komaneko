/**
 * 詰将棋 管理APIルーター（管理者だけ）
 *
 * 一覧・取得・作成・更新（公開・下書き・解説・正解手順）・削除・並べ替え。
 * 取り込み・書き出しはバックアップ（/api/admin/backup/tsumeshogi/*）を使う。
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../../db/client.js'
import { createAdminMiddleware } from '../../../shared/middleware/admin.middleware.js'
import { createAuthMiddleware } from '../../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../../auth/auth.repository.js'
import { parseOrThrow } from '../../skip-test/skip-test.router.js'
import { createAdminTsumeshogiRepository } from './tsumeshogi.repository.js'
import {
  createTsumeshogiSchema,
  listTsumeshogiQuerySchema,
  reorderTsumeshogiSchema,
  updateTsumeshogiSchema,
} from './tsumeshogi.schema.js'
import { AdminTsumeshogiService } from './tsumeshogi.service.js'

function getMeta() {
  return { timestamp: new Date().toISOString() }
}

export async function adminTsumeshogiRouter(app: FastifyInstance) {
  const authRepository = createAuthRepository(prisma)
  const authMiddleware = createAuthMiddleware(authRepository)
  const adminMiddleware = createAdminMiddleware(authRepository)
  const service = new AdminTsumeshogiService(createAdminTsumeshogiRepository(prisma))

  // 認証・認可フック: 全エンドポイントで管理者権限必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
    await adminMiddleware.authorize(getAuthenticatedUserId(request))
  })

  /** GET / - 一覧（moveCount・status で絞り込み。遊んだ人・解いた人の数つき） */
  app.get('/', async (request, reply) => {
    const query = parseOrThrow(listTsumeshogiQuerySchema, request.query)
    const items = await service.list(query)
    return reply.send({ data: items, meta: getMeta() })
  })

  /** PUT /reorder - 手数ごとの並べ替え（:id より先に登録） */
  app.put('/reorder', async (request, reply) => {
    const input = parseOrThrow(reorderTsumeshogiSchema, request.body)
    await service.reorder(input)
    return reply.send({ data: { success: true }, meta: getMeta() })
  })

  /** GET /:id */
  app.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const item = await service.get(request.params.id)
    return reply.send({ data: item, meta: getMeta() })
  })

  /** POST / - 作成（その手数の最後に入る） */
  app.post('/', async (request, reply) => {
    const input = parseOrThrow(createTsumeshogiSchema, request.body)
    const item = await service.create(input)
    return reply.status(201).send({ data: item, meta: getMeta() })
  })

  /** PUT /:id - 更新 */
  app.put<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const input = parseOrThrow(updateTsumeshogiSchema, request.body)
    const item = await service.update(request.params.id, input)
    return reply.send({ data: item, meta: getMeta() })
  })

  /** DELETE /:id - 削除（遊んだ記録があれば 409） */
  app.delete<{ Params: { id: string } }>('/:id', async (request, reply) => {
    await service.delete(request.params.id)
    return reply.send({ data: { success: true }, meta: getMeta() })
  })
}
