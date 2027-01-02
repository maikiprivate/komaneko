/**
 * 飛び級テスト API ルーター
 *
 * 正解の手順はアプリに渡さない。指した手を送ってもらい、サーバーが判定する。
 * ハート・1日1回・合否・レッスンを開くことは、すべてここ（サービス）で決める。
 */

import type { FastifyInstance } from 'fastify'
import type { z } from 'zod'

import { prisma } from '../../db/client.js'
import { AppError } from '../../shared/errors/AppError.js'
import { createAuthMiddleware } from '../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../auth/auth.repository.js'
import { createHeartsRepository } from '../hearts/hearts.repository.js'
import { HeartsService } from '../hearts/hearts.service.js'
import { createLearningRecordRepository } from '../learning/learning-record.repository.js'
import { LearningService } from '../learning/learning.service.js'
import { createSkipTestRepository } from './skip-test.repository.js'
import { answerSkipTestSchema, startSkipTestSchema } from './skip-test.schema.js'
import { SKIP_TEST_RULES, type SkipTestOutcome, SkipTestService } from './skip-test.service.js'

/** 入力を検証する（通らなければ INVALID_INPUT） */
export function parseOrThrow<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw new AppError('INVALID_INPUT', { errors: result.error.flatten().fieldErrors })
  }
  return result.data
}

function toOutcomeJson(outcome: SkipTestOutcome | null) {
  return outcome
    ? {
        status: outcome.status,
        passed: outcome.status === 'passed',
        correctCount: outcome.correctCount,
        answeredCount: outcome.answeredCount,
        unlockedCourseIds: outcome.unlockedCourseIds,
        streak: outcome.streak,
      }
    : null
}

export function createSkipTestService(): SkipTestService {
  const heartsService = new HeartsService(createHeartsRepository(prisma))
  const learningService = new LearningService(createLearningRecordRepository(prisma), heartsService)
  return new SkipTestService(createSkipTestRepository(prisma), heartsService, learningService)
}

export async function skipTestRouter(app: FastifyInstance) {
  const authMiddleware = createAuthMiddleware(createAuthRepository(prisma))
  const skipTestService = createSkipTestService()

  // 認証フック: 全エンドポイントで認証必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
  })

  /**
   * GET /api/skip-test/courses - 飛び級テストの対象の章と、その人の状態
   */
  app.get('/courses', async (request, reply) => {
    const userId = getAuthenticatedUserId(request)
    const courses = await skipTestService.getCourses(userId)
    return reply.send({
      data: { rules: SKIP_TEST_RULES, courses },
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * POST /api/skip-test/start - テストを始める（ハートを5つ使う。1日1回）
   */
  app.post('/start', async (request, reply) => {
    const userId = getAuthenticatedUserId(request)
    const { courseId } = parseOrThrow(startSkipTestSchema, request.body)
    const started = await skipTestService.start(userId, courseId)
    return reply.send({
      data: {
        attemptId: started.attemptId,
        courseId: started.courseId,
        courseTitle: started.courseTitle,
        date: started.date,
        startedAt: started.startedAt.toISOString(),
        rules: SKIP_TEST_RULES,
        problems: started.problems,
        hearts: {
          consumed: started.hearts.consumed,
          remaining: started.hearts.remaining,
          recoveryStartedAt: started.hearts.recoveryStartedAt.toISOString(),
          // サーバーの今の時刻（アプリが端末の時計とのずれを直して回復までの時間を出す）
          serverTime: new Date().toISOString(),
        },
      },
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * POST /api/skip-test/attempts/:attemptId/answer - 1問に答える
   */
  app.post<{ Params: { attemptId: string } }>(
    '/attempts/:attemptId/answer',
    async (request, reply) => {
      const userId = getAuthenticatedUserId(request)
      const input = parseOrThrow(answerSkipTestSchema, request.body)
      const result = await skipTestService.answer(userId, request.params.attemptId, input)
      return reply.send({
        data:
          result.result === 'continue'
            ? { ...result, outcome: null }
            : { ...result, outcome: toOutcomeJson(result.outcome) },
        meta: { timestamp: new Date().toISOString() },
      })
    },
  )

  /**
   * POST /api/skip-test/attempts/:attemptId/abandon - 途中でやめる（不合格）
   */
  app.post<{ Params: { attemptId: string } }>(
    '/attempts/:attemptId/abandon',
    async (request, reply) => {
      const userId = getAuthenticatedUserId(request)
      const outcome = await skipTestService.abandon(userId, request.params.attemptId)
      return reply.send({
        data: toOutcomeJson(outcome),
        meta: { timestamp: new Date().toISOString() },
      })
    },
  )
}
