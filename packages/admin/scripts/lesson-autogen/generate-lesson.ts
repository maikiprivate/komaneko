/**
 * 駒塾レッスン自動生成スクリプト（試作）
 *
 * 使い方（packages/admin で実行）:
 *   pnpm generate:lesson -- --seed 42
 *   pnpm generate:lesson -- --seed 42 --out scripts/lesson-autogen/output
 *
 * 出力:
 *   <out>/kin-lesson.json  … 管理画面のバックアップのアップロードで取り込める lessonFullExport
 *   <out>/kin-lesson.md    … 盤面図・指示文・正解手のレポート
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { generateLesson } from './generator'
import { kinLesson } from './patterns/kin'
import { renderReport } from './report'
import { createRng } from './rng'
import { validateExport } from './validate'

const { values } = parseArgs({
  // `pnpm generate:lesson -- --seed 1` の `--` を読み飛ばす
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    seed: { type: 'string', default: '42' },
    out: { type: 'string', default: 'scripts/lesson-autogen/output' },
  },
})

const seed = Number(values.seed)
if (!Number.isInteger(seed)) {
  console.error(`--seed は整数で指定してください: ${values.seed}`)
  process.exit(1)
}

// exportedAt も固定し、同じシードなら出力ファイルが完全に一致するようにする
const { data, problems } = generateLesson(kinLesson, createRng(seed), '2026-01-01T00:00:00.000Z')

const errors = validateExport(data)
if (errors.length > 0) {
  console.error('検証エラー:')
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}

const outDir = values.out as string
mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'kin-lesson.json'), `${JSON.stringify(data, null, 2)}\n`)
writeFileSync(join(outDir, 'kin-lesson.md'), renderReport(kinLesson, problems, seed))

console.log(`seed=${seed}: ${problems.length}問を生成し、検証に通りました → ${outDir}`)
for (const [i, p] of problems.entries()) {
  console.log(
    `  問${i + 1} [${p.patternId}] 試行${p.attempts}回 / 正解${p.moveTree.length}手 / ${p.sfen}`,
  )
}
