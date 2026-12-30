import { randomUUID } from 'node:crypto'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import Fastify from 'fastify'
import { prisma } from './db/client.js'
import { adminBackupRouter } from './modules/admin/backup/backup.router.js'
import { adminFeedbackRouter } from './modules/admin/feedback/feedback.router.js'
import { adminLessonRouter } from './modules/admin/lesson/lesson.router.js'
import { authRouter } from './modules/auth/auth.router.js'
import { dailyRouter } from './modules/daily/daily.router.js'
import { feedbackRouter } from './modules/feedback/feedback.router.js'
import { heartsRouter } from './modules/hearts/hearts.router.js'
import { learningRouter } from './modules/learning/learning.router.js'
import { lessonRouter } from './modules/lesson/lesson.router.js'
import { tsumeshogiRouter } from './modules/tsumeshogi/tsumeshogi.router.js'
import { errorHandler } from './shared/errors/index.js'

const isDev = process.env.NODE_ENV !== 'production'

export async function buildApp() {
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

  // レート制限（1分間に100リクエストまで）
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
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

  // 管理者用レッスンAPI
  await app.register(adminLessonRouter, { prefix: '/api/admin/lesson' })

  // 管理者用バックアップAPI
  await app.register(adminBackupRouter, { prefix: '/api/admin/backup' })

  // 管理者用ご意見API
  await app.register(adminFeedbackRouter, { prefix: '/api/admin/feedback' })

  return app
}
