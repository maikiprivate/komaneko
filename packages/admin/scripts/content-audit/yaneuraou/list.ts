/**
 * verdicts.json から、違う問題の一覧（Markdown）を作る。重い順（直すべき → 要確認）
 *
 * 使い方（packages/admin で）: npx tsx scripts/content-audit/yaneuraou/list.ts > 出力.md
 */

import { readFileSync } from 'node:fs'
import { boardText } from './board'
import type { Verdict } from './judge'

const DIR = process.env.YDIR ?? 'scripts/content-audit/output/yaneuraou'
const vs: Verdict[] = JSON.parse(readFileSync(`${DIR}/verdicts.json`, 'utf8'))
const advice: Record<string, string> = JSON.parse(
  (() => {
    try {
      return readFileSync(`${DIR}/advice.json`, 'utf8')
    } catch {
      return '{}'
    }
  })(),
)

const KIND_ORDER = [
  'mate-missed',
  'mate-faster',
  'bad-correct',
  'better',
  'reply',
  'mate-alt',
  'worse',
  'mate-drop',
  'equal',
  'promo',
]
const weight = (v: Verdict) => {
  const fs = v.findings.filter((f) => f.level === v.level)
  const k = Math.min(...fs.map((f) => KIND_ORDER.indexOf(f.kind)))
  const diff = Math.max(
    0,
    ...fs.map((f) => (f.best && f.correct ? Math.min(5000, f.best.score - f.correct.score) : 0)),
  )
  return k * 10000 - diff
}
const KIND_JA: Record<string, string> = {
  'mate-missed': '詰みを逃す正解',
  'mate-faster': 'もっと速い詰みがある',
  'mate-alt': '別の詰み（正解が1つでない）',
  better: '正解よりはっきりよい手',
  worse: '正解が最善から少し悪い',
  equal: '正解と同じくらいの手',
  reply: '相手の応手が最善でない',
  promo: '成・不成のちがい',
  'mate-drop': '同じ駒を別のマスに打つ詰み',
  'bad-correct': '正解の中に悪い手がある',
}

export function renderList(
  level: 'fix' | 'check',
  filter: (v: Verdict) => boolean = () => true,
): string {
  const list = vs
    .filter((v) => v.level === level && filter(v))
    .sort((a, b) => weight(a) - weight(b))
  const out: string[] = []
  for (const [i, v] of list.entries()) {
    const fs = v.findings.filter((f) => f.level !== 'ok')
    const kinds = [...new Set(fs.map((f) => KIND_JA[f.kind]))].join('・')
    out.push(`#### ${level === 'fix' ? 'F' : 'C'}${i + 1}. ${v.where}`)
    out.push('')
    out.push(`- 種類: **${kinds}**　指示文: 「${v.instruction}」`)
    out.push(
      `- SFEN: \`${v.sfen}\`${v.addedKings.length ? `（読むときに ${v.addedKings.join('・')} を置いた）` : ''}`,
    )
    out.push(`- 正解（moveTree）: ${v.moveTree.map((p) => p.join(' ')).join(' / ')}`)
    for (const f of fs) out.push(`- ${f.ply === 0 ? 'はじめ' : `${f.ply}手目のあと`}: ${f.text}`)
    out.push(`- 自作の点検: ${v.selfFlags.length ? v.selfFlags.join(', ') : 'フラグなし'}`)
    if (advice[v.id]) out.push(`- 直し方: ${advice[v.id]}`)
    out.push('')
    out.push('```')
    out.push(boardText(v.sfen))
    out.push('```')
    out.push('')
  }
  return out.join('\n')
}

if (process.argv[1]?.endsWith('list.ts')) {
  console.log('### 直すべき\n')
  console.log(renderList('fix'))
  console.log('### 要確認\n')
  console.log(renderList('check'))
}
