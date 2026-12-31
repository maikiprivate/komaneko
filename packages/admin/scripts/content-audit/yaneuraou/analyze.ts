/**
 * 調べもの用: check.ts の読み（engine-results.json）と自作の点検（self-results.json）から、
 * 問題ごとの判定を作る（判定のしかたは judge.ts。pnpm audit:yaneuraou と同じ）
 *
 * 使い方（packages/admin で）: npx tsx scripts/content-audit/yaneuraou/analyze.ts
 * 出力: scripts/content-audit/output/yaneuraou/verdicts.json
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type BoardResult, goalOf } from '../auditCore'
import { type Verdict, judge } from './judge'
import type { EngineResult } from './read'

const DIR = process.env.YDIR ?? 'scripts/content-audit/output/yaneuraou'

const engine: EngineResult[] = JSON.parse(readFileSync(join(DIR, 'engine-results.json'), 'utf8'))
const readOpt = (sub: string): Map<string, EngineResult> => {
  try {
    const xs: EngineResult[] = JSON.parse(
      readFileSync(join(DIR, sub, 'engine-results.json'), 'utf8'),
    )
    return new Map(xs.map((x) => [x.id, x]))
  } catch {
    return new Map()
  }
}
const altById = readOpt('alt')
const midById = readOpt('mid')
const self: Record<string, BoardResult> = JSON.parse(
  readFileSync(join(DIR, 'self-results.json'), 'utf8'),
)

const verdicts: Verdict[] = []
for (const r of engine) {
  const s = self[r.id]
  const others = [altById.get(r.id), midById.get(r.id)].filter((x): x is EngineResult => !!x)
  const j = judge([r, ...others], r.instruction)
  const v: Verdict = {
    id: r.id,
    where: r.where,
    origin: r.origin,
    chapter: r.chapter,
    sfen: r.sfen,
    readSfen: r.readSfen,
    addedKings: r.addedKings,
    goal: goalOf(r.instruction),
    instruction: r.instruction,
    moveTree: r.moveTree,
    ...j,
    selfFlags: s?.flags ?? ['ERROR'],
    compare: '',
    selfLineGain: s?.lines ? Math.min(...s.lines.map((l) => l.gain)) : null,
  }
  const selfHit = v.selfFlags.some((f) => f !== 'P2-equal' && f !== 'depth3')
  const engHit = v.findings.some(
    (f) => f.level !== 'ok' && f.kind !== 'equal' && f.kind !== 'promo',
  )
  v.compare = selfHit && engHit ? 'both' : engHit ? 'engine-only' : selfHit ? 'self-only' : 'none'
  verdicts.push(v)
}
writeFileSync(join(DIR, 'verdicts.json'), `${JSON.stringify(verdicts, null, 1)}\n`)
const count = (f: (v: Verdict) => boolean) => verdicts.filter(f).length
console.log({
  total: verdicts.length,
  ok: count((v) => v.level === 'ok'),
  check: count((v) => v.level === 'check'),
  fix: count((v) => v.level === 'fix'),
  ref: count((v) => v.referenceOnly),
  compare: Object.fromEntries(
    ['both', 'engine-only', 'self-only', 'none'].map((k) => [k, count((v) => v.compare === k)]),
  ),
})
