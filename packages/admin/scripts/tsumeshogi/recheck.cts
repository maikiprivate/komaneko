/**
 * 詰将棋の問題をまとめて2通りのやり方で確かめ直す
 *
 *   npx tsx scripts/tsumeshogi/recheck.cts <問題のJSON> [--out 結果.md] [--jobs 8]
 *
 * 問題の JSON は、管理画面の「バックアップ → 詰将棋エクスポート」のファイル（{ meta, items }）か、
 * 管理 API（GET /api/admin/tsumeshogi）の data の配列。sfen・moveCount・problemNumber・solution（任意）を使う。
 * 本番の問題も、本番の管理画面で書き出したファイルを渡せば手元で確かめられる（本番には何も書かない）。
 *
 * 1問ごとに:
 * 1. 管理画面の確かめ（src/lib/tsumeshogi/verify.ts）。アプリの将棋エンジンで、手数・余詰・正解手順に加え、
 *    詰将棋のルール（無駄合を数えない。packages/api/scripts/tsumeshogi/ruleSolver.ts）でも確かめる
 * 2. 総当たり（src/lib/tsumeshogi/bruteForce.ts の analyzeRuleBrute）。管理画面の盤のルールで別に書いたもの
 * 3. 2つのルールどおりの読み（ruleSolver と総当たり）の結果が同じか
 *
 * 正解手順がない問題は、将棋エンジンの手順（verify.ts の bookLine）に沿って調べる。
 */

import { fork } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

import { analyzeRule } from '../../../api/scripts/tsumeshogi/ruleSolver'
import { analyzeRuleBrute } from '../../src/lib/tsumeshogi/bruteForce'
import { verifyTsumeshogi } from '../../src/lib/tsumeshogi/verify'

interface ProblemInput {
  id?: string
  sfen: string
  moveCount: number
  problemNumber: number
  solution?: string[]
}

export type Category =
  | 'ok'
  /** 手数以内に詰まない・局面がおかしいなど（管理画面の確かめでエラー） */
  | 'error'
  /** アプリの数え方で、手数より短く詰む */
  | 'shorter'
  /** 詰将棋のルール（無駄合を数えない）で、手数より短く詰む */
  | 'futile_shorter'
  /** 余詰（途中の攻め方の手で、ほかの手でも詰む） */
  | 'alternative'
  /** 正解手順の玉方の手が無駄合・ルールではもっと長く粘る手がある */
  | 'line'
  /** 2つのやり方の結果が合わない */
  | 'disagree'

export interface RecheckResult {
  moveCount: number
  problemNumber: number
  id?: string
  sfen: string
  line: string[]
  categories: Category[]
  messages: string[]
}

function normalize(r: {
  ruleLength: number | null
  issues: { kind: string; ply?: number; moves?: string[] }[]
}) {
  return JSON.stringify({
    ruleLength: r.ruleLength,
    issues: r.issues.map((i) => ({
      kind: i.kind,
      ply: i.ply,
      moves: [...new Set((i.moves ?? []).map((m) => m.replace(/\+$/, '')))].sort(),
    })),
  })
}

export function recheckOne(p: ProblemInput): RecheckResult {
  const v = verifyTsumeshogi(p.sfen, p.moveCount, p.solution ?? [], { nodeLimit: 5_000_000 })
  const line = p.solution?.length ? p.solution : v.bookLine.map((m) => m.usi)
  const categories = new Set<Category>()
  const messages = v.issues.filter((i) => i.level !== 'info').map((i) => i.message)
  if (!v.ok) {
    categories.add(v.mateLength !== null && v.mateLength < p.moveCount ? 'shorter' : 'error')
  }
  for (const i of v.issues) {
    if (i.level !== 'warning') continue
    if (i.kind === 'alternative') categories.add('alternative')
    else if (i.kind === 'futile') categories.add(i.ply ? 'line' : 'futile_shorter')
  }
  if (v.ok) {
    const engine = analyzeRule(p.sfen, p.moveCount, line)
    const brute = analyzeRuleBrute(p.sfen, p.moveCount, line)
    if (normalize(engine) !== normalize(brute)) {
      categories.add('disagree')
      messages.push(`将棋エンジン ${normalize(engine)} / 総当たり ${normalize(brute)}`)
    }
    for (const i of brute.issues) {
      if (i.kind === 'shorter') categories.add('futile_shorter')
      else if (i.kind === 'alternative') categories.add('alternative')
      else if (i.kind === 'futile_in_line' || i.kind === 'not_longest') categories.add('line')
    }
  }
  if (categories.size === 0) categories.add('ok')
  return {
    moveCount: p.moveCount,
    problemNumber: p.problemNumber,
    id: p.id,
    sfen: p.sfen,
    line,
    categories: [...categories],
    messages,
  }
}

