/**
 * ユーザー 管理APIルーター（管理者だけ。読むだけ）
 *
 * メールアドレスなどの個人情報を返すので、すべてのエンドポイントで管理者の権限を確かめる。
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../../db/client.js'
import { createAdminMiddleware } from '../../../shared/middleware/admin.middleware.js'
import { createAuthMiddleware } from '../../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../../auth/auth.repository.js'
import { parseOrThrow } from '../../skip-test/skip-test.router.js'
import { createAdminUsersRepository } from './users.repository.js'
import { listUsersQuerySchema, userIdParamsSchema } from './users.schema.js'
import { AdminUsersService } from './users.service.js'

export async function adminUsersRouter(app: FastifyInstance) {
  const authRepository = createAuthRepository(prisma)
  const authMiddleware = createAuthMiddleware(authRepository)
  const adminMiddleware = createAdminMiddleware(authRepository)
  const usersService = new AdminUsersService(createAdminUsersRepository(prisma))

  // 認証・認可フック: 全エンドポイントで管理者権限必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
    await adminMiddleware.authorize(getAuthenticatedUserId(request))
  })

  /**
   * GET /api/admin/users - ユーザーの一覧
   * クエリ: q（名前・メールの一部）, sort（createdAt / lastActiveAt / username）, order（asc / desc）,
   *        page（1から）, perPage（既定20・最大100）
   */
  app.get('/', async (request, reply) => {
    const query = parseOrThrow(listUsersQuerySchema, request.query)
    const result = await usersService.list(query)
    return reply.send({
      data: result.items,
      pagination: {
        page: result.page,
        perPage: result.perPage,
        total: result.total,
        totalPages: result.totalPages,
      },
    })
  })

  /**
   * GET /api/admin/users/:userId - 1人の中身
   */
  app.get<{ Params: { userId: string } }>('/:userId', async (request, reply) => {
    const { userId } = parseOrThrow(userIdParamsSchema, request.params)
    const detail = await usersService.getDetail(userId)
    return reply.send({
      data: detail,
      meta: { timestamp: new Date().toISOString() },
    })
  })
}
