/**
 * 詰将棋の元データの質を調べる（手数ごとに無作為に選んだ問題を solver で確かめる）
 *
 *   pnpm exec tsx scripts/tsumeshogi/survey.ts --sample 300 --seed 1
 *   pnpm exec tsx scripts/tsumeshogi/survey.ts --sample 300 --moves 3,5,7 --out scripts/tsumeshogi/output/survey.md
 *
 * 調べること:
 * - 本当にその手数で詰むか（短く詰む・詰まない・読み切れない）
 * - 別解の多さ（初手が1通りか、本手順の攻め方の手がすべて1通りか）
 * - アプリの進め方（玉方はアプリの応手）で手数以内に詰ませられるか
 * - 初心者向けかの目安（盤上の駒・持ち駒・玉のまわりの駒・初手の王手の数）
 * - 並び順に意味があるか（ファイルの前・後ろで目安が変わるか。行番号との順位相関）
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { type Analysis, analyzeLine } from './analyze'
import { DEFAULT_SOURCE_DIR, createRng, loadLines, sampleIndices, sourceFile } from './source'

/** 順位相関（Spearman） */
export function spearman(xs: number[], ys: number[]): number {
  const rank = (vs: number[]) => {
    const order = vs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0])
    const r = new Array<number>(vs.length)
    for (let i = 0; i < order.length; ) {
      let j = i
      while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++
      const avg = (i + j) / 2
      for (let k = i; k <= j; k++) r[order[k]![1]] = avg
      i = j + 1
    }
    return r
  }
  const rx = rank(xs)
  const ry = rank(ys)
  const n = xs.length
  const mx = rx.reduce((a, b) => a + b, 0) / n
  const my = ry.reduce((a, b) => a + b, 0) / n
  let num = 0
  let dx = 0
  let dy = 0
  for (let i = 0; i < n; i++) {
    num += (rx[i]! - mx) * (ry[i]! - my)
    dx += (rx[i]! - mx) ** 2
    dy += (ry[i]! - my) ** 2
  }
  return dx && dy ? num / Math.sqrt(dx * dy) : 0
}

function pct(n: number, d: number): string {
  return d ? `${((n / d) * 100).toFixed(1)}%` : '-'
}

