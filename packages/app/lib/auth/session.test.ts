import { describe, expect, it, vi } from 'vitest'

// client.ts が読む端末の機能は使わない
vi.mock('./tokenStorage', () => ({ getToken: async () => null }))
vi.mock('../version/updateStore', () => ({ checkMinVersionFromHeaders: () => {} }))

import { ApiError } from '../api/client'
import { isInvalidSessionError, toAuthState } from './session'

describe('isInvalidSessionError', () => {
  it('トークンが使えないときだけ true', () => {
    expect(isInvalidSessionError(new ApiError('SESSION_EXPIRED', ''))).toBe(true)
    expect(isInvalidSessionError(new ApiError('INVALID_TOKEN', ''))).toBe(true)
    expect(isInvalidSessionError(new ApiError('TOKEN_EXPIRED', ''))).toBe(true)
    expect(isInvalidSessionError(new ApiError('UNAUTHORIZED', ''))).toBe(true)
    expect(isInvalidSessionError(new ApiError('USER_NOT_FOUND', ''))).toBe(true)
  })

  it('ネットにつながらない・サーバーの不調では消さない', () => {
    expect(isInvalidSessionError(new ApiError('NETWORK_ERROR', ''))).toBe(false)
    expect(isInvalidSessionError(new ApiError('INTERNAL_ERROR', ''))).toBe(false)
    expect(isInvalidSessionError(new ApiError('RATE_LIMITED', ''))).toBe(false)
    expect(isInvalidSessionError(new Error('boom'))).toBe(false)
  })
})

describe('toAuthState', () => {
  it('ゲストは email・username なしで isGuest', () => {
    expect(toAuthState({ id: 'g1', email: null, username: null, isGuest: true })).toEqual({
      isAuthenticated: true,
      userId: 'g1',
      username: undefined,
      email: undefined,
      isGuest: true,
    })
  })

  it('登録した人', () => {
    expect(
      toAuthState({ id: 'u1', email: 'a@example.com', username: 'みけ', isGuest: false }),
    ).toEqual({
      isAuthenticated: true,
      userId: 'u1',
      username: 'みけ',
      email: 'a@example.com',
      isGuest: false,
    })
  })
})
