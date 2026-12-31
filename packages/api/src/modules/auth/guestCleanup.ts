/**
 * 使われなくなったゲストの掃除
 *
 * アプリを消したゲストは、だれもたどれない行として残る。
 * 最後に使ってから（使ったことがなければ作ってから）GUEST_RETENTION_DAYS 日たったゲストを消す。
 * 記録・ハート・ご意見は onDelete: Cascade でいっしょに消える。
 * 動かし方: scripts/cleanup-guests.ts（docs/designs/guest-account.md）
 */

import type { Prisma, PrismaClient } from '@prisma/client'

/** 使われないゲストを残す日数（プライバシーポリシーにも書いている） */
export const GUEST_RETENTION_DAYS = 180

const DAY_MS = 24 * 60 * 60 * 1000

/** 消してよいゲストの条件 */
export function staleGuestWhere(now: Date, days = GUEST_RETENTION_DAYS): Prisma.UserWhereInput {
  const cutoff = new Date(now.getTime() - days * DAY_MS)
  return {
    isAnonymous: true,
    // 念のため: メールアドレスのある人は消さない
    email: null,
    OR: [{ lastActiveAt: { lt: cutoff } }, { lastActiveAt: null, createdAt: { lt: cutoff } }],
  }
}

/**
 * 使われないゲストを数える（apply のときは消す）
 * @returns 当てはまったゲストの数
 */
export async function cleanupStaleGuests(
  prisma: PrismaClient,
  options: { now?: Date; days?: number; apply?: boolean } = {},
): Promise<number> {
  const where = staleGuestWhere(options.now ?? new Date(), options.days)
  if (!options.apply) {
    return prisma.user.count({ where })
  }
  const { count } = await prisma.user.deleteMany({ where })
  return count
}
