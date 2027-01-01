/**
 * 認証の状態の決まりごと（AuthContext から使う。テストしやすいよう React に依らない）
 */

import type { User } from '../api/auth'
import { ApiError, type ApiErrorCode } from '../api/client'
import type { AuthState } from './authStorage'

/** トークンが使えない（消してよい）ときのエラー */
const INVALID_SESSION_CODES: ReadonlySet<ApiErrorCode> = new Set([
  'UNAUTHORIZED',
  'SESSION_EXPIRED',
  'INVALID_TOKEN',
  'TOKEN_EXPIRED',
  'USER_NOT_FOUND',
])

/**
 * 起動のときの /me の失敗で、トークンを消してよいか。
 * ネットにつながらない・サーバーの不調では消さない（ゲストは消すと記録がたどれなくなるため）
 */
export function isInvalidSessionError(error: unknown): boolean {
  return error instanceof ApiError && INVALID_SESSION_CODES.has(error.code)
}

/** サーバーのユーザーから、端末に残す認証状態を作る */
export function toAuthState(user: User): AuthState {
  return {
    isAuthenticated: true,
    userId: user.id,
    username: user.username ?? undefined,
    email: user.email ?? undefined,
    isGuest: user.isGuest,
  }
}
