/**
 * 参考棋譜の DB（手元だけ。KIFU_DATABASE_URL）につなぐ Prisma クライアント
 *
 * クライアントは prisma/kifu/schema.prisma から generated/kifu-client に作る（pnpm kifu:generate）。
 * 本番のビルドには入れない（tsconfig.json の exclude）。
 */

import { PrismaClient } from '../../../../generated/kifu-client/index.js'

export type { Kifu, Prisma } from '../../../../generated/kifu-client/index.js'
export { PrismaClient as KifuPrismaClient }

let client: PrismaClient | null = null

/** 参考棋譜の DB のクライアント（はじめて使うときに作る） */
export function getKifuPrisma(): PrismaClient {
  client ??= new PrismaClient()
  return client
}
