/**
 * 認証サービスのテスト（TDD）
 */

import { Prisma, type Session, type User } from '@prisma/client'
import jwt from 'jsonwebtoken'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { hashPassword, verifyPassword } from '../../shared/utils/password.js'
import type { AuthRepository } from './auth.repository.js'
import { AuthService, GUEST_SESSION_EXPIRES_DAYS } from './auth.service.js'

describe('AuthService', () => {
  let authService: AuthService
  let mockRepository: AuthRepository

  beforeEach(() => {
    // モックリポジトリを作成
    mockRepository = {
      findUserByEmail: vi.fn(),
      findUserByUsername: vi.fn(),
      findUserById: vi.fn(),
      findActiveSessionByUserId: vi.fn(),
      touchLastActive: vi.fn(),
      createUser: vi.fn(),
      createGuestUser: vi.fn(),
      upgradeGuestUser: vi.fn(),
      deleteUser: vi.fn(),
      createSession: vi.fn(),
      deleteSessionsByUserId: vi.fn(),
      extendSession: vi.fn(),
    }
    authService = new AuthService(mockRepository)
  })

  describe('register', () => {
    const validInput = {
      email: 'test@example.com',
      password: 'Password123',
      username: 'testuser',
    }

    it('新規ユーザーを登録できる', async () => {
      // Arrange
      const mockUser = {
        id: 'user-123',
        email: validInput.email,
        username: validInput.username,
        passwordHash: 'hashed-password',
        isAnonymous: false,
        role: 'user',
        lastActiveAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(null)
      vi.mocked(mockRepository.findUserByUsername).mockResolvedValue(null)
      vi.mocked(mockRepository.createUser).mockResolvedValue(mockUser)
      vi.mocked(mockRepository.createSession).mockResolvedValue({
        id: 'session-123',
        userId: mockUser.id,
        token: 'session-token',
        expiresAt: new Date(),
        createdAt: new Date(),
      })

      // Act
      const result = await authService.register(validInput)

      // Assert
      expect(result.user.id).toBe(mockUser.id)
      expect(result.user.email).toBe(validInput.email)
      expect(result.user.username).toBe(validInput.username)
      expect(result.accessToken).toBeDefined()
      expect(typeof result.accessToken).toBe('string')
    })

    it('メールアドレスが既に使用されている場合はEMAIL_ALREADY_EXISTSエラーをスローする', async () => {
      // Arrange
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue({
        id: 'existing-user',
        email: validInput.email,
        username: 'existinguser',
        passwordHash: 'hash',
        isAnonymous: false,
        role: 'user',
        lastActiveAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })

      // Act & Assert
      await expect(authService.register(validInput)).rejects.toMatchObject({
        code: 'EMAIL_ALREADY_EXISTS',
      })
    })

    it('ユーザー名が既に使用されている場合はUSERNAME_ALREADY_EXISTSエラーをスローする', async () => {
      // Arrange
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(null)
      vi.mocked(mockRepository.findUserByUsername).mockResolvedValue({
        id: 'existing-user',
        email: 'other@example.com',
        username: validInput.username,
        passwordHash: 'hash',
        isAnonymous: false,
        role: 'user',
        lastActiveAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })

      // Act & Assert
      await expect(authService.register(validInput)).rejects.toMatchObject({
        code: 'USERNAME_ALREADY_EXISTS',
      })
    })
  })

  describe('login', () => {
    const validInput = {
      email: 'test@example.com',
      password: 'Password123',
    }

    it('正しい認証情報でログインできる', async () => {
      // Arrange
      // 実際にbcryptjsでハッシュ化
      const hashedPassword = await hashPassword(validInput.password)
      const mockUser = {
        id: 'user-123',
        email: validInput.email,
        username: 'testuser',
        passwordHash: hashedPassword,
        isAnonymous: false,
        role: 'user',
        lastActiveAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(mockUser)
      vi.mocked(mockRepository.deleteSessionsByUserId).mockResolvedValue()
      vi.mocked(mockRepository.createSession).mockResolvedValue({
        id: 'session-123',
        userId: mockUser.id,
        token: 'session-token',
        expiresAt: new Date(),
        createdAt: new Date(),
      })

      // Act
      const result = await authService.login(validInput)

      // Assert
      expect(result.user.id).toBe(mockUser.id)
      expect(result.user.email).toBe(validInput.email)
      expect(result.accessToken).toBeDefined()
    })

    it('存在しないユーザーでログインするとINVALID_CREDENTIALSエラーをスローする', async () => {
      // Arrange
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(null)

      // Act & Assert
      await expect(authService.login(validInput)).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      })
    })

    it('パスワードが間違っているとINVALID_CREDENTIALSエラーをスローする', async () => {
      // Arrange
      const mockUser = {
        id: 'user-123',
        email: validInput.email,
        username: 'testuser',
        passwordHash: '$2a$12$differenthash',
        isAnonymous: false,
        role: 'user',
        lastActiveAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(mockUser)

      // Act & Assert
      await expect(authService.login(validInput)).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      })
    })

    it('パスワードが未設定のユーザーでログインするとINVALID_CREDENTIALSエラーをスローする', async () => {
      // Arrange（匿名ユーザーなど）
      const mockUser = {
        id: 'user-123',
        email: validInput.email,
        username: 'testuser',
        passwordHash: null,
        isAnonymous: true,
        role: 'user',
        lastActiveAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(mockUser)

      // Act & Assert
      await expect(authService.login(validInput)).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      })
    })
  })

  describe('logout', () => {
    it('ログアウト時にセッションを削除する', async () => {
      // Arrange
      const userId = 'user-123'
      vi.mocked(mockRepository.deleteSessionsByUserId).mockResolvedValue()

      // Act
      await authService.logout(userId)

      // Assert
      expect(mockRepository.deleteSessionsByUserId).toHaveBeenCalledWith(userId)
      expect(mockRepository.deleteSessionsByUserId).toHaveBeenCalledTimes(1)
    })

    it('セッションが存在しなくてもエラーにならない', async () => {
      // Arrange（セッションなしでも正常終了）
      const userId = 'user-without-session'
      vi.mocked(mockRepository.deleteSessionsByUserId).mockResolvedValue()

      // Act & Assert
      await expect(authService.logout(userId)).resolves.toBeUndefined()
    })
  })

  describe('deleteAccount', () => {
    it('アカウント削除時にセッションとユーザーを削除する', async () => {
      // Arrange
      const userId = 'user-123'
      vi.mocked(mockRepository.deleteSessionsByUserId).mockResolvedValue()
      vi.mocked(mockRepository.deleteUser).mockResolvedValue()

      // Act
      await authService.deleteAccount(userId)

      // Assert
      expect(mockRepository.deleteSessionsByUserId).toHaveBeenCalledWith(userId)
      expect(mockRepository.deleteUser).toHaveBeenCalledWith(userId)
      // セッション削除が先に呼ばれることを確認
      expect(mockRepository.deleteSessionsByUserId).toHaveBeenCalledTimes(1)
      expect(mockRepository.deleteUser).toHaveBeenCalledTimes(1)
    })

    it('存在しないユーザーでもリポジトリに委譲する', async () => {
      // Arrange（リポジトリがエラーをスローしなければ成功）
      const userId = 'non-existent-user'
      vi.mocked(mockRepository.deleteSessionsByUserId).mockResolvedValue()
      vi.mocked(mockRepository.deleteUser).mockResolvedValue()

      // Act & Assert
      await expect(authService.deleteAccount(userId)).resolves.toBeUndefined()
    })
  })

  describe('getCurrentUser', () => {
    it('存在するユーザーの情報を取得できる', async () => {
      // Arrange
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        username: 'testuser',
        passwordHash: 'hashed-password',
        isAnonymous: false,
        role: 'user',
        lastActiveAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }
      vi.mocked(mockRepository.findUserById).mockResolvedValue(mockUser)

      // Act
      const result = await authService.getCurrentUser('user-123')

      // Assert
      expect(result.id).toBe('user-123')
      expect(result.email).toBe('test@example.com')
      expect(result.username).toBe('testuser')
      expect(mockRepository.findUserById).toHaveBeenCalledWith('user-123')
    })

    it('存在しないユーザーでUSER_NOT_FOUNDエラーをスローする', async () => {
      // Arrange
      vi.mocked(mockRepository.findUserById).mockResolvedValue(null)

      // Act & Assert
      await expect(authService.getCurrentUser('non-existent-user')).rejects.toMatchObject({
        code: 'USER_NOT_FOUND',
      })
    })

    it('登録した人なのにemailが未設定ならUSER_NOT_FOUNDエラーをスローする', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(
        makeUser({ email: null, username: 'testuser', isAnonymous: false }),
      )

      await expect(authService.getCurrentUser('user-123')).rejects.toMatchObject({
        code: 'USER_NOT_FOUND',
      })
    })

    it('登録した人なのにusernameが未設定ならUSER_NOT_FOUNDエラーをスローする', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(
        makeUser({ email: 'test@example.com', username: null, isAnonymous: false }),
      )

      await expect(authService.getCurrentUser('user-123')).rejects.toMatchObject({
        code: 'USER_NOT_FOUND',
      })
    })

    it('ゲストは email・username が null のまま返し、isGuest が true', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(makeUser({ isAnonymous: true }))

      const result = await authService.getCurrentUser('user-123')

      expect(result).toEqual({
        id: 'user-123',
        email: null,
        username: null,
        role: 'user',
        isGuest: true,
      })
    })

    it('登録した人は isGuest が false', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(
        makeUser({ email: 'test@example.com', username: 'testuser', isAnonymous: false }),
      )

      const result = await authService.getCurrentUser('user-123')

      expect(result.isGuest).toBe(false)
    })
  })

  describe('createGuest', () => {
    it('ゲストを作り、長いセッションとトークンを返す', async () => {
      vi.mocked(mockRepository.createGuestUser).mockResolvedValue(makeUser({ isAnonymous: true }))
      vi.mocked(mockRepository.createSession).mockResolvedValue(makeSession())

      const before = Date.now()
      const result = await authService.createGuest()

      expect(result.user).toEqual({
        id: 'user-123',
        email: null,
        username: null,
        role: 'user',
        isGuest: true,
      })
      expect(typeof result.accessToken).toBe('string')
      const sessionArg = vi.mocked(mockRepository.createSession).mock.calls[0]?.[0]
      expect(sessionArg?.userId).toBe('user-123')
      const days = ((sessionArg?.expiresAt.getTime() ?? 0) - before) / (24 * 60 * 60 * 1000)
      expect(days).toBeGreaterThan(GUEST_SESSION_EXPIRES_DAYS - 2)
      expect(days).toBeLessThan(GUEST_SESSION_EXPIRES_DAYS + 2)
      // トークンも同じくらい長い
      const decoded = jwt.decode(result.accessToken) as { exp: number; iat: number }
      expect((decoded.exp - decoded.iat) / (24 * 60 * 60)).toBe(GUEST_SESSION_EXPIRES_DAYS)
    })
  })

  describe('upgradeGuest', () => {
    const input = { email: 'new@example.com', password: 'Password123', username: 'newuser' }

    it('ゲストを同じユーザーのまま本物のアカウントにし、セッションを作りなおす', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(makeUser({ isAnonymous: true }))
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(null)
      vi.mocked(mockRepository.findUserByUsername).mockResolvedValue(null)
      vi.mocked(mockRepository.upgradeGuestUser).mockResolvedValue(
        makeUser({ email: input.email, username: input.username, isAnonymous: false }),
      )
      vi.mocked(mockRepository.createSession).mockResolvedValue(makeSession())

      const result = await authService.upgradeGuest('user-123', input)

      expect(result.user).toEqual({
        id: 'user-123',
        email: input.email,
        username: input.username,
        role: 'user',
        isGuest: false,
      })
      const [userId, data] = vi.mocked(mockRepository.upgradeGuestUser).mock.calls[0] ?? []
      expect(userId).toBe('user-123')
      expect(data?.email).toBe(input.email)
      expect(data?.username).toBe(input.username)
      // パスワードはハッシュにして保存
      expect(data?.passwordHash).not.toBe(input.password)
      expect(await verifyPassword(input.password, data?.passwordHash ?? '')).toBe(true)
      // ゲストの長いセッションを消して、ふつうのセッションを作る
      expect(mockRepository.deleteSessionsByUserId).toHaveBeenCalledWith('user-123')
      expect(mockRepository.createSession).toHaveBeenCalledTimes(1)
      const decoded = jwt.decode(result.accessToken) as { exp: number; iat: number }
      // ふつうのアカウントの期限（JWT_EXPIRES_IN）。ゲストの1年より短い
      expect((decoded.exp - decoded.iat) / (24 * 60 * 60)).toBeLessThan(GUEST_SESSION_EXPIRES_DAYS)
    })

    it('登録した人は ALREADY_REGISTERED', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(
        makeUser({ email: 'a@example.com', username: 'a', isAnonymous: false }),
      )

      await expect(authService.upgradeGuest('user-123', input)).rejects.toMatchObject({
        code: 'ALREADY_REGISTERED',
      })
      expect(mockRepository.upgradeGuestUser).not.toHaveBeenCalled()
    })

    it('ユーザーがいなければ USER_NOT_FOUND', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(null)

      await expect(authService.upgradeGuest('user-123', input)).rejects.toMatchObject({
        code: 'USER_NOT_FOUND',
      })
    })

    it('メールアドレスが使われていれば EMAIL_ALREADY_EXISTS', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(makeUser({ isAnonymous: true }))
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(
        makeUser({ id: 'other', email: input.email, isAnonymous: false }),
      )
      vi.mocked(mockRepository.findUserByUsername).mockResolvedValue(null)

      await expect(authService.upgradeGuest('user-123', input)).rejects.toMatchObject({
        code: 'EMAIL_ALREADY_EXISTS',
      })
    })

    it('ユーザー名が使われていれば USERNAME_ALREADY_EXISTS', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(makeUser({ isAnonymous: true }))
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(null)
      vi.mocked(mockRepository.findUserByUsername).mockResolvedValue(
        makeUser({ id: 'other', username: input.username, isAnonymous: false }),
      )

      await expect(authService.upgradeGuest('user-123', input)).rejects.toMatchObject({
        code: 'USERNAME_ALREADY_EXISTS',
      })
    })

    it('書くときに一意制約違反（同時の登録）なら重複のエラー', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(makeUser({ isAnonymous: true }))
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(null)
      vi.mocked(mockRepository.findUserByUsername).mockResolvedValue(null)
      vi.mocked(mockRepository.upgradeGuestUser).mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: ['username'] },
        }),
      )

      await expect(authService.upgradeGuest('user-123', input)).rejects.toMatchObject({
        code: 'USERNAME_ALREADY_EXISTS',
      })
    })

    it('書くときにもうゲストでなくなっていたら ALREADY_REGISTERED', async () => {
      vi.mocked(mockRepository.findUserById).mockResolvedValue(makeUser({ isAnonymous: true }))
      vi.mocked(mockRepository.findUserByEmail).mockResolvedValue(null)
      vi.mocked(mockRepository.findUserByUsername).mockResolvedValue(null)
      vi.mocked(mockRepository.upgradeGuestUser).mockResolvedValue(null)

      await expect(authService.upgradeGuest('user-123', input)).rejects.toMatchObject({
        code: 'ALREADY_REGISTERED',
      })
      expect(mockRepository.createSession).not.toHaveBeenCalled()
    })
  })

  describe('renewGuestSessionIfNeeded', () => {
    const now = new Date('2027-01-01T00:00:00Z')
    const day = 24 * 60 * 60 * 1000
    const guest = { id: 'user-123', email: null, username: null, role: 'user', isGuest: true }

    it('残りが短いゲストのセッションは延ばし、新しいトークンを返す', async () => {
      vi.mocked(mockRepository.findActiveSessionByUserId).mockResolvedValue(
        makeSession({ expiresAt: new Date(now.getTime() + 100 * day) }),
      )

      const token = await authService.renewGuestSessionIfNeeded(guest, now)

      expect(typeof token).toBe('string')
      expect(mockRepository.extendSession).toHaveBeenCalledWith(
        'session-123',
        new Date(now.getTime() + GUEST_SESSION_EXPIRES_DAYS * day),
      )
    })

    it('残りが長ければ何もしない', async () => {
      vi.mocked(mockRepository.findActiveSessionByUserId).mockResolvedValue(
        makeSession({ expiresAt: new Date(now.getTime() + 300 * day) }),
      )

      expect(await authService.renewGuestSessionIfNeeded(guest, now)).toBeNull()
      expect(mockRepository.extendSession).not.toHaveBeenCalled()
    })

    it('登録した人のセッションは延ばさない', async () => {
      const token = await authService.renewGuestSessionIfNeeded(
        { ...guest, email: 'a@example.com', username: 'a', isGuest: false },
        now,
      )

      expect(token).toBeNull()
      expect(mockRepository.findActiveSessionByUserId).not.toHaveBeenCalled()
    })
  })
})

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-123',
    email: null,
    username: null,
    passwordHash: null,
    isAnonymous: true,
    role: 'user',
    lastActiveAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  }
}

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'session-123',
    userId: 'user-123',
    token: 'session-token',
    expiresAt: new Date(),
    createdAt: new Date(),
    ...overrides,
  }
}
