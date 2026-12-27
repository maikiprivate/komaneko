/**
 * 多数のシードで生成し、型ごとの試行回数と不採用理由を集計する（レポート用）
 *
 *   pnpm exec tsx scripts/lesson-autogen/stats.ts --from 1 --to 1000                    # 金の動き
 *   pnpm exec tsx scripts/lesson-autogen/stats.ts --from 1 --to 1000 --course advanced  # 手筋と囲い
 *   pnpm exec tsx scripts/lesson-autogen/stats.ts --from 1 --to 1000 --course minimum   # 最小コース
 */

import { parseArgs } from 'node:util'
import { type GeneratedProblem, generateCourse, generateLesson } from './generator'
import { advancedCourse } from './patterns/advanced'
import { kinLesson } from './patterns/kin'
import { minimumCourse } from './patterns/minimum'
import { createRng } from './rng'
import { validateExport } from './validate'

const { values } = parseArgs({
  // `pnpm generate:lesson -- --seed 1` の `--` を読み飛ばす
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    from: { type: 'string', default: '1' },
    to: { type: 'string', default: '1000' },
    course: { type: 'string', default: 'kin' },
  },
})
const from = Number(values.from)
const to = Number(values.to)
const EXPORTED_AT = '2026-01-01T00:00:00.000Z'

/** 1シード分を生成し、[問題の見出し, 問題] の並びと検証エラーを返す */
function run(seed: number): { rows: [string, GeneratedProblem][]; errors: string[] } {
  if (values.course === 'advanced' || values.course === 'minimum') {
    const course = values.course === 'advanced' ? advancedCourse : minimumCourse
    const { data, lessons } = generateCourse(course, createRng(seed), EXPORTED_AT)
    return {
      rows: lessons.flatMap((l) =>
        l.problems.map((p, i) => [`${l.lessonTitle} 問${i + 1}`, p] as [string, GeneratedProblem]),
      ),
      errors: validateExport(data, course),
    }
  }
  const { data, problems } = generateLesson(kinLesson, createRng(seed), EXPORTED_AT)
  return {
    rows: problems.map((p, i) => [`問${i + 1}`, p] as [string, GeneratedProblem]),
    errors: validateExport(data),
  }
}

interface Stat {
  id: string
  attempts: number
  maxAttempts: number
  rejections: Record<string, number>
  solutions: Set<string>
}
const stats = new Map<string, Stat>()
let invalid = 0
const started = Date.now()

for (let seed = from; seed <= to; seed++) {
  const { rows, errors } = run(seed)
  if (errors.length > 0) {
    invalid++
    console.error(`seed=${seed}: ${errors.join(' / ')}`)
  }
  for (const [key, p] of rows) {
    const s = stats.get(key) ?? {
      id: p.patternId,
      attempts: 0,
      maxAttempts: 0,
      rejections: {},
      solutions: new Set<string>(),
    }
    s.attempts += p.attempts
    s.maxAttempts = Math.max(s.maxAttempts, p.attempts)
    s.solutions.add(p.sfen)
    for (const [r, n] of Object.entries(p.rejections)) {
      // 「ほかの手（S*5d）でも…」の手の部分は集計では区別しない
      const reason = r.replace(/（[A-Za-z0-9*+]+）/, '')
      s.rejections[reason] = (s.rejections[reason] ?? 0) + n
    }
    stats.set(key, s)
  }
}

const runs = to - from + 1
console.log(
  `seed ${from}〜${to}（${runs}回）、検証エラー: ${invalid}件、${((Date.now() - started) / runs).toFixed(0)}ms/シード`,
)
console.log(
  '| 問題 | 型 | 平均試行回数 | 最大試行回数 | 異なる局面の数 | 不採用の理由（合計回数） |',
)
console.log('|---|---|---|---|---|---|')
for (const [key, s] of stats) {
  const rej = Object.entries(s.rejections)
    .sort((a, b) => b[1] - a[1])
    .map(([r, n]) => `${r}: ${n}`)
    .join('<br>')
  console.log(
    `| ${key} | ${s.id} | ${(s.attempts / runs).toFixed(2)} | ${s.maxAttempts} | ${s.solutions.size} | ${rej || '-'} |`,
  )
}
