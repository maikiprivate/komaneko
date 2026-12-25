/**
 * 生成結果を Markdown のレポートにする
 */

import { sfenMoveToJapanese } from '../../src/lib/lesson/moveTreeUtils'
import type { GeneratedProblem, LessonSpec } from './generator'

/** "5e5d" → "５五→５四"（移動元も書く） */
export function describeMove(sfenMove: string): string {
  const zen = (d: string) => String.fromCharCode(d.charCodeAt(0) - 0x30 + 0xff10)
  if (sfenMove.includes('*')) return sfenMoveToJapanese(sfenMove)
  const from = sfenMoveToJapanese(`0a${sfenMove.slice(0, 2)}`)
  const to = sfenMoveToJapanese(sfenMove)
  return `${zen(from[0])}${from.slice(1)}→${zen(to[0])}${to.slice(1)}`
}

export function renderReport(spec: LessonSpec, problems: GeneratedProblem[], seed: number): string {
  const lines: string[] = []
  lines.push(`# ${spec.courseTitle} / ${spec.sectionTitle} / ${spec.lessonTitle}`)
  lines.push('')
  lines.push(`- seed: ${seed}`)
  lines.push(`- 問題数: ${problems.length}`)
  lines.push('- 盤面図の記号: `v` = 相手の駒、`◎` = 正解の移動先、`*` = 正解で取る相手の駒')
  lines.push('')
  for (const [i, p] of problems.entries()) {
    const pattern = spec.patterns[i]
    lines.push(`## 問${i + 1}: ${pattern.id}`)
    lines.push('')
    lines.push(`型: ${pattern.description}`)
    lines.push('')
    lines.push('```')
    lines.push(p.diagram)
    lines.push('```')
    lines.push('')
    lines.push(`- SFEN: \`${p.sfen}\``)
    lines.push(`- 指示文: ${p.instruction}`)
    lines.push(
      `- 正解（${p.moveTree.length}通り）: ${p.moveTree.map((seq) => `${describeMove(seq[0])} \`${seq.join(' ')}\``).join('、')}`,
    )
    lines.push(`- 解説: ${p.explanation}`)
    const rej = Object.entries(p.rejections)
    lines.push(
      `- 採用までの試行: ${p.attempts}回${rej.length > 0 ? `（不採用: ${rej.map(([r, n]) => `${r} ×${n}`).join('、')}）` : ''}`,
    )
    lines.push('')
  }
  return lines.join('\n')
}
