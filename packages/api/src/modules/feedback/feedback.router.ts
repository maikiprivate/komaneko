/**
 * ご意見 API ルーター（ユーザー向け）
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../db/client.js'
import { AppError } from '../../shared/errors/AppError.js'
import { createAuthMiddleware } from '../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../auth/auth.repository.js'
import { createFeedbackRepository } from './feedback.repository.js'
import {
  FEEDBACK_PER_MINUTE_LIMIT,
  submitFeedbackSchema,
  updateFeedbackSchema,
} from './feedback.schema.js'
import { FeedbackService } from './feedback.service.js'

export async function feedbackRouter(app: FastifyInstance) {
  const authMiddleware = createAuthMiddleware(createAuthRepository(prisma))
  const feedbackService = new FeedbackService(createFeedbackRepository(prisma))

  // 認証フック: 全エンドポイントで認証必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
  })

  // 接続元ごとの短い時間の上限（1人ごとの上限はサービスで見る）
  const rateLimitConfig = {
    rateLimit: {
      max: FEEDBACK_PER_MINUTE_LIMIT,
      timeWindow: '1 minute',
      errorResponseBuilder: () => new AppError('FEEDBACK_RATE_LIMITED'),
    },
  }

  /**
   * POST /api/feedback - ご意見を送る
   */
  app.post('/', { config: rateLimitConfig }, async (request, reply) => {
    const userId = getAuthenticatedUserId(request)

    const parseResult = submitFeedbackSchema.safeParse(request.body)
    if (!parseResult.success) {
      throw new AppError('INVALID_INPUT', {
        errors: parseResult.error.flatten().fieldErrors,
      })
    }

    const result = await feedbackService.submit(userId, parseResult.data)

    return reply.status(201).send({
      data: { id: result.id, createdAt: result.createdAt.toISOString() },
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * PATCH /api/feedback/:id - 送ったご意見に書き足す（評価の付け直し・ひとこと）
   */
  app.patch<{ Params: { id: string } }>(
    '/:id',
    { config: rateLimitConfig },
    async (request, reply) => {
      const userId = getAuthenticatedUserId(request)

      const parseResult = updateFeedbackSchema.safeParse(request.body)
      if (!parseResult.success) {
        throw new AppError('INVALID_INPUT', {
          errors: parseResult.error.flatten().fieldErrors,
        })
      }

      const result = await feedbackService.update(userId, request.params.id, parseResult.data)

      return reply.send({
        data: { id: result.id, createdAt: result.createdAt.toISOString() },
        meta: { timestamp: new Date().toISOString() },
      })
    },
  )
}
