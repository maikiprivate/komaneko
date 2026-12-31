/**
 * 作った棋譜に「しぼり終わりの評価値」（openingScore）を足す
 *
 *   pnpm --filter @komaneko/api kifu:yaneuraou:opening-eval                  # まだない棋譜だけ
 *   pnpm --filter @komaneko/api kifu:yaneuraou:opening-eval --strategy yagura --force
 *
 * 戦法ごとの restrictUntilPly 手目まで指した局面を、作ったときと同じ局面数で読ませ、
 * 先手から見た点数を <戦法>-NNNN.json に書く。勝率の偏りが序盤の手順のせいか
 * （しぼり終わりですでに傾いている）、そのあとの指し方のせいかを見分けるため。
 * 新しく作る棋譜には generate.ts が書くので、これは古い棋譜のためのもの。
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { UsiEngine } from './engine.js'
import { DEFAULT_OUT, type GameSummary, engineInfo, toSenteScore } from './generate.js'
import { STRATEGIES, findStrategy } from './strategies/index.js'
import type { StrategyDef } from './strategy.js'

/** しぼり終わりの局面までの手と、そこで手番の側（手数が足りない棋譜は null） */
export function openingPosition(
  def: StrategyDef,
  usi: string,
): { moves: string[]; side: 'sente' | 'gote' } | null {
  const all = usi.split(' ').filter(Boolean)
  if (all.length <= def.restrictUntilPly) return null
  return {
    moves: all.slice(0, def.restrictUntilPly),
    side: def.restrictUntilPly % 2 === 0 ? 'sente' : 'gote',
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      strategy: { type: 'string', default: 'all' },
      dir: { type: 'string', default: DEFAULT_OUT },
      parallel: { type: 'string', default: '2' },
      force: { type: 'boolean', default: false },
    },
  })
  const dir = path.resolve(values.dir ?? DEFAULT_OUT)
  const defs =
    values.strategy === 'all'
      ? STRATEGIES
      : (values.strategy ?? '').split(',').map((k) => {
          const d = findStrategy(k.trim())
          if (!d) throw new Error(`戦法がありません: ${k}`)
          return d
        })
  const jobs: { file: string; def: StrategyDef; summary: GameSummary }[] = []
  for (const def of defs) {
    const d = path.join(dir, def.key)
    if (!existsSync(d)) continue
    for (const f of readdirSync(d).filter((x) => /-\d{4}\.json$/.test(x))) {
      const file = path.join(d, f)
      const summary = JSON.parse(readFileSync(file, 'utf8')) as GameSummary
      if (!values.force && summary.openingScore !== undefined) continue
      jobs.push({ file, def, summary })
    }
  }
  console.log(`しぼり終わりの評価値を足す棋譜: ${jobs.length} 局`)
  const info = engineInfo()
  let next = 0
  const worker = async () => {
    const engine = new UsiEngine({ bin: info.bin, evalDir: info.evalDir })
    await engine.init()
    try {
      for (;;) {
        const job = jobs[next++]
        if (!job) break
        const pos = openingPosition(job.def, job.summary.usi)
        let score: number | null = null
        if (pos) {
          const r = await engine.search(pos.moves, {
            nodes: job.summary.settings.nodes,
            multipv: 1,
          })
          const top = r.candidates[0]
          score = top ? toSenteScore(top.score, pos.side) : null
        }
        job.summary.openingScore = score
        writeFileSync(job.file, `${JSON.stringify(job.summary, null, 2)}\n`)
        console.log(`  ${path.basename(job.file)}: ${score ?? '—'}`)
      }
    } finally {
      await engine.quit()
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Number(values.parallel)) }, worker))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
