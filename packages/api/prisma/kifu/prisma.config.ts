// 参考棋譜の DB（手元だけ）用の Prisma 設定。本番の prisma.config.ts とは別
import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'schema.prisma',
  migrations: {
    path: 'migrations',
  },
  engine: 'classic',
  datasource: {
    // クライアントを作る（generate）だけなら DB はいらないので、書いていなければ手元の既定の名前にする
    url: process.env.KIFU_DATABASE_URL ?? 'postgresql://localhost:5432/komaneko_kifu?schema=public',
  },
})
