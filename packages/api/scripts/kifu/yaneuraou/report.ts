/**
 * 作った棋譜（output/<戦法>/）を戦法ごとにまとめて、表（Markdown）にする
 *
 *   pnpm --filter @komaneko/api kifu:yaneuraou:report            # output/REPORT.md に書く
 *   pnpm --filter @komaneko/api kifu:yaneuraou:report --dir path/to/output
 *
 * - 期待どおりになった割合（採用 ÷ 試した数）
 * - 分かれた手数（2局ずつ比べて、はじめて違う手になった手数）
 * - 囲いが崩れた手数（期待した囲いが初めてなくなった手数）
 * - しぼり終わりの評価値（opening-eval.ts か generate.ts が書いた openingScore。先手から）
 * - 勝率の偏り（先手の勝率。引き分けは数えない。二項検定で 5% より起こりにくい偏りなら「大きい」）
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { DEFAULT_OUT, type GameSummary, readState } from './generate.js'
import { STRATEGIES } from './strategies/index.js'

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 === 1 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2
}

/** 両側の二項検定の p 値（p = 0.5） */
export function binomialTwoSided(k: number, n: number): number {
  if (n === 0) return 1
  const logC = (a: number, b: number) => {
    let r = 0
    for (let i = 1; i <= b; i++) r += Math.log(a - b + i) - Math.log(i)
    return r
  }
  const pk = (i: number) => Math.exp(logC(n, i) - n * Math.LN2)
  const pObs = pk(k)
  let p = 0
  for (let i = 0; i <= n; i++) if (pk(i) <= pObs * (1 + 1e-9)) p += pk(i)
  return Math.min(1, p)
}

/** 2局ずつ比べて、はじめて違う手になった手数 */
export function divergencePlies(games: readonly string[][]): number[] {
  const out: number[] = []
  for (let i = 0; i < games.length; i++) {
    for (let j = i + 1; j < games.length; j++) {
      const a = games[i] as string[]
      const b = games[j] as string[]
      let k = 0
      while (k < a.length && k < b.length && a[k] === b[k]) k++
      out.push(k + 1)
    }
  }
  return out
}

export function biasLabel(senteWins: number, goteWins: number): string {
  const n = senteWins + goteWins
  if (n < 5) return '—'
  const p = binomialTwoSided(senteWins, n)
  if (p < 0.05) return `大きい（p=${p.toFixed(3)}）`
  if (p < 0.2) return `やや（p=${p.toFixed(2)}）`
  return 'なし'
}

const fmt = (x: number | null) => (x === null ? '—' : String(Math.round(x)))
const rangeOf = (xs: readonly number[]) =>
  xs.length === 0 ? '—' : `${fmt(median(xs))}（${Math.min(...xs)}〜${Math.max(...xs)}）`

export function buildReport(dir: string): string {
  const rows: string[] = [
    '| 戦法 | 採用 | 捨てた | 期待どおり | 1局（秒） | 手数 | 勝敗（先・後・引） | 先手の勝率 | 偏り | しぼり終わりの評価値（先手から） | 分かれた手数 | 囲いが崩れた手数（先手） | 囲いが崩れた手数（後手） | 外れ（1局あたり） | 捨てた理由 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ]
  let totalGames = 0
  let totalSeconds = 0
  for (const def of STRATEGIES) {
    const d = path.join(dir, def.key)
    if (!existsSync(path.join(d, 'state.json'))) continue
    const state = readState(d, def.key)
    const attempts = Object.values(state.attempts)
    const games = readdirSync(d)
      .filter((f) => /-\d{4}\.json$/.test(f))
      .map((f) => JSON.parse(readFileSync(path.join(d, f), 'utf8')) as GameSummary)
    const rejected = attempts.filter((a) => !a.accepted)
    const reasons = new Map<string, number>()
    for (const r of rejected) for (const p of r.problems) reasons.set(p, (reasons.get(p) ?? 0) + 1)
    const s = games.filter((g) => g.result === 'sente').length
    const g = games.filter((g) => g.result === 'gote').length
    const dr = games.length - s - g
    const secs = attempts.map((a) => a.seconds)
    totalGames += attempts.length
    totalSeconds += secs.reduce((a, b) => a + b, 0)
    const broken = (side: 'sente' | 'gote') =>
      games.map((x) => x.shape[side].castleBroken).filter((x): x is number => x !== null)
    rows.push(
      [
        def.label,
        games.length,
        rejected.length,
        attempts.length > 0 ? `${Math.round((100 * games.length) / attempts.length)}%` : '—',
        fmt(median(secs)),
        fmt(median(games.map((x) => x.plies))),
        `${s}・${g}・${dr}`,
        s + g > 0 ? `${Math.round((100 * s) / (s + g))}%` : '—',
        biasLabel(s, g),
        rangeOf(games.map((x) => x.openingScore).filter((x): x is number => typeof x === 'number')),
        rangeOf(divergencePlies(games.map((x) => x.usi.split(' ')))),
        def.expect.sente.castles ? rangeOf(broken('sente')) : '（見ない）',
        def.expect.gote.castles ? rangeOf(broken('gote')) : '（見ない）',
        games.length > 0
          ? (games.reduce((a, x) => a + x.deviations.length, 0) / games.length).toFixed(1)
          : '—',
        [...reasons].map(([k, v]) => `${k}×${v}`).join('、') || '—',
      ]
        .join(' | ')
        .replace(/^/, '| ')
        .concat(' |'),
    )
  }
  const per100 = totalGames > 0 ? (totalSeconds / totalGames) * 100 : 0
  return `# やねうら王で作った棋譜のまとめ（report.ts が作る）

- 試した ${totalGames} 局（捨てた局も入れる）。1局の平均 ${(totalSeconds / Math.max(1, totalGames)).toFixed(1)} 秒、1局の時間を100局ぶん足すと ${(per100 / 60).toFixed(0)} 分（同時に2局で作れば、かかる時間はその約半分）
- 「分かれた手数」「囲いが崩れた手数」は中央値（最小〜最大）
- 「しぼり終わりの評価値」は、戦法の手にしぼる最後の手数まで指した局面の点数（先手から見る。プラスは先手がよい）。ここで傾いていれば序盤の手順のせい、傾いていなければそのあとの指し方のせい
- 「偏り」は先手の勝率（引き分けを除く）が 50% からずれているかの二項検定。「大きい」は p < 0.05

${rows.join('\n')}
`
}

function main() {
  const { values } = parseArgs({ options: { dir: { type: 'string', default: DEFAULT_OUT } } })
  const dir = path.resolve(values.dir ?? DEFAULT_OUT)
  const md = buildReport(dir)
  writeFileSync(path.join(dir, 'REPORT.md'), md)
  console.log(md)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
