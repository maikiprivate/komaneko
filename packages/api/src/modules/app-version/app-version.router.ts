/**
 * 強制アップデート（アプリの版）APIルーター（ログイン不要）
 *
 * はじめの画面（ログインの前）・ゲストでも読めるように、認証のフックを置かない。
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../db/client.js'
import { AppError } from '../../shared/errors/AppError.js'
import { createAppVersionRepository } from './app-version.repository.js'
import { appVersionQuerySchema } from './app-version.schema.js'
import { AppVersionService } from './app-version.service.js'

export async function appVersionRouter(app: FastifyInstance) {
  const service = new AppVersionService(createAppVersionRepository(prisma))

  /**
   * GET /api/app-version?platform=ios|android - 最低・推奨の版、ストアの URL、文
   */
  app.get('/', async (request, reply) => {
    const parseResult = appVersionQuerySchema.safeParse(request.query)
    if (!parseResult.success) {
      throw new AppError('INVALID_INPUT', { errors: parseResult.error.flatten().fieldErrors })
    }
    const policy = await service.getPolicy(parseResult.data.platform)
    // 管理画面で変えたらすぐ届くように、途中でためない
    reply.header('Cache-Control', 'no-store')
    return reply.send({ data: policy, meta: { timestamp: new Date().toISOString() } })
  })
}
