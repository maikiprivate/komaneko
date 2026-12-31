/**
 * 参考棋譜 管理APIルーター（管理者だけ・手元だけ）
 *
 * app.ts が、isKifuEnabled() のとき（KIFU_DATABASE_URL があり、本番でないとき）だけ読み込む。
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../../db/client.js'
import { createAdminMiddleware } from '../../../shared/middleware/admin.middleware.js'
import { createAuthMiddleware } from '../../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../../auth/auth.repository.js'
import { parseOrThrow } from '../../skip-test/skip-test.router.js'
import { getKifuPrisma } from './kifu.db.js'
import { createKifuRepository } from './kifu.repository.js'
import { createKifuSchema, listKifuQuerySchema, previewKifuSchema } from './kifu.schema.js'
import { KifuService } from './kifu.service.js'

function getMeta() {
  return { timestamp: new Date().toISOString() }
}

export async function adminKifuRouter(app: FastifyInstance) {
  const authRepository = createAuthRepository(prisma)
  const authMiddleware = createAuthMiddleware(authRepository)
  const adminMiddleware = createAdminMiddleware(authRepository)
  const service = new KifuService(createKifuRepository(getKifuPrisma()))

  // 認証・認可フック: 全エンドポイントで管理者権限必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
    await adminMiddleware.authorize(getAuthenticatedUserId(request))
  })

  /** GET / - 一覧（絞り込み・ページ） */
  app.get('/', async (request, reply) => {
    const query = parseOrThrow(listKifuQuerySchema, request.query)
    const { items, total } = await service.list(query)
    return reply.send({
      data: items,
      pagination: {
        page: query.page,
        perPage: query.perPage,
        total,
        totalPages: Math.ceil(total / query.perPage),
      },
    })
  })

  /** GET /counts - 件数（出典ごと） */
  app.get('/counts', async (_request, reply) => {
    return reply.send({ data: await service.counts(), meta: getMeta() })
  })

  /** GET /strategies - やねうら王で作った棋譜の戦法ごとの数 */
  app.get('/strategies', async (_request, reply) => {
    return reply.send({ data: await service.strategies(), meta: getMeta() })
  })

  /** POST /preview - 棋譜を読むだけ（保存しない） */
  app.post('/preview', async (request, reply) => {
    const input = parseOrThrow(previewKifuSchema, request.body)
    return reply.send({ data: await service.preview(input), meta: getMeta() })
  })

  /** GET /:id - 1局（盤で再生する局面つき） */
  app.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    return reply.send({ data: await service.get(request.params.id), meta: getMeta() })
  })

  /** POST / - 1局を取り込む（貼り付け・ファイル） */
  app.post('/', async (request, reply) => {
    const input = parseOrThrow(createKifuSchema, request.body)
    const kifu = await service.create(input)
    return reply.status(201).send({ data: kifu, meta: getMeta() })
  })

  /** DELETE /:id */
  app.delete<{ Params: { id: string } }>('/:id', async (request, reply) => {
    await service.delete(request.params.id)
    return reply.send({ data: { success: true }, meta: getMeta() })
  })
}
