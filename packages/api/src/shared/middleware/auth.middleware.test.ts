/**
 * 認証ミドルウェアのテスト
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { generateAccessToken } from '../utils/jwt.js'
import {
  type AuthMiddlewareRepository,
  LAST_ACTIVE_INTERVAL_MS,
  createAuthMiddleware,
  resetLastActiveCache,
} from './auth.middleware.js'

describe('AuthMiddleware', () => {
  let mockRepository: AuthMiddlewareRepository
  let middleware: ReturnType<typeof createAuthMiddleware>

  beforeEach(() => {
    mockRepository = {
      findActiveSessionByUserId: vi.fn(),
    }
    middleware = createAuthMiddleware(mockRepository)
  })

  describe('authenticate', () => {
    it('有効なトークンとセッションで認証が成功する', async () => {
      const userId = 'user-123'
      const token = generateAccessToken(userId)
      const authHeader = `Bearer ${token}`

      // セッションが存在する
      vi.mocked(mockRepository.findActiveSessionByUserId).mockResolvedValue({
        id: 'session-1',
        userId,
        token: 'session-token',
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24), // 24時間後
        createdAt: new Date(),
      })

      const result = await middleware.authenticate(authHeader)

      expect(result).toEqual({ userId })
      expect(mockRepository.findActiveSessionByUserId).toHaveBeenCalledWith(userId)
    })

    it('Authorizationヘッダーがない場合はエラー', async () => {
      await expect(middleware.authenticate(undefined)).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      })
    })

    it('Bearerスキームでない場合はエラー', async () => {
      await expect(middleware.authenticate('Basic abc123')).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      })
    })

    it('トークンが空の場合はエラー', async () => {
      await expect(middleware.authenticate('Bearer ')).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      })
    })

    it('無効なトークンの場合はエラー', async () => {
      await expect(middleware.authenticate('Bearer invalid-token')).rejects.toMatchObject({
        code: 'INVALID_TOKEN',
      })
    })

    it('セッションが存在しない場合はエラー（ログアウト済み）', async () => {
      const userId = 'user-123'
      const token = generateAccessToken(userId)
      const authHeader = `Bearer ${token}`

      // セッションが存在しない
      vi.mocked(mockRepository.findActiveSessionByUserId).mockResolvedValue(null)

      await expect(middleware.authenticate(authHeader)).rejects.toMatchObject({
        code: 'SESSION_EXPIRED',
      })
    })

    it('セッションの有効期限が切れている場合はエラー', async () => {
      const userId = 'user-123'
      const token = generateAccessToken(userId)
      const authHeader = `Bearer ${token}`

      // 期限切れのセッション
      vi.mocked(mockRepository.findActiveSessionByUserId).mockResolvedValue({
        id: 'session-1',
        userId,
        token: 'session-token',
        expiresAt: new Date(Date.now() - 1000), // 過去
        createdAt: new Date(),
      })

      await expect(middleware.authenticate(authHeader)).rejects.toMatchObject({
        code: 'SESSION_EXPIRED',
      })
    })
  })

  describe('最後に使った時刻', () => {
    const userId = 'user-last-active'
    const validSession = () => ({
      id: 'session-1',
      userId,
      token: 'session-token',
      expiresAt: new Date(Date.now() + 1000 * 60 * 60),
      createdAt: new Date(),
    })

    beforeEach(() => {
      resetLastActiveCache()
      vi.useRealTimers()
    })

    it('認証できたら記録する（古いときだけ書く条件つき）', async () => {
      const touchLastActive = vi.fn().mockResolvedValue(undefined)
      const repo: AuthMiddlewareRepository = {
        findActiveSessionByUserId: vi.fn().mockResolvedValue(validSession()),
        touchLastActive,
      }
      await createAuthMiddleware(repo).authenticate(`Bearer ${generateAccessToken(userId)}`)

      expect(touchLastActive).toHaveBeenCalledTimes(1)
      const [calledUserId, now, staleBefore] = touchLastActive.mock.calls[0] as [string, Date, Date]
      expect(calledUserId).toBe(userId)
      expect(now.getTime() - staleBefore.getTime()).toBe(LAST_ACTIVE_INTERVAL_MS)
    })

    it('間隔より短いうちは、何度呼ばれても1回しか書かない', async () => {
      const touchLastActive = vi.fn().mockResolvedValue(undefined)
      const repo: AuthMiddlewareRepository = {
        findActiveSessionByUserId: vi.fn().mockResolvedValue(validSession()),
        touchLastActive,
      }
      const mw = createAuthMiddleware(repo)
      const header = `Bearer ${generateAccessToken(userId)}`
      await mw.authenticate(header)
      await mw.authenticate(header)
      await mw.authenticate(header)
      expect(touchLastActive).toHaveBeenCalledTimes(1)
    })

    it('間隔が過ぎたらまた書く', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      const touchLastActive = vi.fn().mockResolvedValue(undefined)
      const repo: AuthMiddlewareRepository = {
        findActiveSessionByUserId: vi.fn().mockResolvedValue(validSession()),
        touchLastActive,
      }
      const mw = createAuthMiddleware(repo)
      const header = `Bearer ${generateAccessToken(userId)}`
      await mw.authenticate(header)
      vi.setSystemTime(Date.now() + LAST_ACTIVE_INTERVAL_MS + 1000)
      await mw.authenticate(header)
      vi.useRealTimers()
      expect(touchLastActive).toHaveBeenCalledTimes(2)
    })

    it('書くのに失敗しても認証は通る', async () => {
      const repo: AuthMiddlewareRepository = {
        findActiveSessionByUserId: vi.fn().mockResolvedValue(validSession()),
        touchLastActive: vi.fn().mockRejectedValue(new Error('db down')),
      }
      await expect(
        createAuthMiddleware(repo).authenticate(`Bearer ${generateAccessToken(userId)}`),
      ).resolves.toEqual({ userId })
    })

    it('セッションがなければ記録しない', async () => {
      const touchLastActive = vi.fn().mockResolvedValue(undefined)
      const repo: AuthMiddlewareRepository = {
        findActiveSessionByUserId: vi.fn().mockResolvedValue(null),
        touchLastActive,
      }
      await expect(
        createAuthMiddleware(repo).authenticate(`Bearer ${generateAccessToken(userId)}`),
      ).rejects.toMatchObject({ code: 'SESSION_EXPIRED' })
      expect(touchLastActive).not.toHaveBeenCalled()
    })
  })
})