const CATEGORY_LABELS: Record<Category, string> = {
  ok: '問題なし',
  error: '詰まない・局面がおかしい',
  shorter: '手数ちがい（短く詰む）',
  futile_shorter: '無駄合（ルールでは短く詰む）',
  alternative: '余詰',
  line: '手順の誤り（無駄合・粘る手）',
  disagree: '2つのやり方が不一致',
}

export function toMarkdown(results: RecheckResult[]): string {
  const counts = [...new Set(results.map((r) => r.moveCount))].sort((a, b) => a - b)
  const cats = Object.keys(CATEGORY_LABELS) as Category[]
  let md = `| | ${counts.map((n) => `${n}手`).join(' | ')} | 計 |\n|---|${counts.map(() => '---:').join('|')}|---:|\n`
  md += `| 問題の数 | ${counts.map((n) => results.filter((r) => r.moveCount === n).length).join(' | ')} | ${results.length} |\n`
  for (const c of cats) {
    const per = counts.map(
      (n) => results.filter((r) => r.moveCount === n && r.categories.includes(c)).length,
    )
    md += `| ${CATEGORY_LABELS[c]} | ${per.join(' | ')} | ${per.reduce((a, b) => a + b, 0)} |\n`
  }
  const bad = results.filter((r) => !r.categories.includes('ok'))
  if (bad.length > 0) {
    md += '\n## 問題があるもの\n\n'
    for (const r of bad) {
      md += `- ${r.moveCount}手 第${r.problemNumber}問（${r.categories.map((c) => CATEGORY_LABELS[c]).join('・')}）: ${r.messages.join(' / ')}\n`
    }
  }
  return md
}

function loadProblems(file: string): ProblemInput[] {
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  const items = (Array.isArray(raw) ? raw : (raw.items ?? raw.data)) as ProblemInput[]
  return items.map((p) => ({
    id: p.id,
    sfen: p.sfen,
    moveCount: p.moveCount,
    problemNumber: p.problemNumber,
    solution: p.solution ?? [],
  }))
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      jobs: { type: 'string', default: '8' },
      shard: { type: 'string' },
    },
  })
  const file = positionals[0]
  if (!file) {
    console.error(
      '使い方: npx tsx scripts/tsumeshogi/recheck.cts <問題のJSON> [--out 結果.md] [--jobs 8]',
    )
    process.exit(1)
  }
  const problems = loadProblems(file)

  // 子のプロセス: 担当の問題だけ確かめて、結果を親に送る
  if (values.shard) {
    const [k, total] = values.shard.split('/').map(Number) as [number, number]
    const out = problems.filter((_, i) => i % total === k).map(recheckOne)
    process.send?.(out)
    return
  }

  const jobs = Math.max(1, Number(values.jobs))
  const parts = await Promise.all(
    Array.from(
      { length: jobs },
      (_, k) =>
        new Promise<RecheckResult[]>((resolve, reject) => {
          const child = fork(process.argv[1]!, [file, '--shard', `${k}/${jobs}`], {
            execArgv: process.execArgv,
          })
          child.on('message', (m) => resolve(m as RecheckResult[]))
          child.on('exit', (code) => {
            if (code !== 0) reject(new Error(`shard ${k} exited with ${code}`))
          })
        }),
    ),
  )
  const results = parts
    .flat()
    .sort((a, b) => a.moveCount - b.moveCount || a.problemNumber - b.problemNumber)
  const md = toMarkdown(results)
  if (values.out) {
    writeFileSync(values.out, md)
    writeFileSync(values.out.replace(/\.md$/, '.json'), `${JSON.stringify(results, null, 1)}\n`)
  }
  console.log(md)
}

const isMain = process.argv[1]?.endsWith('recheck.cts')
if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
