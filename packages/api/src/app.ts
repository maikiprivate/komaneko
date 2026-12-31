import { randomUUID } from 'node:crypto'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import Fastify, { type FastifyPluginAsync } from 'fastify'
import { prisma } from './db/client.js'
import { adminBackupRouter } from './modules/admin/backup/backup.router.js'
import { adminDashboardRouter } from './modules/admin/dashboard/dashboard.router.js'
import { adminFeedbackRouter } from './modules/admin/feedback/feedback.router.js'
import { isKifuEnabled } from './modules/admin/kifu/kifu.enabled.js'
import { adminLessonRouter } from './modules/admin/lesson/lesson.router.js'
import { adminSkipTestRouter } from './modules/admin/skip-test/skip-test.router.js'
import { adminTsumeshogiRouter } from './modules/admin/tsumeshogi/tsumeshogi.router.js'
import { adminUsersRouter } from './modules/admin/users/users.router.js'
import { authRouter } from './modules/auth/auth.router.js'
import { checkCpuEngineFiles, readCpuEngineConfig } from './modules/cpu/cpu.enabled.js'
import { cpuRouter } from './modules/cpu/cpu.router.js'
import { type EnginePool, createYaneuraouPool } from './modules/cpu/engine-pool.js'
import { dailyRouter } from './modules/daily/daily.router.js'
import { feedbackRouter } from './modules/feedback/feedback.router.js'
import { heartsRouter } from './modules/hearts/hearts.router.js'
import { learningRouter } from './modules/learning/learning.router.js'
import { lessonRouter } from './modules/lesson/lesson.router.js'
import { skipTestRouter } from './modules/skip-test/skip-test.router.js'
import { tsumeshogiRouter } from './modules/tsumeshogi/tsumeshogi.router.js'
import { errorHandler } from './shared/errors/index.js'
import { getClientIp, isBehindFlyProxy } from './shared/utils/clientIp.js'

const isDev = process.env.NODE_ENV !== 'production'

export interface BuildAppOptions {
  /**
   * Fly-Client-IP ヘッダーを利用者の IP として信じるか。
   * 既定は Fly の上で動いているとき（FLY_APP_NAME があるとき）だけ true
   */
  trustFlyClientIp?: boolean
  /**
   * サーバーの CPU（やねうら王）のプール。省略すると環境変数（YANEURAOU_BIN・YANEURAOU_EVAL_DIR）から作る。
   * null なら CPU の API を出さない（テスト用）
   */
  cpuPool?: EnginePool | null
}

