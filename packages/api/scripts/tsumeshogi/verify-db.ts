/**
 * DB に入っている詰将棋を、アプリの判定（玉方は最長の応手・打ち歩詰めは反則）で確かめ直す
 *
 *   pnpm exec tsx scripts/tsumeshogi/verify-db.ts
 *   pnpm exec tsx scripts/tsumeshogi/verify-db.ts --out scripts/tsumeshogi/output/verify-db.md
 *
 * 1問ずつ、次を確かめて表にする。
 * - ちょうど手数どおりに詰むか（もっと短く詰む・手数以内に詰まない）
 * - アプリと同じ進め方（攻め方はいちばん早く詰む手、玉方はアプリの応手）で、ちょうど手数どおりかかるか
 * - アプリの玉方が1手で読んだ局面の数・時間の最大、上限で読み切れなかった回数
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { PrismaClient } from '@prisma/client'

import { type Analysis, analyzeLine } from './analyze'

export interface VerifyRow {
  moveCount: number
  problemNumber: number
  sfen: string
  analysis: Analysis
}

/** 手数どおりでない理由（手数どおりなら null） */
export function verifyProblem(row: { moveCount: number; analysis: Analysis }): string | null {
  const a = row.analysis
  if (a.reject === 'parse_error') return 'SFEN が読めない'
  if (a.reject === 'node_limit') return '読み切れない'
  if (a.reject === 'not_mate') return `${row.moveCount}手以内に詰まない`
  if (a.reject === 'shorter_mate') return `${a.mateLength}手で詰む（もっと短い）`
  if (!a.appLine) return 'アプリの進め方で手数以内に詰ませられない'
  if (a.appLine.length < row.moveCount) {
    return `アプリの玉方の応手だと ${a.appLine.length} 手で詰む（早く詰む）`
  }
  return null
}

async function main() {
  const { values } = parseArgs({
    options: {
      out: { type: 'string', default: 'scripts/tsumeshogi/output/verify-db.md' },
    },
  })
  const prisma = new PrismaClient()
  try {
    const problems = await prisma.tsumeshogi.findMany({
      select: { moveCount: true, problemNumber: true, sfen: true },
      orderBy: [{ moveCount: 'asc' }, { problemNumber: 'asc' }],
    })
    const rows: VerifyRow[] = problems.map((p) => ({
      ...p,
      analysis: analyzeLine(p.sfen, p.problemNumber, p.moveCount, { toSente: false }),
    }))
    const lines: string[] = [
      '# DB の詰将棋の確かめ直し（新しい判定）',
      '',
      '- 玉方: アプリの応手（lib/tsumeshogi/defense.ts。ソルバーで最長の応手、上限つき）',
      '- 攻め方: ソルバーのいちばん早く詰む手。打ち歩詰めは反則',
      '',
      '| 手数 | 問題数 | 手数どおり | 外れ | 応手の回数 | 1手の局面の数（最大） | 1手の時間（最大、Node） | 読み切れなかった応手 |',
      '|---|---:|---:|---:|---:|---:|---:|---:|',
    ]
    const counts = [...new Set(rows.map((r) => r.moveCount))]
    const bad: string[] = []
    for (const n of counts) {
      const rs = rows.filter((r) => r.moveCount === n)
      const ng = rs.filter((r) => verifyProblem(r) !== null)
      const stats = rs.map((r) => r.analysis.defenseStats).filter((s) => s !== undefined)
      lines.push(
        `| ${n} | ${rs.length} | ${rs.length - ng.length} | ${ng.length} | ${stats.reduce((a, s) => a + s.decisions, 0)} | ${Math.max(0, ...stats.map((s) => s.maxNodes))} | ${Math.max(0, ...stats.map((s) => s.maxMs)).toFixed(1)}ms | ${stats.reduce((a, s) => a + s.incomplete, 0)} |`,
      )
      for (const r of ng) {
        bad.push(`| ${n} | ${r.problemNumber} | ${verifyProblem(r)} | \`${r.sfen}\` |`)
      }
    }
    lines.push('')
    if (bad.length) {
      lines.push(
        '## 外れたもの',
        '',
        '| 手数 | 問題番号 | 理由 | SFEN |',
        '|---|---:|---|---|',
        ...bad,
      )
    } else {
      lines.push('外れたものはない。')
    }
    const text = `${lines.join('\n')}\n`
    console.log(text)
    mkdirSync(path.dirname(values.out!), { recursive: true })
    writeFileSync(values.out!, text)
    console.log(`書き出し: ${values.out}`)
  } finally {
    await prisma.$disconnect()
  }
}

const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
