/**
 * 飛び級テスト 管理APIルーター（管理者だけ）
 *
 * - 章ごとの「飛び級テストの対象か」の切り替えと、問題の数
 * - 問題の取り込み（skipTestExport。レッスン自動生成が出す JSON）
 * - 結果の一覧（誰が・どの章・何問正解・合否・日時）
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../../db/client.js'
import { createAdminMiddleware } from '../../../shared/middleware/admin.middleware.js'
import { createAuthMiddleware } from '../../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../../auth/auth.repository.js'
import { createSkipTestService, parseOrThrow } from '../../skip-test/skip-test.router.js'
import {
  listSkipTestAttemptsQuerySchema,
  setSkipTestEnabledSchema,
  skipTestExportSchema,
  skipTestImportQuerySchema,
} from '../../skip-test/skip-test.schema.js'

/** 取り込みの本文の上限（3章 × 36問でも 1MB に届かない。余裕を見て 5MB） */
const IMPORT_BODY_LIMIT = 5 * 1024 * 1024

export async function adminSkipTestRouter(app: FastifyInstance) {
  const authRepository = createAuthRepository(prisma)
  const authMiddleware = createAuthMiddleware(authRepository)
  const adminMiddleware = createAdminMiddleware(authRepository)
  const skipTestService = createSkipTestService()

  // 認証・認可フック: 全エンドポイントで管理者権限必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
    await adminMiddleware.authorize(getAuthenticatedUserId(request))
  })

  /**
   * GET /api/admin/skip-test/courses - すべての章と、飛び級テストの対象か・問題の数
   */
  app.get('/courses', async (_request, reply) => {
    const courses = await skipTestService.listCoursesForAdmin()
    return reply.send({
      data: courses,
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * PUT /api/admin/skip-test/courses/:courseId - 飛び級テストの対象にする・外す
   */
  app.put<{ Params: { courseId: string } }>('/courses/:courseId', async (request, reply) => {
    const { enabled } = parseOrThrow(setSkipTestEnabledSchema, request.body)
    const course = await skipTestService.setEnabled(request.params.courseId, enabled)
    return reply.send({
      data: course,
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * POST /api/admin/skip-test/import - 問題を取り込む（本文が skipTestExport の JSON。章ごとに入れ替える）
   * ?dryRun=true なら書き込まず、章ごとの差分（足す・消える・残る）だけを返す
   */
  app.post('/import', { bodyLimit: IMPORT_BODY_LIMIT }, async (request, reply) => {
    const data = parseOrThrow(skipTestExportSchema, request.body)
    const { dryRun } = parseOrThrow(skipTestImportQuerySchema, request.query ?? {})
    const results = await skipTestService.importProblems(data, { dryRun })
    return reply.send({
      data: { results, dryRun },
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * GET /api/admin/skip-test/attempts - 結果の一覧（新しい順）
   * クエリ: courseId, status（in_progress / passed / failed）, limit（既定50・最大100）, offset
   */
  app.get('/attempts', async (request, reply) => {
    const query = parseOrThrow(listSkipTestAttemptsQuerySchema, request.query)
    const result = await skipTestService.listAttempts(query)
    return reply.send({
      data: result.items.map((a) => ({
        id: a.id,
        user: a.user,
        course: a.course,
        date: a.date,
        status: a.effectiveStatus,
        answeredCount: a.answeredCount,
        correctCount: a.correctCount,
        questionCount: Array.isArray(a.problemIds) ? a.problemIds.length : 0,
        heartsConsumed: a.heartsConsumed,
        startedAt: a.startedAt.toISOString(),
        finishedAt: a.finishedAt?.toISOString() ?? null,
      })),
      pagination: {
        total: result.total,
        limit: result.limit,
        offset: result.offset,
        hasMore: result.hasMore,
      },
    })
  })
}
