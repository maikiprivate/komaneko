/**
 * サーバーの CPU（やねうら王）API ルーター
 *
 * 環境変数（YANEURAOU_BIN・YANEURAOU_EVAL_DIR）があるときだけ app.ts で登録する。
 * ログインが要る（だれでも CPU を使えるとサーバーが重くなるため）。
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../db/client.js'
import { AppError } from '../../shared/errors/AppError.js'
import { createAuthMiddleware } from '../../shared/middleware/auth.middleware.js'
import { createAuthRepository } from '../auth/auth.repository.js'
import { SERVER_CPU_LEVELS, SERVER_CPU_LEVEL_IDS } from './cpu.levels.js'
import { CPU_PER_MINUTE_LIMIT, cpuMoveSchema } from './cpu.schema.js'
import { CpuService } from './cpu.service.js'
import type { EnginePool } from './engine-pool.js'

export interface CpuRouterOptions {
  pool: EnginePool
}

export async function cpuRouter(app: FastifyInstance, opts: CpuRouterOptions) {
  const authMiddleware = createAuthMiddleware(createAuthRepository(prisma))
  const service = new CpuService(opts.pool)

  app.addHook('preHandler', async (request) => {
    request.user = await authMiddleware.authenticate(request.headers.authorization)
  })

  /**
   * GET /api/cpu/levels - サーバーで指せる段の一覧（アプリが出すかどうか決める）
   */
  app.get('/levels', async (_request, reply) => {
    return reply.send({
      data: {
        levels: SERVER_CPU_LEVEL_IDS.map((id) => ({ id, label: SERVER_CPU_LEVELS[id].label })),
        ...service.stats(),
      },
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * POST /api/cpu/move - 局面を受け取って CPU の指し手を返す
   */
  app.post(
    '/move',
    { config: { rateLimit: { max: CPU_PER_MINUTE_LIMIT, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const parseResult = cpuMoveSchema.safeParse(request.body)
      if (!parseResult.success) {
        throw new AppError('INVALID_INPUT', { errors: parseResult.error.flatten().fieldErrors })
      }
      const result = await service.getMove(parseResult.data)
      request.log.info(
        {
          level: result.level,
          ply: parseResult.data.moves.length,
          nodes: result.nodes,
          elapsedMs: result.elapsedMs,
        },
        'CPU の手',
      )
      return reply.send({ data: result, meta: { timestamp: new Date().toISOString() } })
    },
  )
}
