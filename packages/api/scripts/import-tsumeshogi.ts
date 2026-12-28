/**
 * 詰将棋データインポートスクリプト
 *
 * scripts/tsumeshogi/select.ts で選んだ問題（output/selected/mate{N}.json）を DB に足す。
 * 元データ（mate3.sfen など）の先頭から取るのではなく、ソルバーで確かめて簡単な順に並べたものを入れる。
 *
 * 使用方法:
 *   pnpm import:tsumeshogi                          # 3・5・7手を足す（既定のフォルダから）
 *   pnpm import:tsumeshogi --moves 3,5 --dry-run    # 足す内容だけ表示する
 *   pnpm import:tsumeshogi --dir path/to/selected   # 別のフォルダから
 *
 * - 置き換えではなく追加。すでに DB にある SFEN は足さない
 * - 問題番号は、手数ごとにいまの最大の番号の次から、選んだ順（簡単な順）に付ける
 * - 状態は published（すぐアプリに出る）
 */

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { PrismaClient } from '@prisma/client'

import { planImport } from './tsumeshogi/importPlan'

const prisma = new PrismaClient()

const DEFAULT_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'tsumeshogi/output/selected',
)

interface SelectionFile {
  meta: { moveCount: number }
  items: { sfen: string; moveCount: number; rank: number }[]
}

async function main() {
  const { values } = parseArgs({
    options: {
      dir: { type: 'string', default: DEFAULT_DIR },
      moves: { type: 'string', default: '3,5,7' },
      'dry-run': { type: 'boolean', default: false },
    },
  })
  const moves = values.moves!.split(',').map(Number)
  const dryRun = values['dry-run']!

  const items: { sfen: string; moveCount: number }[] = []
  for (const moveCount of moves) {
    const file = path.join(values.dir!, `mate${moveCount}.json`)
    if (!existsSync(file)) {
      console.error(`Error: ファイルが見つかりません: ${file}`)
      process.exit(1)
    }
    const data = JSON.parse(readFileSync(file, 'utf8')) as SelectionFile
    const sorted = [...data.items].sort((a, b) => a.rank - b.rank)
    for (const item of sorted) {
      if (item.moveCount !== moveCount) throw new Error(`手数が合いません: ${file}`)
      items.push({ sfen: item.sfen, moveCount })
    }
  }

  console.log('=== 詰将棋インポート（追加） ===')
  console.log(`フォルダ: ${values.dir}`)
  console.log(`手数: ${moves.join(', ')}（${items.length} 問）`)

  const existing = await prisma.tsumeshogi.findMany({
    select: { sfen: true, moveCount: true, problemNumber: true },
  })
  const maxNumbers = new Map<number, number>()
  for (const e of existing) {
    maxNumbers.set(e.moveCount, Math.max(maxNumbers.get(e.moveCount) ?? 0, e.problemNumber))
  }
  const plan = planImport(items, new Set(existing.map((e) => e.sfen)), maxNumbers)

  for (const moveCount of moves) {
    const created = plan.create.filter((p) => p.moveCount === moveCount)
    const range = created.length
      ? `問題番号 ${created[0]!.problemNumber}〜${created[created.length - 1]!.problemNumber}`
      : '-'
    console.log(
      `${moveCount}手詰め: いま ${existing.filter((e) => e.moveCount === moveCount).length} 問 → 足す ${created.length} 問（${range}）`,
    )
  }
  if (plan.skipped.length) console.log(`すでにあるので足さない: ${plan.skipped.length} 問`)

  if (dryRun) {
    console.log('（--dry-run なので DB は変えていません）')
    return
  }
  const result = await prisma.tsumeshogi.createMany({
    data: plan.create.map((p) => ({ ...p, status: 'published' })),
  })
  console.log(`インポート: ${result.count} 件`)
}

main()
  .catch((e) => {
    console.error('Error:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
