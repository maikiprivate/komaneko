/**
 * Floodgate の棋譜（年ごとの 7z を展開した CSA）を、参考棋譜の DB（手元だけ）にまとめて入れる
 *
 * 使い方（docs/designs/kifu-collection.md「Floodgate の取り込み」）:
 *   pnpm --filter @komaneko/api kifu:import-floodgate                       # 既定のフォルダ（~/Downloads/floodgate/2025）
 *   pnpm --filter @komaneko/api kifu:import-floodgate --dir path/to/2025
 *   pnpm --filter @komaneko/api kifu:import-floodgate --limit 1000          # 試しに 1000 ファイルだけ
 *
 * - 途中で止めても、もう一度動かせば続きから入る（入れた棋譜はファイル名で見分けて飛ばす。同じ棋譜は二度入らない）
 * - 指し手が 1 つもない棋譜（始まる前に終わったもの）と、読めない棋譜は入れない（数だけ出す）
 * - つなぐ先は KIFU_DATABASE_URL。手元（localhost）の DB でなければ動かない（本番に入れないため）
 */

import { readFileSync, readdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'

import 'dotenv/config'

import { getKifuPrisma } from '../../src/modules/admin/kifu/kifu.db.js'
import { parseFloodgateCsa } from '../../src/modules/admin/kifu/kifu.parse.js'
import {
  type CreateKifuData,
  createKifuRepository,
} from '../../src/modules/admin/kifu/kifu.repository.js'
import { toKifuData } from '../../src/modules/admin/kifu/kifu.service.js'

const DEFAULT_DIR = process.env.FLOODGATE_DIR ?? path.join(os.homedir(), 'Downloads/floodgate/2025')

/** 手元の DB か（localhost・127.0.0.1・::1） */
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
  const { values } = parseArgs({
    options: {
      dir: { type: 'string', default: DEFAULT_DIR },
      batch: { type: 'string', default: '1000' },
      limit: { type: 'string' },
    },
  })
  if (!isLocalDatabaseUrl(process.env.KIFU_DATABASE_URL)) {
    throw new Error('KIFU_DATABASE_URL が手元（localhost）の DB ではありません。本番には入れません')
  }
  const dir = values.dir ?? DEFAULT_DIR
  const batchSize = Number(values.batch)
  const limit = values.limit ? Number(values.limit) : Number.POSITIVE_INFINITY

  const started = Date.now()
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.csa'))
    .sort()
    .slice(0, limit)
  const prisma = getKifuPrisma()
  const repository = createKifuRepository(prisma)
  const existing = await repository.findSourceRefs('floodgate')
  console.log(`ファイル ${files.length} 件（${dir}）。すでに入っている棋譜 ${existing.size} 件`)

  const counts = { skippedExisting: 0, noMoves: 0, unreadable: 0, inserted: 0 }
  const unreadableSamples: string[] = []
  let batch: CreateKifuData[] = []
  const flush = async () => {
    counts.inserted += await repository.createMany(batch)
    batch = []
  }

  for (const [i, file] of files.entries()) {
    const sourceRef = file.replace(/\.csa$/, '')
    if (existing.has(sourceRef)) {
      counts.skippedExisting++
    } else {
      const parsed = parseFloodgateCsa(readFileSync(path.join(dir, file), 'utf8'))
      if (parsed instanceof Error) {
        counts.unreadable++
        if (unreadableSamples.length < 10) unreadableSamples.push(`${file}: ${parsed.message}`)
      } else if (parsed.moves.length === 0) {
        counts.noMoves++
      } else {
        batch.push(toKifuData(parsed, { source: 'floodgate', sourceRef }))
        if (batch.length >= batchSize) await flush()
      }
    }
    if ((i + 1) % 10000 === 0) {
      const sec = ((Date.now() - started) / 1000).toFixed(0)
      console.log(
        `  ${i + 1} / ${files.length} 件を見た（入れた ${counts.inserted} 件、${sec} 秒）`,
      )
    }
  }
  await flush()

  const total = (await repository.counts()).bySource.floodgate ?? 0
  const sec = ((Date.now() - started) / 1000).toFixed(1)
  console.log('おわり')
  console.log(`  入れた: ${counts.inserted} 件`)
  console.log(`  すでに入っていたので飛ばした: ${counts.skippedExisting} 件`)
  console.log(`  指し手がないので入れなかった: ${counts.noMoves} 件`)
  console.log(`  読めなかった: ${counts.unreadable} 件`)
  for (const s of unreadableSamples) console.log(`    ${s}`)
  console.log(`  DB の Floodgate の棋譜: ${total} 件`)
  console.log(`  かかった時間: ${sec} 秒`)
  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
