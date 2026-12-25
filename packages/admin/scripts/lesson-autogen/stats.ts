/**
 * 多数のシードで生成し、型ごとの試行回数と不採用理由を集計する（レポート用）
 *
 *   pnpm exec tsx scripts/lesson-autogen/stats.ts --from 1 --to 1000
 */

import { parseArgs } from 'node:util'
import { generateLesson } from './generator'
import { kinLesson } from './patterns/kin'
import { createRng } from './rng'
import { validateExport } from './validate'

const { values } = parseArgs({
  // `pnpm generate:lesson -- --seed 1` の `--` を読み飛ばす
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: { from: { type: 'string', default: '1' }, to: { type: 'string', default: '1000' } },
})
const from = Number(values.from)
const to = Number(values.to)

const stats = kinLesson.patterns.map((p) => ({
  id: p.id,
  attempts: 0,
  maxAttempts: 0,
  rejections: {} as Record<string, number>,
  solutions: new Set<string>(),
}))
let invalid = 0

for (let seed = from; seed <= to; seed++) {
  const { data, problems } = generateLesson(kinLesson, createRng(seed), '2026-01-01T00:00:00.000Z')
  if (validateExport(data).length > 0) invalid++
  problems.forEach((p, i) => {
    const s = stats[i]
    s.attempts += p.attempts
    s.maxAttempts = Math.max(s.maxAttempts, p.attempts)
    s.solutions.add(p.sfen)
    for (const [r, n] of Object.entries(p.rejections)) s.rejections[r] = (s.rejections[r] ?? 0) + n
  })
}

const runs = to - from + 1
console.log(`seed ${from}〜${to}（${runs}回）、検証エラー: ${invalid}件`)
console.log('| 型 | 平均試行回数 | 最大試行回数 | 異なる局面の数 | 不採用の理由（合計回数） |')
console.log('|---|---|---|---|---|')
for (const s of stats) {
  const rej = Object.entries(s.rejections)
    .map(([r, n]) => `${r}: ${n}`)
    .join('<br>')
  console.log(
    `| ${s.id} | ${(s.attempts / runs).toFixed(2)} | ${s.maxAttempts} | ${s.solutions.size} | ${rej || '-'} |`,
  )
}
