/**
 * 今日の1問（daily）の問題の蓄えを、アプリの詰将棋ソルバーで確かめる
 *
 * 今日の1問は、公開済みの詰将棋のうち 1手詰め・3手詰め（packages/api/src/modules/daily/daily.schema.ts の
 * DAILY_TSUMESHOGI_MOVE_COUNTS）から選ばれる。リポジトリにある問題データは次の2つ:
 * - packages/api/prisma/seed.ts の 3手詰め（シード）
 * - packages/api/scripts/tsumeshogi/output/selected/backup-tsumeshogi.json の 3手詰め（ローカルに追加したもの）
 * 1手詰めの問題データはリポジトリにない（DB にあれば別に確かめる）。
 *
 * 確かめること:
 * - 手数どおりに詰む（それより早く詰まない。早く詰むと「3手で詰ませて」と合わない）
 * - はじめの局面で、攻め方の玉に王手がかかっていない
 * - 1手目に詰ませられる手がいくつあるか（多いと簡単すぎる。0 は不正）
 * - 3手目に詰ませる手が1つだけでない、玉方の応手によって3手目がない（無駄合い）など、気づいたことを記録
 *
 * 使い方（packages/admin で）: npx tsx scripts/content-audit/audit-daily.ts [--out scripts/content-audit/output]
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import * as solverNs from '../../../app/lib/tsumeshogi/mateSolver'
import { unwrap } from '../lesson-autogen/appLogic'
import { parseSfen, toJapanese, toUsi } from './engine'

const solver = unwrap(solverNs, 'MateSolver')

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: { out: { type: 'string', default: 'scripts/content-audit/output' } },
})

const API = join(import.meta.dirname, '../../../api')

interface Daily {
  source: string
  id: string
  sfen: string
  moveCount: number
}

function load(): Daily[] {
  const seed = readFileSync(join(API, 'prisma/seed.ts'), 'utf8')
  const out: Daily[] = []
  const re = /\{ sfen: '([^']+)', moveCount: (\d+), status: 'published' \}/g
  let i = 0
  for (const m of seed.matchAll(re)) {
    i++
    out.push({ source: 'seed.ts', id: `seed#${i}`, sfen: m[1], moveCount: Number(m[2]) })
  }
  const backup = JSON.parse(
    readFileSync(join(API, 'scripts/tsumeshogi/output/selected/backup-tsumeshogi.json'), 'utf8'),
  ) as { items: { sfen: string; moveCount: number; problemNumber: number; status: string }[] }
  for (const p of backup.items) {
    if (p.status !== 'published') continue
    out.push({
      source: 'backup-tsumeshogi.json',
      id: `No.${p.problemNumber}`,
      sfen: p.sfen,
      moveCount: p.moveCount,
    })
  }
  return out.filter((p) => p.moveCount === 1 || p.moveCount === 3)
}

interface DailyResult extends Daily {
  shortest: number | null
  firstMoves: string[]
  attackerInCheck: boolean
  flags: string[]
}

function main() {
  const results: DailyResult[] = []
  for (const p of load()) {
    const state = parseSfen(p.sfen)
    const sv = new solver.MateSolver(state, { nodeLimit: 2_000_000 })
    const flags: string[] = []
    const attackerInCheck = sv.pos.inCheck(sv.pos.side)
    if (attackerInCheck) flags.push('攻め方の玉に王手がかかっている')
    if (state.turn !== 'sente') flags.push('後手番')
    const shortest = sv.shortestMate(p.moveCount)
    if (shortest === null) flags.push(`${p.moveCount}手で詰まない`)
    else if (shortest < p.moveCount)
      flags.push(`${shortest}手で詰む（${p.moveCount}手詰めとして出している）`)
    const first = shortest === null ? [] : sv.matingMoves(p.moveCount)
    const firstMoves = first.map((m) => `${toJapanese(sv.pos, m)}(${toUsi(m)})`)
    results.push({ ...p, shortest, firstMoves, attackerInCheck, flags })
  }
  const out = values.out as string
  writeFileSync(join(out, 'daily-results.json'), `${JSON.stringify(results, null, 1)}\n`)
  const bad = results.filter((r) => r.flags.length > 0)
  console.log(`${results.length} 問を読んだ。気になる問題 ${bad.length} 問`)
  for (const r of bad) console.log(`  ${r.source} ${r.id} ${r.sfen}: ${r.flags.join('、')}`)
  const many = results.filter((r) => r.firstMoves.length >= 3)
  console.log(`1手目に詰ませる手が3つ以上: ${many.length} 問`)
}

main()
