/**
 * 認証サービス（ビジネスロジック）
 */

import { randomUUID } from 'crypto'

import { Prisma, type User } from '@prisma/client'

import { AppError } from '../../shared/errors/AppError.js'
import { generateAccessToken } from '../../shared/utils/jwt.js'
import { hashPassword, verifyPassword } from '../../shared/utils/password.js'
import type { AuthRepository } from './auth.repository.js'
import type { LoginInput, RegisterInput } from './auth.schema.js'

/** セッション有効期限（日数） */
const SESSION_EXPIRES_DAYS = 30

/**
 * ゲストのセッション・トークンの期限（日数）。
 * ゲストは切れるとログインしなおせない（記録がたどれなくなる）ので長くする
 */
export const GUEST_SESSION_EXPIRES_DAYS = 365

/** ゲストのセッションの残りがこれより短くなったら、/me で延ばす（日数） */
export const GUEST_SESSION_RENEW_WITHIN_DAYS = 180

const DAY_MS = 24 * 60 * 60 * 1000

/** API が返すユーザー（ゲストは email・username が null） */
export interface AuthUser {
  id: string
  email: string | null
  username: string | null
  role: string
  isGuest: boolean
}

interface AuthResult {
  user: AuthUser
  accessToken: string
}

function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    isGuest: user.isAnonymous,
  }
}

/** Prisma の一意制約違反（P2002）を、メール・ユーザー名の重複のエラーにする */
function toDuplicateError(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    const target = error.meta?.target as string[] | undefined
    if (target?.includes('username')) {
      return new AppError('USERNAME_ALREADY_EXISTS')
    }
    // email か、どちらか特定できない場合はメールアドレス重複としてエラー
    return new AppError('EMAIL_ALREADY_EXISTS')
  }
  return error
}

export class AuthService {
  constructor(private repository: AuthRepository) {}

  /**
   * ユーザーのセッションを作成する（内部メソッド）
   */
  private async createSessionForUser(
    userId: string,
    days: number = SESSION_EXPIRES_DAYS,
  ): Promise<void> {
    const sessionToken = randomUUID()
    const expiresAt = new Date()
    expiresAt.setDate(expiresAt.getDate() + days)

    await this.repository.createSession({
      userId,
      token: sessionToken,
      expiresAt,
    })
  }

  /**
   * 新規ユーザー登録
   */
  /** メールアドレスとユーザー名がまだ使われていないか（並列実行） */
  private async assertEmailAndUsernameAvailable(email: string, username: string): Promise<void> {
    const [existingEmail, existingUsername] = await Promise.all([
      this.repository.findUserByEmail(email),
      this.repository.findUserByUsername(username),
    ])

    if (existingEmail) {
      throw new AppError('EMAIL_ALREADY_EXISTS')
    }
    if (existingUsername) {
      throw new AppError('USERNAME_ALREADY_EXISTS')
    }
  }

  async register(input: RegisterInput): Promise<AuthResult> {
    await this.assertEmailAndUsernameAvailable(input.email, input.username)

    // パスワードをハッシュ化
    const passwordHash = await hashPassword(input.password)

    // ユーザー作成（レースコンディション対策: DB一意制約違反をキャッチ）
    let user
    try {
      user = await this.repository.createUser({
        email: input.email,
        username: input.username,
        passwordHash,
      })
    } catch (error) {
      // Prismaの一意制約違反エラー（P2002）をAppErrorに変換
      throw toDuplicateError(error)
    }

    // 登録時はemail/usernameは必ず設定されている
    if (!user.email || !user.username) {
      throw new AppError('INTERNAL_ERROR')
    }

    // セッション作成
    await this.createSessionForUser(user.id)

    // JWTトークン生成
    const accessToken = generateAccessToken(user.id)

    return { user: toAuthUser(user), accessToken }
  }

