/**
 * selfplay.ts が書いた *-summary.json をまとめて、表（Markdown）にする
 *
 *   npx tsx analyze.ts <棋譜のフォルダ>
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MATCHUPS } from './plans.ts'

const dir = process.argv[2] ?? 'out'
const rows: string[] = []
const games: string[] = []
const avg = (xs: number[]) => (xs.length === 0 ? '-' : (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(0))
const range = (xs: number[]) => (xs.length === 0 ? '-' : `${Math.min(...xs)}〜${Math.max(...xs)}`)

rows.push(
  '| 組み合わせ | やり方 | 局数 | 1局の秒数（平均） | 手数（平均） | 勝敗（先・後・引） | 戦型が合った | 囲いが合った | 囲いができた手数 | 囲いが崩れた手数 | 飛車の筋が変わった手数 | 序盤が終わった手数 | 外れた手（合計） | 同じ棋譜 | はじめて違う手になった手数 |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
)
games.push('| 棋譜 | 手数 | 結果 | 秒 | 判定（戦型 先/後） | 判定（囲い 先/後） | 先手: 飛車 成立→変化 | 先手: 囲い 成立→崩れ | 後手: 飛車 成立→変化 | 後手: 囲い 成立→崩れ | 棒銀に出た手数 | 外れた手 |')
games.push('|---|---|---|---|---|---|---|---|---|---|---|---|')

for (const m of MATCHUPS) {
  let files: string[] = []
  try {
    files = readdirSync(join(dir, m.key)).filter((f) => f.endsWith('-summary.json')).sort()
  } catch {
    continue
  }
  for (const f of files) {
    const s = JSON.parse(readFileSync(join(dir, m.key, f), 'utf8'))
    // biome-ignore lint/suspicious/noExplicitAny: まとめ用
    const gs: any[] = s.games
    const win = { s: 0, g: 0, d: 0 }
    for (const g of gs) {
      if (g.result.startsWith('先手')) win.s++
      else if (g.result.startsWith('後手')) win.g++
      else win.d++
    }
    const styleOk = gs.filter(
      (g) => g.classification.senteStyle === m.sente.expectStyle && g.classification.goteStyle === m.gote.expectStyle,
    ).length
    const castleOk = gs.filter(
      (g) => g.shape.sente.castleAchieved !== null && g.shape.gote.castleAchieved !== null,
    ).length
    const castleAch = gs.flatMap((g) => [g.shape.sente.castleAchieved, g.shape.gote.castleAchieved]).filter((x) => x !== null)
    const castleBrk = gs.flatMap((g) => [g.shape.sente.castleBroken, g.shape.gote.castleBroken]).filter((x) => x !== null)
    const rookBrk = gs
      .flatMap((g) => [g.shape.sente.rookBroken, g.shape.gote.rookBroken])
      .filter((x) => x !== null)
    const usis = gs.map((g) => g.usi)
    const dup = usis.length - new Set(usis).size
    rows.push(
      `| ${m.label} | ${s.method} | ${gs.length} | ${avg(gs.map((g) => g.seconds))} | ${avg(gs.map((g) => g.plies))} | ${win.s}・${win.g}・${win.d} | ${styleOk}/${gs.length} | ${castleOk}/${gs.length} | ${range(castleAch)} | ${range(castleBrk)} | ${range(rookBrk)} | ${range(gs.map((g) => g.openingEndPly))} | ${gs.reduce((a, g) => a + g.deviations.length, 0)} | ${dup} | ${range(s.diverge)} |`,
    )
    for (const g of gs) {
      const t = (a: number | null, b: number | null) => `${a ?? '-'}→${b ?? '-'}`
      games.push(
        `| ${g.file} | ${g.plies} | ${g.result} | ${g.seconds} | ${g.classification.senteStyle}/${g.classification.goteStyle} | ${g.classification.senteCastle}/${g.classification.goteCastle} | ${t(g.shape.sente.rookAchieved, g.shape.sente.rookBroken)} | ${t(g.shape.sente.castleAchieved, g.shape.sente.castleBroken)} | ${t(g.shape.gote.rookAchieved, g.shape.gote.rookBroken)} | ${t(g.shape.gote.castleAchieved, g.shape.gote.castleBroken)} | ${g.shape.gote.bouginAchieved ?? '-'} | ${g.deviations.map((d: { ply: number; diff: number }) => `${d.ply}(${d.diff})`).join(' ') || '-'} |`,
      )
    }
  }
}

const md = `# 結果の表（analyze.ts が作った）\n\n## 組み合わせ・やり方ごと\n\n${rows.join('\n')}\n\n## 1局ずつ\n\n${games.join('\n')}\n`
writeFileSync(join(dir, 'RESULTS.md'), md)
console.log(md)