function median(vs: number[]): number {
  if (!vs.length) return Number.NaN
  const s = [...vs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

function mean(vs: number[]): number {
  return vs.reduce((a, b) => a + b, 0) / (vs.length || 1)
}

interface Summary {
  moveCount: number
  total: number
  sampled: number
  results: Analysis[]
  ms: number
}

function summarize(s: Summary): string {
  const r = s.results
  const n = r.length
  const count = (f: (a: Analysis) => boolean) => r.filter(f).length
  const solved = r.filter((a) => a.mateLength === s.moveCount)
  const withMetrics = r.filter((a) => a.metrics)
  const m = (key: keyof NonNullable<Analysis['metrics']>, list = withMetrics) =>
    list.map((a) => a.metrics![key])
  const lines: string[] = []
  lines.push(
    `## ${s.moveCount}手詰め（${s.total.toLocaleString()} 行から ${n} 問、${(s.ms / 1000).toFixed(1)} 秒）`,
  )
  lines.push('')
  lines.push('| 項目 | 数 | 割合 |')
  lines.push('|---|---:|---:|')
  lines.push(`| ちょうど ${s.moveCount} 手で詰む | ${solved.length} | ${pct(solved.length, n)} |`)
  lines.push(
    `| もっと短く詰む | ${count((a) => a.reject === 'shorter_mate')} | ${pct(
      count((a) => a.reject === 'shorter_mate'),
      n,
    )} |`,
  )
  lines.push(
    `| ${s.moveCount} 手以内に詰まない（無駄合を数えると延びるものを含む） | ${count((a) => a.reject === 'not_mate')} | ${pct(
      count((a) => a.reject === 'not_mate'),
      n,
    )} |`,
  )
  lines.push(
    `| 読み切れない（局面の数の上限） | ${count((a) => a.reject === 'node_limit')} | ${pct(
      count((a) => a.reject === 'node_limit'),
      n,
    )} |`,
  )
  lines.push(
    `| SFEN が読めない | ${count((a) => a.reject === 'parse_error')} | ${pct(
      count((a) => a.reject === 'parse_error'),
      n,
    )} |`,
  )
  lines.push(
    `| アプリの進め方で詰ませられる | ${count((a) => a.ok)} | ${pct(
      count((a) => a.ok),
      n,
    )} |`,
  )
  lines.push(
    `| アプリの玉方が弱く、手数より早く詰む | ${count((a) => !!a.appLine && a.appLine.length < s.moveCount)} | ${pct(
      count((a) => !!a.appLine && a.appLine.length < s.moveCount),
      n,
    )} |`,
  )
  lines.push(
    `| 初手が1通り | ${count((a) => a.firstMoveAlternatives === 1)} | ${pct(
      count((a) => a.firstMoveAlternatives === 1),
      n,
    )} |`,
  )
  lines.push(
    `| 本手順の攻め方の手がすべて1通り | ${count((a) => a.unique === true)} | ${pct(
      count((a) => a.unique === true),
      n,
    )} |`,
  )
  lines.push(
    `| 最後の1手を除いてすべて1通り | ${count((a) => a.uniqueExceptLast === true)} | ${pct(
      count((a) => a.uniqueExceptLast === true),
      n,
    )} |`,
  )
  lines.push('')
  const alts = solved.map((a) => a.firstMoveAlternatives!)
  lines.push(
    `初手で詰ませられる手の数（ちょうど詰むもの）: 中央値 ${median(alts)}、平均 ${mean(alts).toFixed(2)}、最大 ${Math.max(...alts, 0)}`,
  )
  lines.push('')
  lines.push('| 目安 | 中央値 | 平均 | 最小 | 最大 |')
  lines.push('|---|---:|---:|---:|---:|')
  for (const [label, key] of [
    ['盤上の駒の数（玉を含む）', 'boardPieces'],
    ['攻め方の持ち駒', 'attackerHand'],
    ['玉方の持ち駒', 'defenderHand'],
    ['玉から2マス以内の駒', 'nearKing'],
    ['初手の王手の数', 'rootChecks'],
    ['読んだ局面の数', 'nodes'],
  ] as const) {
    const vs = m(key)
    lines.push(
      `| ${label} | ${median(vs)} | ${mean(vs).toFixed(1)} | ${Math.min(...vs)} | ${Math.max(...vs)} |`,
    )
  }
  lines.push('')
  const beginner = r.filter(
    (a) =>
      a.ok && a.metrics!.attackerHand <= 3 && a.metrics!.defenderHand <= 6 && a.uniqueExceptLast,
  )
  lines.push(
    `初心者向けの目安（アプリで詰む・攻め方の持ち駒3枚以下・玉方の持ち駒6枚以下・最後の1手を除いて1通り）を満たすもの: ${beginner.length}（${pct(beginner.length, n)}）`,
  )
  lines.push('')
  // 並び順
  const idx = withMetrics.map((a) => a.line)
  lines.push('並び順（行番号との順位相関。0 に近いほど関係なし）:')
  lines.push('')
  lines.push('| 目安 | 相関 |')
  lines.push('|---|---:|')
  for (const key of [
    'boardPieces',
    'attackerHand',
    'defenderHand',
    'nearKing',
    'rootChecks',
    'nodes',
  ] as const) {
    lines.push(`| ${key} | ${spearman(idx, m(key)).toFixed(3)} |`)
  }
  lines.push('')
  lines.push('ファイルを5つに分けたときの、読んだ局面の数の中央値と「アプリで詰む」割合:')
  lines.push('')
  lines.push('| 区間 | 問題数 | 局面の数（中央値） | アプリで詰む |')
  lines.push('|---|---:|---:|---:|')
  for (let q = 0; q < 5; q++) {
    const lo = (s.total * q) / 5
    const hi = (s.total * (q + 1)) / 5
    const part = r.filter((a) => a.line >= lo && a.line < hi)
    const nodes = part.filter((a) => a.metrics).map((a) => a.metrics!.nodes)
    lines.push(
      `| ${q * 20}〜${(q + 1) * 20}% | ${part.length} | ${median(nodes)} | ${pct(part.filter((a) => a.ok).length, part.length)} |`,
    )
  }
  lines.push('')
  return lines.join('\n')
}

async function main() {
  const { values } = parseArgs({
    options: {
      sample: { type: 'string', default: '300' },
      seed: { type: 'string', default: '1' },
      moves: { type: 'string', default: '3,5,7,9,11' },
      source: { type: 'string', default: DEFAULT_SOURCE_DIR },
      out: { type: 'string', default: 'scripts/tsumeshogi/output/survey.md' },
      'node-limit': { type: 'string', default: '2000000' },
    },
  })
  const sample = Number(values.sample)
  const seed = Number(values.seed)
  const moves = values.moves!.split(',').map(Number)
  const nodeLimit = Number(values['node-limit'])

  const sections: string[] = [
    '# 詰将棋の元データの調査',
    '',
    `- 元データ: \`${path.basename(values.source!)}/mate{3,5,7,9,11}.sfen\``,
    `- 手数ごとに無作為に ${sample} 問（乱数の種 ${seed}）`,
    '- 解き方: 攻め方は王手だけ、玉方はすべての合法手（合駒・無駄合も1手と数える）。打ち歩詰めは反則',
    `- 局面の数の上限: ${nodeLimit.toLocaleString()}`,
    '- 「アプリの進め方」: 玉方はアプリの詰将棋画面と同じ応手（app/lib/shogi/ai.ts の getBestEvasion）。攻め方の手はアプリの isCheck / isCheckmate で確かめる',
    '- 別解の数は、成・不成の違いを1つと数える',
    '',
  ]
  for (const moveCount of moves) {
    const lines = loadLines(sourceFile(values.source!, moveCount))
    const rng = createRng(seed * 1000 + moveCount)
    const idx = sampleIndices(lines.length, sample, rng)
    const t = Date.now()
    const results = idx.map((i) => analyzeLine(lines[i]!, i, moveCount, { nodeLimit }))
    const summary: Summary = {
      moveCount,
      total: lines.length,
      sampled: idx.length,
      results,
      ms: Date.now() - t,
    }
    const text = summarize(summary)
    console.log(text)
    sections.push(text)
  }
  mkdirSync(path.dirname(values.out!), { recursive: true })
  writeFileSync(values.out!, sections.join('\n'))
  console.log(`書き出し: ${values.out}`)
}

const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