  /**
   * ログイン
   */
  async login(input: LoginInput): Promise<AuthResult> {
    // ユーザー検索
    const user = await this.repository.findUserByEmail(input.email)
    if (!user || !user.passwordHash) {
      throw new AppError('INVALID_CREDENTIALS')
    }

    // パスワード検証
    const isValid = await verifyPassword(input.password, user.passwordHash)
    if (!isValid) {
      throw new AppError('INVALID_CREDENTIALS')
    }

    // ログイン済みユーザーはemail/usernameが必ず設定されている
    if (!user.email || !user.username) {
      throw new AppError('INVALID_CREDENTIALS')
    }

    // 既存セッション削除（シングルセッション制限）
    await this.repository.deleteSessionsByUserId(user.id)

    // 新規セッション作成
    await this.createSessionForUser(user.id)

    // JWTトークン生成
    const accessToken = generateAccessToken(user.id)

    return { user: toAuthUser(user), accessToken }
  }

  /**
   * ログアウト
   */
  async logout(userId: string): Promise<void> {
    await this.repository.deleteSessionsByUserId(userId)
  }

  /**
   * アカウント削除（退会）
   */
  async deleteAccount(userId: string): Promise<void> {
    // セッションを明示的に削除（Cascade設定があるが意図を明確化）
    await this.repository.deleteSessionsByUserId(userId)
    await this.repository.deleteUser(userId)
  }

  /**
   * ゲストを作る（ログインせずに始める）
   */
  async createGuest(): Promise<AuthResult> {
    const user = await this.repository.createGuestUser()
    await this.createSessionForUser(user.id, GUEST_SESSION_EXPIRES_DAYS)
    const accessToken = generateAccessToken(user.id, {
      expiresIn: `${GUEST_SESSION_EXPIRES_DAYS}d`,
    })
    return { user: toAuthUser(user), accessToken }
  }

  /**
   * ゲストを本物のアカウントにする（同じユーザーのまま。記録はそのまま残る）
   */
  async upgradeGuest(userId: string, input: RegisterInput): Promise<AuthResult> {
    const current = await this.repository.findUserById(userId)
    if (!current) {
      throw new AppError('USER_NOT_FOUND')
    }
    if (!current.isAnonymous) {
      throw new AppError('ALREADY_REGISTERED')
    }

    await this.assertEmailAndUsernameAvailable(input.email, input.username)
    const passwordHash = await hashPassword(input.password)

    let user: User | null
    try {
      user = await this.repository.upgradeGuestUser(userId, {
        email: input.email,
        username: input.username,
        passwordHash,
      })
    } catch (error) {
      throw toDuplicateError(error)
    }
    if (!user) {
      // 同時に別のリクエストで登録された
      throw new AppError('ALREADY_REGISTERED')
    }

    // ゲストの長いセッションを、ふつうのアカウントのセッションに作りなおす
    await this.repository.deleteSessionsByUserId(user.id)
    await this.createSessionForUser(user.id)
    const accessToken = generateAccessToken(user.id)

    return { user: toAuthUser(user), accessToken }
  }

  /**
   * 現在のユーザー情報を取得
   */
  async getCurrentUser(userId: string): Promise<AuthUser> {
    const user = await this.repository.findUserById(userId)
    if (!user) {
      throw new AppError('USER_NOT_FOUND')
    }
    // 登録した人は email・username が必ずある
    if (!user.isAnonymous && (!user.email || !user.username)) {
      throw new AppError('USER_NOT_FOUND')
    }
    return toAuthUser(user)
  }

  /**
   * ゲストのセッションの残りが短ければ延ばし、新しいトークンを返す（延ばさないときは null）。
   * アプリは起動のたびに /me を呼ぶので、使っている間はゲストのセッションが切れない
   */
  async renewGuestSessionIfNeeded(user: AuthUser, now: Date = new Date()): Promise<string | null> {
    if (!user.isGuest) return null
    const session = await this.repository.findActiveSessionByUserId(user.id)
    if (!session) return null
    const remainingMs = session.expiresAt.getTime() - now.getTime()
    if (remainingMs >= GUEST_SESSION_RENEW_WITHIN_DAYS * DAY_MS) return null

    const expiresAt = new Date(now.getTime() + GUEST_SESSION_EXPIRES_DAYS * DAY_MS)
    await this.repository.extendSession(session.id, expiresAt)
    return generateAccessToken(user.id, { expiresIn: `${GUEST_SESSION_EXPIRES_DAYS}d` })
  }
}
