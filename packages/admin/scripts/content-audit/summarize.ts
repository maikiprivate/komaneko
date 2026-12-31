/**
 * audit-board.ts の結果（board-results.json）から、フラグのついた問題の一覧を Markdown にする
 *
 * 使い方（packages/admin で）:
 *   npx tsx scripts/content-audit/summarize.ts [--in scripts/content-audit/output/board-results.json] [--out scripts/content-audit/output/flagged.md]
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    in: { type: 'string', default: 'scripts/content-audit/output/board-results.json' },
    out: { type: 'string', default: 'scripts/content-audit/output/flagged.md' },
  },
})

type Move = { usi: string; ja: string; gain: number }
type Result = {
  where: string
  chapter: string
  sfen: string
  instruction: string
  goal: string
  correct: Move[]
  lines: { path: string; gain: number; pv: string }[]
  wrongBetter: Move[]
  wrongEqual: Move[]
  wrongBetterPromo: Move[]
  engine: { correct: number; bestWrong: Move | null } | null
  flags: string[]
}

const results: Result[] = JSON.parse(readFileSync(values.in, 'utf8'))
const flagged = results.filter((r) => r.flags.length > 0)

const count = new Map<string, number>()
for (const r of flagged) for (const f of r.flags) count.set(f, (count.get(f) ?? 0) + 1)

const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
const moves = (ms: Move[], n = 4) =>
  ms
    .slice(0, n)
    .map((m) => `${m.ja}(${m.gain})`)
    .join('、') + (ms.length > n ? ` ほか${ms.length - n}` : '')

const out: string[] = []
out.push('# フラグのついた盤の問題（機械の一覧）', '')
out.push(
  `全 ${results.length} 問のうち ${flagged.length} 問。人が見て仕分けた結果は REPORT.md。`,
  '',
)
out.push('| フラグ | 件数 |', '|---|---|')
for (const [f, n] of [...count].sort((a, b) => b[1] - a[1])) out.push(`| ${f} | ${n} |`)
out.push('')
out.push('| 場所 | フラグ | SFEN | 正解(得) | 手順のあと | 正解より良い手 | 同じ得の手 | CPU |')
out.push('|---|---|---|---|---|---|---|---|')
for (const r of flagged) {
  const line = r.lines.map((l) => `${l.gain}: ${l.pv}`).join(' / ')
  const eng = r.engine?.bestWrong
    ? `${r.engine.bestWrong.ja} ${r.engine.bestWrong.gain} 対 正解 ${r.engine.correct}`
    : ''
  out.push(
    `| ${esc(r.where)} | ${r.flags.join(' ')} | \`${r.sfen}\` | ${moves(r.correct)} | ${esc(line)} | ${moves(r.wrongBetter)} | ${r.goal === 'other' ? '' : moves(r.wrongEqual, 3)} | ${eng} |`,
  )
}
writeFileSync(values.out, `${out.join('\n')}\n`)
console.log(`${flagged.length} 問を ${values.out} に書いた`)
