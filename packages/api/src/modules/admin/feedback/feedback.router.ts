/**
 * ご意見 管理APIルーター（管理者だけが読める）
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../../db/client.js'
import { AppError } from '../../../shared/errors/AppError.js'
import { createAdminMiddleware } from '../../../shared/middleware/admin.middleware.js'
import { createAuthMiddleware } from '../../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../../auth/auth.repository.js'
import { createFeedbackRepository } from '../../feedback/feedback.repository.js'
import { listFeedbackQuerySchema } from '../../feedback/feedback.schema.js'
import { FeedbackService } from '../../feedback/feedback.service.js'

export async function adminFeedbackRouter(app: FastifyInstance) {
  const authRepository = createAuthRepository(prisma)
  const authMiddleware = createAuthMiddleware(authRepository)
  const adminMiddleware = createAdminMiddleware(authRepository)
  const feedbackService = new FeedbackService(createFeedbackRepository(prisma))

  // 認証・認可フック: 全エンドポイントで管理者権限必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
    await adminMiddleware.authorize(getAuthenticatedUserId(request))
  })

  /**
   * GET /api/admin/feedback - ご意見の一覧（新しい順）
   * クエリ: kind, rating, lessonId, limit（既定50・最大100）, offset
   */
  app.get('/', async (request, reply) => {
    const parseResult = listFeedbackQuerySchema.safeParse(request.query)
    if (!parseResult.success) {
      throw new AppError('INVALID_INPUT', {
        errors: parseResult.error.flatten().fieldErrors,
      })
    }

    const result = await feedbackService.list(parseResult.data)

    return reply.send({
      data: result.items.map((f) => ({
        id: f.id,
        kind: f.kind,
        rating: f.rating,
        lessonId: f.lessonId,
        lessonTitle: f.lessonTitle,
        message: f.message,
        appVersion: f.appVersion,
        platform: f.platform,
        createdAt: f.createdAt.toISOString(),
        user: f.user,
      })),
      pagination: {
        total: result.total,
        limit: result.limit,
        offset: result.offset,
        hasMore: result.hasMore,
      },
    })
  })

  /**
   * GET /api/admin/feedback/lessons - ご意見のあったレッスン（絞り込みの選択肢）
   */
  app.get('/lessons', async (_request, reply) => {
    const lessons = await feedbackService.listLessons()
    return reply.send({
      data: lessons,
      meta: { timestamp: new Date().toISOString() },
    })
  })
}
