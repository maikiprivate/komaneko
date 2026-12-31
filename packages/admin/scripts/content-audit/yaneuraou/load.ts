/**
 * やねうら王で確かめる盤の問題を集める
 *
 * - main の入門 第1〜7章と飛び級テスト（sources.ts と同じもの）
 * - origin/feature/lesson-volume-ch2 の第2章で、main にない問題（足した問題）
 */

import { execFileSync } from 'node:child_process'
import { type AuditItem, type RawProblem, loadLessonItems, loadSkipItems } from '../sources'

export interface CheckItem extends AuditItem {
  /** 何で点検するかの一意な番号 */
  id: string
  /** main / ch2 */
  origin: 'main' | 'ch2'
}

const CH2_REF =
  'origin/feature/lesson-volume-ch2:packages/admin/scripts/lesson-autogen/output/oute-tsumi-course.json'

const keyOf = (p: RawProblem) => `${p.sfen}|${JSON.stringify(p.moveTree)}`

interface LessonExport {
  items: {
    sections: { title: string; lessons: { title: string; problems: RawProblem[] }[] }[]
  }[]
}

export function loadAll(): CheckItem[] {
  const isBoard = (x: AuditItem) => x.kind === 'board' && x.problem.moveTree.length > 0
  const main = [...loadLessonItems(), ...loadSkipItems()].filter(isBoard)
  const out: CheckItem[] = main.map((x, i) => ({ ...x, id: `m${i}`, origin: 'main' }))
  const known = new Set(
    main.filter((x) => x.chapter.startsWith('第2章')).map((x) => keyOf(x.problem)),
  )
  const data = JSON.parse(
    execFileSync('git', ['show', CH2_REF], { encoding: 'utf8', maxBuffer: 64e6 }),
  ) as LessonExport
  let n = 0
  for (const course of data.items)
    for (const section of course.sections)
      for (const lesson of section.lessons)
        for (const [i, p] of lesson.problems.entries()) {
          const item: AuditItem = {
            chapter: '第2章「王手と詰み」（ch2 ブランチ）',
            unit: section.title,
            lesson: lesson.title,
            step: i + 1,
            kind: p.type ?? 'board',
            problem: p,
          }
          if (!isBoard(item) || known.has(keyOf(p))) continue
          out.push({ ...item, id: `c${n++}`, origin: 'ch2' })
        }
  return out
}
