/**
 * 自作の点検（auditCore.ts）を、やねうら王と同じ問題（load.ts）に当てる
 *
 * 使い方（packages/admin で）: npx tsx scripts/content-audit/yaneuraou/self.ts
 * 結果は scripts/content-audit/output/yaneuraou/self-results.json（id → BoardResult）
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type BoardResult, auditProblem } from '../auditCore'
import { loadAll } from './load'

const OUT = 'scripts/content-audit/output/yaneuraou'
const items = loadAll()
const out: Record<string, BoardResult | { error: string; flags: string[] }> = {}
const t0 = Date.now()
for (const [i, item] of items.entries()) {
  const at = {
    where: `${item.chapter} / ${item.unit} / ${item.lesson} / ${item.step}`,
    chapter: item.chapter,
    unit: item.unit,
    lesson: item.lesson,
    step: item.step,
  }
  try {
    out[item.id] = auditProblem(item.problem, at, 5, { addKing: item.chapter.startsWith('第6章') })
  } catch (e) {
    out[item.id] = { error: String(e), flags: ['ERROR'] }
  }
  if ((i + 1) % 50 === 0)
    console.error(`${i + 1}/${items.length} ${((Date.now() - t0) / 1000).toFixed(0)}s`)
}
mkdirSync(OUT, { recursive: true })
writeFileSync(join(OUT, 'self-results.json'), `${JSON.stringify(out, null, 1)}\n`)
console.log(`${items.length} 問。${((Date.now() - t0) / 1000).toFixed(0)} 秒`)
