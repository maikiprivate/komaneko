/**
 * 強制アップデート（アプリの版）管理APIルーター（管理者だけ）
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../../db/client.js'
import { AppError } from '../../../shared/errors/AppError.js'
import { createAdminMiddleware } from '../../../shared/middleware/admin.middleware.js'
import { createAuthMiddleware } from '../../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../../shared/utils/getAuthenticatedUserId.js'
import { createAppVersionRepository } from '../../app-version/app-version.repository.js'
import {
  platformSchema,
  updateAppVersionSettingSchema,
} from '../../app-version/app-version.schema.js'
import {
  type AdminAppVersionSetting,
  AppVersionService,
} from '../../app-version/app-version.service.js'
import { createAuthRepository } from '../../auth/auth.repository.js'

function serialize(setting: AdminAppVersionSetting) {
  return { ...setting, updatedAt: setting.updatedAt?.toISOString() ?? null }
}

export async function adminAppVersionRouter(app: FastifyInstance) {
  const authRepository = createAuthRepository(prisma)
  const authMiddleware = createAuthMiddleware(authRepository)
  const adminMiddleware = createAdminMiddleware(authRepository)
  const service = new AppVersionService(createAppVersionRepository(prisma))

  // 認証・認可フック: 全エンドポイントで管理者権限必須
  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
    await adminMiddleware.authorize(getAuthenticatedUserId(request))
  })

  /**
   * GET /api/admin/app-version - iPhone・Android の決まり（まだ決めていなくても両方）
   */
  app.get('/', async (_request, reply) => {
    const settings = await service.listForAdmin()
    return reply.send({
      data: settings.map(serialize),
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * PUT /api/admin/app-version/:platform - 最低・推奨・ストアの URL・文をまとめて書く（null で消す）
   */
  app.put('/:platform', async (request, reply) => {
    const platformResult = platformSchema.safeParse(
      (request.params as { platform?: unknown }).platform,
    )
    if (!platformResult.success) {
      throw new AppError('INVALID_INPUT', { errors: { platform: ['ios か android です'] } })
    }
    const bodyResult = updateAppVersionSettingSchema.safeParse(request.body)
    if (!bodyResult.success) {
      throw new AppError('INVALID_INPUT', { errors: bodyResult.error.flatten().fieldErrors })
    }
    const adminUserId = getAuthenticatedUserId(request)
    const setting = await service.update(platformResult.data, bodyResult.data, adminUserId)
    request.log.info(
      { platform: platformResult.data, values: bodyResult.data, adminUserId },
      'app version setting updated',
    )
    return reply.send({ data: serialize(setting), meta: { timestamp: new Date().toISOString() } })
  })
}
