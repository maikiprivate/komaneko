/**
 * 認証ミドルウェア
 *
 * JWT検証とDBセッション確認を行い、認証済みユーザー情報を返す。
 * ログアウト後のJWT無効化に対応するため、DBセッションの存在確認も必須。
 */

import type { Session } from '@prisma/client'

import { AppError } from '../errors/AppError.js'
import { verifyAccessToken } from '../utils/jwt.js'

/** 認証済みユーザー情報 */
export interface AuthenticatedUser {
  userId: string
}

/** ミドルウェアで使用するリポジトリ */
export interface AuthMiddlewareRepository {
  findActiveSessionByUserId(userId: string): Promise<Session | null>
  /**
   * 「最後に使った時刻」を now にし（staleBefore より古いか、まだないときだけ）、使った日（JST）を足す。
   * 省略したリポジトリでは記録しない
   */
  touchLastActive?(userId: string, now: Date, staleBefore: Date): Promise<void>
}

/** 「最後に使った時刻」を書く間隔（毎リクエストは書かない） */
export const LAST_ACTIVE_INTERVAL_MS = 5 * 60 * 1000

/** 書きすぎないための覚え（ユーザーID → 最後に書いた時刻）。サーバーのプロセスごと */
const lastTouchedAt = new Map<string, number>()
const LAST_TOUCHED_MAX_ENTRIES = 10_000

/** テスト用: 覚えを消す */
export function resetLastActiveCache(): void {
  lastTouchedAt.clear()
}

/**
 * 「最後に使った時刻」を記録する（失敗しても認証は止めない・待たない）
 */
function recordLastActive(repository: AuthMiddlewareRepository, userId: string, now: Date): void {
  if (!repository.touchLastActive) return
  const last = lastTouchedAt.get(userId)
  if (last !== undefined && now.getTime() - last < LAST_ACTIVE_INTERVAL_MS) return
  if (lastTouchedAt.size >= LAST_TOUCHED_MAX_ENTRIES) lastTouchedAt.clear()
  lastTouchedAt.set(userId, now.getTime())
  const staleBefore = new Date(now.getTime() - LAST_ACTIVE_INTERVAL_MS)
  repository.touchLastActive(userId, now, staleBefore).catch(() => {
    // 書けなかったら次のリクエストでまた試す
    lastTouchedAt.delete(userId)
  })
}

/**
 * 認証ミドルウェアを作成
 */
export function createAuthMiddleware(repository: AuthMiddlewareRepository) {
  return {
    /**
     * 認証を行う
     * @param authHeader Authorizationヘッダーの値
     * @returns 認証済みユーザー情報
     * @throws AppError 認証失敗時
     */
    async authenticate(authHeader: string | undefined): Promise<AuthenticatedUser> {
      // 1. Authorizationヘッダーの検証
      if (!authHeader) {
        throw new AppError('UNAUTHORIZED')
      }

      // 2. Bearerスキームの検証
      if (!authHeader.startsWith('Bearer ')) {
        throw new AppError('UNAUTHORIZED')
      }

      // 3. トークンの抽出
      const token = authHeader.slice(7) // 'Bearer '.length === 7
      if (!token) {
        throw new AppError('UNAUTHORIZED')
      }

      // 4. JWTの検証（署名・有効期限）
      const payload = verifyAccessToken(token)

      // 5. DBセッションの確認（ログアウト後の無効化対応）
      const session = await repository.findActiveSessionByUserId(payload.userId)
      if (!session) {
        throw new AppError('SESSION_EXPIRED')
      }

      // 6. セッションの有効期限確認
      if (session.expiresAt < new Date()) {
        throw new AppError('SESSION_EXPIRED')
      }

      // 7. 最後に使った時刻（管理画面の「最後に使った日」・ダッシュボード）
      recordLastActive(repository, payload.userId, new Date())

      return { userId: payload.userId }
    },
  }
}
