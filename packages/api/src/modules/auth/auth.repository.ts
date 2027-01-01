/**
 * 認証リポジトリ（DB操作）
 */

import { JST_OFFSET_HOURS, getDateString } from '@komaneko/shared/utils/date'
import type { PrismaClient, Session, User } from '@prisma/client'

export interface AuthRepository {
  findUserByEmail(email: string): Promise<User | null>
  findUserByUsername(username: string): Promise<User | null>
  findUserById(userId: string): Promise<User | null>
  createUser(data: {
    email: string
    username: string
    passwordHash: string
  }): Promise<User>
  /** ゲスト（メール・ユーザー名・パスワードなし）を作る */
  createGuestUser(): Promise<User>
  /**
   * ゲストにメール・ユーザー名・パスワードを付けて、本物のアカウントにする。
   * ゲストでなかった（または、いなかった）ときは null
   */
  upgradeGuestUser(
    userId: string,
    data: { email: string; username: string; passwordHash: string },
  ): Promise<User | null>
  deleteUser(userId: string): Promise<void>
  findActiveSessionByUserId(userId: string): Promise<Session | null>
  /** 最後に使った時刻を now にし（staleBefore より古いか、まだないときだけ）、使った日を足す */
  touchLastActive(userId: string, now: Date, staleBefore: Date): Promise<void>
  createSession(data: {
    userId: string
    token: string
    expiresAt: Date
  }): Promise<Session>
  deleteSessionsByUserId(userId: string): Promise<void>
  /** セッションの期限を延ばす */
  extendSession(sessionId: string, expiresAt: Date): Promise<void>
}

export function createAuthRepository(prisma: PrismaClient): AuthRepository {
  return {
    async findUserByEmail(email: string): Promise<User | null> {
      return prisma.user.findUnique({ where: { email } })
    },

    async findUserByUsername(username: string): Promise<User | null> {
      return prisma.user.findUnique({ where: { username } })
    },

    async findUserById(userId: string): Promise<User | null> {
      return prisma.user.findUnique({ where: { id: userId } })
    },

    async createUser(data: {
      email: string
      username: string
      passwordHash: string
    }): Promise<User> {
      return prisma.user.create({
        data: {
          email: data.email,
          username: data.username,
          passwordHash: data.passwordHash,
          isAnonymous: false,
        },
      })
    },

    async createGuestUser(): Promise<User> {
      return prisma.user.create({ data: { isAnonymous: true } })
    },

    async upgradeGuestUser(userId, data): Promise<User | null> {
      // ゲストのときだけ書く（同時に2回来ても、1回だけ通る）
      const { count } = await prisma.user.updateMany({
        where: { id: userId, isAnonymous: true },
        data: {
          email: data.email,
          username: data.username,
          passwordHash: data.passwordHash,
          isAnonymous: false,
        },
      })
      if (count === 0) return null
      return prisma.user.findUnique({ where: { id: userId } })
    },

    async deleteUser(userId: string): Promise<void> {
      await prisma.user.delete({ where: { id: userId } })
    },

    async findActiveSessionByUserId(userId: string): Promise<Session | null> {
      return prisma.session.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      })
    },

    async touchLastActive(userId: string, now: Date, staleBefore: Date): Promise<void> {
      await prisma.user.updateMany({
        where: {
          id: userId,
          OR: [{ lastActiveAt: null }, { lastActiveAt: { lt: staleBefore } }],
        },
        data: { lastActiveAt: now },
      })
      // 使った日（JST）。同じ日は1行だけ
      await prisma.userActiveDay.createMany({
        data: [{ userId, date: getDateString(now, JST_OFFSET_HOURS) }],
        skipDuplicates: true,
      })
    },

    async createSession(data: {
      userId: string
      token: string
      expiresAt: Date
    }): Promise<Session> {
      return prisma.session.create({
        data: {
          userId: data.userId,
          token: data.token,
          expiresAt: data.expiresAt,
        },
      })
    },

    async deleteSessionsByUserId(userId: string): Promise<void> {
      await prisma.session.deleteMany({ where: { userId } })
    },

    async extendSession(sessionId: string, expiresAt: Date): Promise<void> {
      await prisma.session.update({ where: { id: sessionId }, data: { expiresAt } })
    },
  }
}
