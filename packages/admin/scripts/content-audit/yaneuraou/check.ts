/**
 * 駒塾の盤の問題を、やねうら王（水匠5）で読み直す
 *
 * 使い方（packages/admin で）:
 *   npx tsx scripts/content-audit/yaneuraou/check.ts [--nodes 3000000] [--parallel 2] [--only 文字列] [--limit N]
 *
 * 問題ごとに moveTree を木にして、手番ごとに読む。
 * - 自分（先手）の番: MultiPV 8 で読み、正解の手が上位にないときは searchmoves で正解の手だけ読み直す
 * - 相手（後手）の番: MultiPV 3 で読み、moveTree の応手が上位にないときは searchmoves で読み直す
 * 玉がない局面は kings.ts で玉を置いてから読む（読み方は read.ts。pnpm audit:yaneuraou と同じ）。
 * 調べもの用（第2章のブランチの問題も読む）。いつもの点検は audit.ts（pnpm audit:yaneuraou）。
 * 結果は scripts/content-audit/output/yaneuraou/engine-results.json
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import type { Spot } from './kings'
import { type CheckItem, loadAll } from './load'
import { type EngineResult, readProblem } from './read'
import { UsiEngine } from './usi'

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    nodes: { type: 'string', default: '3000000' },
    parallel: { type: 'string', default: '2' },
    only: { type: 'string' },
    limit: { type: 'string' },
    from: { type: 'string' },
    spot: { type: 'string', default: 'best' },
    oneAdded: { type: 'boolean', default: false },
    out: { type: 'string', default: 'scripts/content-audit/output/yaneuraou' },
  },
})
const NODES = Number(values.nodes)

async function checkOne(eng: UsiEngine, item: CheckItem): Promise<EngineResult> {
  return readProblem(
    eng,
    {
      ...item,
      ...item.problem,
      where: `${item.chapter} / ${item.unit} / ${item.lesson} / ${item.step}`,
    },
    { nodes: NODES, spot: values.spot as Spot },
  )
}

async function main() {
  let items = loadAll()
  if (values.only)
    items = items.filter((x) =>
      `${x.chapter} ${x.unit} ${x.lesson}`.includes(values.only as string),
    )
  if (values.from) items = items.slice(Number(values.from))
  // 片方の玉だけがない問題（玉を置く場所を変えて読み直すとき）
  if (values.oneAdded)
    items = items.filter((x) => {
      const b = x.problem.sfen.split(' ')[0]
      return b.includes('K') !== b.includes('k')
    })
  if (values.limit) items = items.slice(0, Number(values.limit))
  const out = values.out as string
  mkdirSync(out, { recursive: true })
  // 1問ずつ engine-results.jsonl に足していく（途中で止まっても、続きから読める）
  const jsonl = join(out, 'engine-results.jsonl')
  const done = new Set<string>()
  if (existsSync(jsonl))
    for (const line of readFileSync(jsonl, 'utf8').split('\n'))
      if (line.trim()) done.add((JSON.parse(line) as EngineResult).id)
  const todo = items.filter((x) => !done.has(x.id))
  const t0 = Date.now()
  let next = 0
  let n = 0
  const worker = async () => {
    let eng = new UsiEngine()
    await eng.init()
    while (next < todo.length) {
      const item = todo[next++]
      let r = await checkOne(eng, item)
      if (eng.dead) {
        console.error(`${item.id} ${r.error}`)
        eng = new UsiEngine()
        await eng.init()
        // もう一度だけ読む
        if (r.error) {
          r = await checkOne(eng, item)
          if (eng.dead) {
            eng = new UsiEngine()
            await eng.init()
          }
        }
      }
      appendFileSync(jsonl, `${JSON.stringify(r)}\n`)
      n++
      if (n % 25 === 0)
        console.error(`${n}/${todo.length} ${((Date.now() - t0) / 1000).toFixed(0)}s`)
    }
    await eng.quit()
  }
  await Promise.all(Array.from({ length: Number(values.parallel) }, worker))
  // 全部の結果を、問題の順に engine-results.json にまとめる
  const byId = new Map<string, EngineResult>()
  for (const line of readFileSync(jsonl, 'utf8').split('\n'))
    if (line.trim()) {
      const r = JSON.parse(line) as EngineResult
      byId.set(r.id, r)
    }
  const all = loadAll()
    .map((x) => byId.get(x.id))
    .filter((x): x is EngineResult => !!x)
  writeFileSync(join(out, 'engine-results.json'), `${JSON.stringify(all, null, 1)}\n`)
  console.log(
    `${todo.length} 問を読んだ（1手 ${NODES} 局面）。${((Date.now() - t0) / 1000).toFixed(0)} 秒。まとめ ${all.length} 問、エラー ${all.filter((r) => r.error).length}`,
  )
}

main()
