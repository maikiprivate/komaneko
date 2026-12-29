/**
 * 今日の1問 API ルーター
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../db/client.js'
import { AppError } from '../../shared/errors/AppError.js'
import { createAuthMiddleware } from '../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../auth/auth.repository.js'
import { createHeartsRepository } from '../hearts/hearts.repository.js'
import { HeartsService } from '../hearts/hearts.service.js'
import { createLearningRecordRepository } from '../learning/learning-record.repository.js'
import { LearningService } from '../learning/learning.service.js'
import { createDailyRepository } from './daily.repository.js'
import { recordDailySchema } from './daily.schema.js'
import { DailyService } from './daily.service.js'

export async function dailyRouter(app: FastifyInstance) {
  const authRepository = createAuthRepository(prisma)
  const authMiddleware = createAuthMiddleware(authRepository)
  const learningService = new LearningService(
    createLearningRecordRepository(prisma),
    new HeartsService(createHeartsRepository(prisma)),
  )
  const dailyService = new DailyService(createDailyRepository(prisma), learningService)

  // 認証フック: 全エンドポイントで認証必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
  })

  /**
   * GET /api/daily/today - 今日の1問
   */
  app.get('/today', async (request, reply) => {
    const userId = getAuthenticatedUserId(request)
    const { problem, result } = await dailyService.getToday(userId)

    return reply.send({
      data: {
        id: problem.id,
        date: problem.date,
        contentType: problem.contentType,
        tsumeshogi: problem.tsumeshogi
          ? {
              id: problem.tsumeshogi.id,
              sfen: problem.tsumeshogi.sfen,
              moveCount: problem.tsumeshogi.moveCount,
              problemNumber: problem.tsumeshogi.problemNumber,
            }
          : null,
        result,
      },
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * POST /api/daily/record - 解答の記録（ハートは使わない。1日1回だけ記録）
   */
  app.post('/record', async (request, reply) => {
    const userId = getAuthenticatedUserId(request)

    const parseResult = recordDailySchema.safeParse(request.body)
    if (!parseResult.success) {
      throw new AppError('INVALID_INPUT', {
        errors: parseResult.error.flatten().fieldErrors,
      })
    }

    const result = await dailyService.record(userId, parseResult.data)

    return reply.send({
      data: result,
      meta: { timestamp: new Date().toISOString() },
    })
  })
}
