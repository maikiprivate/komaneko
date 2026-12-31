/**
 * ダッシュボード 管理APIルーター（管理者だけ。読むだけ）
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../../db/client.js'
import { createAdminMiddleware } from '../../../shared/middleware/admin.middleware.js'
import { createAuthMiddleware } from '../../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../../auth/auth.repository.js'
import { createDashboardRepository } from './dashboard.repository.js'
import { DashboardService } from './dashboard.service.js'

export async function adminDashboardRouter(app: FastifyInstance) {
  const authRepository = createAuthRepository(prisma)
  const authMiddleware = createAuthMiddleware(authRepository)
  const adminMiddleware = createAdminMiddleware(authRepository)
  const dashboardService = new DashboardService(createDashboardRepository(prisma))

  // 認証・認可フック: 全エンドポイントで管理者権限必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
    await adminMiddleware.authorize(getAuthenticatedUserId(request))
  })

  /**
   * GET /api/admin/dashboard - ホームの数字（登録数・使った人・今日の1問・レッスン・ご意見・コンテンツの数）
   */
  app.get('/', async (_request, reply) => {
    const stats = await dashboardService.getStats()
    return reply.send({
      data: stats,
      meta: { timestamp: new Date().toISOString() },
    })
  })
}
