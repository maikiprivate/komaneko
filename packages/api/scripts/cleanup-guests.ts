/**
 * 使われなくなったゲストを掃除する
 *
 *   pnpm --filter @komaneko/api guests:cleanup           # 数えるだけ
 *   pnpm --filter @komaneko/api guests:cleanup --apply   # 消す
 *
 * 条件は src/modules/auth/guestCleanup.ts（最後に使ってから180日）。docs/designs/guest-account.md
 */

import 'dotenv/config'

import { prisma } from '../src/db/client.js'
import { GUEST_RETENTION_DAYS, cleanupStaleGuests } from '../src/modules/auth/guestCleanup.js'

const apply = process.argv.includes('--apply')

try {
  const count = await cleanupStaleGuests(prisma, { apply })
  if (apply) {
    console.log(`使われていないゲスト（${GUEST_RETENTION_DAYS}日）を ${count} 人消しました`)
  } else {
    console.log(
      `使われていないゲスト（${GUEST_RETENTION_DAYS}日）: ${count} 人（消すときは --apply）`,
    )
  }
} finally {
  await prisma.$disconnect()
}
