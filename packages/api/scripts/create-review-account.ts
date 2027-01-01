/**
 * 確認用の管理者アカウントを、手元の DB に作る（なければ作り、あればパスワードと管理者の権限をそろえる）
 *
 *   cd packages/api
 *   DATABASE_URL=postgresql://<user>@localhost:5432/<手元の DB> npx tsx scripts/create-review-account.ts
 *
 * アカウントは決まったもの（オーナーがブラウザにパスワードを保存できるように、毎回同じ）:
 *   メール review@komaneko.local / パスワード KomanekoReview2026
 *
 * 手元の DB だけの試験用。DATABASE_URL の接続先が localhost / 127.0.0.1 でなければ何もせずに止まる。
 * 確認用の管理画面の決まり（http://localhost:5200）は docs/designs/review-admin.md。
 */
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/shared/utils/password.js'

export const REVIEW_EMAIL = 'review@komaneko.local'
export const REVIEW_PASSWORD = 'KomanekoReview2026'
const REVIEW_USERNAME = 'review'

/** 接続先が手元（localhost / 127.0.0.1 / ::1）か */
export function isLocalDatabaseUrl(url: string | undefined): boolean {
  if (!url) return false
  try {
    const host = new URL(url).hostname
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1'
  } catch {
    return false
  }
}

async function main() {
  const url = process.env.DATABASE_URL
  if (!isLocalDatabaseUrl(url)) {
    console.error('DATABASE_URL が手元の DB（localhost）ではないので、何もしません')
    process.exit(1)
  }
  const prisma = new PrismaClient()
  try {
    const passwordHash = await hashPassword(REVIEW_PASSWORD)
    const existing = await prisma.user.findUnique({ where: { email: REVIEW_EMAIL } })
    if (existing) {
      await prisma.user.update({
        where: { email: REVIEW_EMAIL },
        data: { passwordHash, role: 'admin', isAnonymous: false },
      })
      console.log(`確認用アカウントをそろえました: ${REVIEW_EMAIL}`)
    } else {
      const taken = await prisma.user.findUnique({ where: { username: REVIEW_USERNAME } })
      await prisma.user.create({
        data: {
          email: REVIEW_EMAIL,
          // ユーザー名がほかの人に使われていたら付けない（ユーザー名は空でもよい）
          username: taken ? null : REVIEW_USERNAME,
          passwordHash,
          isAnonymous: false,
          role: 'admin',
        },
      })
      console.log(`確認用アカウントを作りました: ${REVIEW_EMAIL}`)
    }
  } finally {
    await prisma.$disconnect()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
