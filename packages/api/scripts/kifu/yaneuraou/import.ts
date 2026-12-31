/**
 * やねうら王で作った棋譜（generate.ts の output/<戦法>/*.kif と *.json）を、参考棋譜の DB（手元だけ）に入れる
 *
 *   pnpm --filter @komaneko/api kifu:import-yaneuraou                      # output のすべての戦法
 *   pnpm --filter @komaneko/api kifu:import-yaneuraou --strategy yagura    # 1つの戦法だけ
 *   pnpm --filter @komaneko/api kifu:import-yaneuraou --dir path/to/output
 *
 * - 出典は yaneuraou（画面では「やねうら王（自作）」）。Floodgate とは分けて絞れる
 * - 戦法の名前・作り方・1手の局面数・エンジンと評価ファイル・種を一緒に入れる（参考棋譜の画面に出る）
 * - 同じ棋譜（戦法と種が同じ）は二度入れない。もう一度動かしても、新しく作った棋譜だけ入る
 * - つなぐ先は KIFU_DATABASE_URL。手元（localhost）の DB でなければ動かない（本番に入れないため）
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import 'dotenv/config'

import { getKifuPrisma } from '../../../src/modules/admin/kifu/kifu.db.js'
import { parseKifuText } from '../../../src/modules/admin/kifu/kifu.parse.js'
import {
  type CreateKifuData,
  createKifuRepository,
} from '../../../src/modules/admin/kifu/kifu.repository.js'
import { toKifuData } from '../../../src/modules/admin/kifu/kifu.service.js'
import { isLocalDatabaseUrl } from '../local-db.js'
import { DEFAULT_OUT, type GameSummary, gameFileName } from './generate.js'
import { STRATEGIES } from './strategies/index.js'

export const YANEURAOU_SOURCE = 'yaneuraou'
export const YANEURAOU_SOURCE_NOTE = 'やねうら王（自作）'

export const yaneuraouSourceRef = (strategy: string, seed: number) =>
  `${YANEURAOU_SOURCE}:${strategy}:${seed}`

/** 1局（KIF と、generate.ts が書いたまとめ）を DB の形にする */
export function toYaneuraouKifuData(summary: GameSummary, kifText: string): CreateKifuData | Error {
  const parsed = parseKifuText(kifText)
  if (parsed instanceof Error) return parsed
  if (parsed.moves.join(' ') !== summary.usi) return new Error('KIF とまとめの指し手が違います')
  const def = STRATEGIES.find((s) => s.key === summary.strategy)
  return toKifuData(parsed, {
    source: YANEURAOU_SOURCE,
    sourceRef: yaneuraouSourceRef(summary.strategy, summary.seed),
    sourceNote: YANEURAOU_SOURCE_NOTE,
    tags: def?.tags ?? [],
    generation: {
      strategy: summary.strategy,
      strategyLabel: summary.strategyLabel,
      genMethod: summary.genMethod,
      genNodes: summary.settings.nodes,
      genEval: summary.genEval,
      genSeed: summary.seed,
    },
  })
}

async function main() {
  const { values } = parseArgs({
    options: {
      dir: { type: 'string', default: DEFAULT_OUT },
      strategy: { type: 'string' },
    },
  })
  if (!isLocalDatabaseUrl(process.env.KIFU_DATABASE_URL)) {
    throw new Error('KIFU_DATABASE_URL が手元（localhost）の DB ではありません。本番には入れません')
  }
  const dir = path.resolve(values.dir ?? DEFAULT_OUT)
  const keys = (values.strategy ? values.strategy.split(',') : readdirSync(dir)).filter((k) =>
    existsSync(path.join(dir, k, 'state.json')),
  )
  const prisma = getKifuPrisma()
  const repository = createKifuRepository(prisma)
  const existing = await repository.findSourceRefs(YANEURAOU_SOURCE)
  let inserted = 0
  let skipped = 0
  const unreadable: string[] = []
  for (const key of keys) {
    const batch: CreateKifuData[] = []
    for (const file of readdirSync(path.join(dir, key)).filter((f) => /-\d{4}\.json$/.test(f))) {
      const summary = JSON.parse(readFileSync(path.join(dir, key, file), 'utf8')) as GameSummary
      if (existing.has(yaneuraouSourceRef(summary.strategy, summary.seed))) {
        skipped++
        continue
      }
      const kif = readFileSync(
        path.join(dir, key, `${gameFileName(summary.strategy, summary.seed)}.kif`),
        'utf8',
      )
      const data = toYaneuraouKifuData(summary, kif)
      if (data instanceof Error) unreadable.push(`${file}: ${data.message}`)
      else batch.push(data)
    }
    const n = await repository.createMany(batch)
    inserted += n
    console.log(`  ${key}: ${n} 局入れた`)
  }
  const counts = await repository.counts()
  console.log(
    `入れた ${inserted} 局・すでに入っていた ${skipped} 局・読めなかった ${unreadable.length} 局`,
  )
  for (const u of unreadable) console.log(`  ${u}`)
  console.log(`DB のやねうら王の棋譜: ${counts.bySource[YANEURAOU_SOURCE] ?? 0} 局`)
  await prisma.$disconnect()
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
