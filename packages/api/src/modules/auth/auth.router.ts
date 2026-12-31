/**
 * 認証APIルーター
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../db/client.js'
import { AppError } from '../../shared/errors/AppError.js'
import { createAuthMiddleware } from '../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from './auth.repository.js'
import { loginSchema, registerSchema } from './auth.schema.js'
import { AuthService } from './auth.service.js'

// Fastifyの型拡張は src/types/fastify.d.ts で定義

/**
 * ログイン・登録の回数の上限（接続元の IP ごと。数え方は app.ts の keyGenerator と同じ）
 *
 * 全体の上限（1分100回）だけだと、パスワードの総当たりを1分に100回まで許してしまう。
 * 学校や家族で同じ回線から使う人もいるので、厳しすぎない数にする。
 */
export const LOGIN_PER_MINUTE_LIMIT = 10
export const REGISTER_PER_MINUTE_LIMIT = 5

function authRateLimit(max: number) {
  return {
    rateLimit: {
      max,
      timeWindow: '1 minute',
      errorResponseBuilder: () => new AppError('AUTH_RATE_LIMITED'),
    },
  }
}

/** 認証不要なルート（明示的に除外） */
const PUBLIC_ROUTES = ['/register', '/login', '/guest']

/**
 * ゲストを作る回数の上限（接続元の IP ごと・1時間）。
 * 携帯の回線は IP を何人かで分けることがあるので、厳しすぎない数にする
 */
export const GUEST_CREATE_PER_HOUR = 10

/** ゲストを登録する（upgrade）回数の上限（接続元の IP ごと・1分） */
export const GUEST_UPGRADE_PER_MINUTE = 10

export async function authRouter(app: FastifyInstance) {
  // 依存関係の初期化
  const repository = createAuthRepository(prisma)
  const authService = new AuthService(repository)
  const authMiddleware = createAuthMiddleware(repository)

  // 認証フック: PUBLIC_ROUTES以外は自動的に認証を要求
  app.addHook('preHandler', async (request) => {
    // request.urlから認証不要ルートをチェック
    // /api/auth/register -> /register にマッチさせるため、prefixを除去
    const urlPath = request.url.split('?')[0] ?? '' // クエリパラメータを除去
    const routePath = urlPath.replace(/^\/api\/auth/, '') // prefix除去
    if (PUBLIC_ROUTES.includes(routePath)) {
      return
    }
    request.user = await authMiddleware.authenticate(request.headers.authorization)
  })

  /**
   * POST /api/auth/register - 新規登録
   */
  app.post(
    '/register',
    { config: authRateLimit(REGISTER_PER_MINUTE_LIMIT) },
    async (request, reply) => {
      // バリデーション
      const parseResult = registerSchema.safeParse(request.body)
      if (!parseResult.success) {
        throw new AppError('INVALID_INPUT', {
          errors: parseResult.error.flatten().fieldErrors,
        })
      }

      const result = await authService.register(parseResult.data)

      return reply.status(201).send({
        data: result,
        meta: { timestamp: new Date().toISOString() },
      })
    },
  )

  /**
   * POST /api/auth/guest - ゲストを作る（ログインせずに始める）
   */
  app.post(
    '/guest',
    { config: { rateLimit: { max: GUEST_CREATE_PER_HOUR, timeWindow: '1 hour' } } },
    async (_request, reply) => {
      const result = await authService.createGuest()

      return reply.status(201).send({
        data: result,
        meta: { timestamp: new Date().toISOString() },
      })
    },
  )

  /**
   * POST /api/auth/upgrade - ゲストを本物のアカウントにする（同じユーザーのまま）
   * 認証必須（preHandlerで自動認証）
   */
  app.post(
    '/upgrade',
    { config: { rateLimit: { max: GUEST_UPGRADE_PER_MINUTE, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const userId = getAuthenticatedUserId(request)
      const parseResult = registerSchema.safeParse(request.body)
      if (!parseResult.success) {
        throw new AppError('INVALID_INPUT', {
          errors: parseResult.error.flatten().fieldErrors,
        })
      }

      const result = await authService.upgradeGuest(userId, parseResult.data)

      return reply.send({
        data: result,
        meta: { timestamp: new Date().toISOString() },
      })
    },
  )

  /**
   * POST /api/auth/login - ログイン
   */
  app.post('/login', { config: authRateLimit(LOGIN_PER_MINUTE_LIMIT) }, async (request, reply) => {
    // バリデーション
    const parseResult = loginSchema.safeParse(request.body)
    if (!parseResult.success) {
      throw new AppError('INVALID_INPUT', {
        errors: parseResult.error.flatten().fieldErrors,
      })
    }

    const result = await authService.login(parseResult.data)

    return reply.send({
      data: result,
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * POST /api/auth/logout - ログアウト
   * 認証必須（preHandlerで自動認証）
   */
  app.post('/logout', async (request, reply) => {
    const userId = getAuthenticatedUserId(request)
    await authService.logout(userId)

    return reply.send({
      data: { message: 'ログアウトしました' },
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * GET /api/auth/me - 現在のユーザー情報取得
   * 認証必須（preHandlerで自動認証）
   */
  app.get('/me', async (request, reply) => {
    const userId = getAuthenticatedUserId(request)
    const user = await authService.getCurrentUser(userId)
    // ゲストのセッションが切れそうなら延ばす（新しいトークンを返す）
    const renewedAccessToken = await authService.renewGuestSessionIfNeeded(user)

    return reply.send({
      data: renewedAccessToken ? { user, renewedAccessToken } : { user },
      meta: { timestamp: new Date().toISOString() },
    })
  })

  /**
   * DELETE /api/auth/me - アカウント削除（退会）
   * 認証必須（preHandlerで自動認証）
   */
  app.delete('/me', async (request, reply) => {
    const userId = getAuthenticatedUserId(request)
    await authService.deleteAccount(userId)

    return reply.send({
      data: { message: 'アカウントを削除しました' },
      meta: { timestamp: new Date().toISOString() },
    })
  })
}