export async function buildApp(options: BuildAppOptions = {}) {
  const trustFlyClientIp = options.trustFlyClientIp ?? isBehindFlyProxy()

  const app = Fastify({
    logger: {
      level: isDev ? 'debug' : 'info',
    },
    genReqId: () => randomUUID(),
  })

  // CORS設定
  await app.register(cors, {
    origin: isDev ? true : process.env.ALLOWED_ORIGINS?.split(',') || false,
    credentials: true,
    exposedHeaders: ['X-Min-App-Version'],
  })

  // レート制限（1分間に100リクエストまで）。利用者の IP ごとに数える
  // （Fly の後ろでは Fly-Client-IP。詳しくは shared/utils/clientIp.ts）
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    keyGenerator: (request) => getClientIp(request, trustFlyClientIp),
  })

  // エラーハンドラを登録
  app.setErrorHandler(errorHandler)

  // 全レスポンスに最小アプリバージョンをヘッダーで付与
  // デフォルト0.0.0: 環境変数未設定時は強制アップデートを無効化
  const minAppVersion = process.env.MIN_APP_VERSION || '0.0.0'
  app.addHook('onSend', async (_request, reply) => {
    reply.header('X-Min-App-Version', minAppVersion)
  })

  // ルートエンドポイント
  app.get('/', async () => {
    return { message: 'Komaneko API' }
  })

  // ヘルスチェック
  app.get('/api/health', async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`
      return {
        status: 'ok',
        timestamp: new Date().toISOString(),
        db: 'connected',
      }
    } catch {
      return reply.status(503).send({
        status: 'error',
        timestamp: new Date().toISOString(),
        db: 'disconnected',
      })
    }
  })

  // 認証API
  await app.register(authRouter, { prefix: '/api/auth' })

  // ハートAPI
  await app.register(heartsRouter, { prefix: '/api/hearts' })

  // 学習API
  await app.register(learningRouter, { prefix: '/api/learning' })

  // レッスンAPI
  await app.register(lessonRouter, { prefix: '/api/lesson' })

  // 詰将棋API
  await app.register(tsumeshogiRouter, { prefix: '/api/tsumeshogi' })

  // 今日の1問API
  await app.register(dailyRouter, { prefix: '/api/daily' })

  // ご意見API
  await app.register(feedbackRouter, { prefix: '/api/feedback' })

  // 飛び級テストAPI
  await app.register(skipTestRouter, { prefix: '/api/skip-test' })

  // 管理者用レッスンAPI
  await app.register(adminLessonRouter, { prefix: '/api/admin/lesson' })

  // 管理者用バックアップAPI
  await app.register(adminBackupRouter, { prefix: '/api/admin/backup' })

  // 管理者用ご意見API
  await app.register(adminFeedbackRouter, { prefix: '/api/admin/feedback' })

  // 管理者用 飛び級テストAPI
  await app.register(adminSkipTestRouter, { prefix: '/api/admin/skip-test' })

  // 詰将棋管理API（管理者専用）
  await app.register(adminTsumeshogiRouter, { prefix: '/api/admin/tsumeshogi' })

  // 管理者用 ユーザーAPI（見るだけ）
  await app.register(adminUsersRouter, { prefix: '/api/admin/users' })

  // 管理者用 ダッシュボードAPI
  await app.register(adminDashboardRouter, { prefix: '/api/admin/dashboard' })

  // 参考棋譜（管理者専用・手元だけ）。KIFU_DATABASE_URL があり本番でないときだけ出す。
  // 本番のビルド（tsc）には入れないので、文字列の変数で読み込む（tsconfig.json の exclude）
  if (isKifuEnabled()) {
    const kifuRouterPath = './modules/admin/kifu/kifu.router.js'
    const { adminKifuRouter } = (await import(kifuRouterPath)) as {
      adminKifuRouter: FastifyPluginAsync
    }
    await app.register(adminKifuRouter, { prefix: '/api/admin/kifu' })
  }

  // サーバーの CPU（やねうら王）。設定があるときだけ出す（docs/designs/cpu-yaneuraou.md）
  const cpuPool = options.cpuPool === undefined ? createCpuPoolFromEnv(app.log) : options.cpuPool
  if (cpuPool) {
    await app.register(cpuRouter, { prefix: '/api/cpu', pool: cpuPool })
    app.addHook('onClose', async () => {
      await cpuPool.close()
    })
  }

  return app
}

function createCpuPoolFromEnv(log: {
  warn: (obj: unknown, msg?: string) => void
  info: (obj: unknown, msg?: string) => void
}) {
  const config = readCpuEngineConfig()
  if (!config) return null
  for (const problem of checkCpuEngineFiles(config)) log.warn(problem)
  const pool = createYaneuraouPool(
    { bin: config.bin, evalDir: config.evalDir, fvScale: config.fvScale, hashMb: config.hashMb },
    {
      size: config.poolSize,
      maxQueue: config.maxQueue,
      queueTimeoutMs: config.queueTimeoutMs,
      log,
    },
  )
  // 最初の1手を待たせないよう、先に起こしておく
  void pool.warmUp()
  log.info({ poolSize: config.poolSize }, 'サーバーの CPU（やねうら王）を使う')
  return pool
}
