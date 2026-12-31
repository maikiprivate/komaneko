/**
 * 生成したコースの JSON を、前のもの（既定は origin/main の同じファイル）とくらべて、
 * 新しいレッスンと、前からあるレッスンに足した問題を Markdown の表で出す。
 *
 *   npx tsx scripts/lesson-autogen/diff-course.ts scripts/lesson-autogen/output/oute-tsumi-course.json
 *   npx tsx scripts/lesson-autogen/diff-course.ts <新しい.json> --base <前の.json か git の ref>
 *
 * 同じ名前の .md（生成の報告）があれば、そこから【応用】【実戦】を読む。
 * くらべ方は管理画面「駒塾の中身」の NEW の印と同じ（src/lib/lesson/compare.ts）。
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { lessonUsesHearts } from '@komaneko/shared'
import { type CompareProblem, compareCourse, readLessonExport } from '../../src/lib/lesson/compare'

const TYPE_LABEL: Record<string, string> = { slide: '説明', quiz: 'クイズ', move: '指す問題' }

/** 報告（.md）から、セクション/レッスン/ステップ番号 → 【応用】【実戦】 */
export function levelsFromReport(md: string): Map<string, string> {
  const out = new Map<string, string>()
  let section = ''
  let lesson = ''
  for (const line of md.split('\n')) {
    const s = /^## (.+)$/.exec(line)
    if (s) section = s[1].trim()
    const l = /^### (.+?)（\d+ステップ）/.exec(line)
    if (l) lesson = l[1].trim()
    const p = /^#### (\d+)\. .*?(【応用】|【実戦】)/.exec(line)
    if (p) out.set(`${section}/${lesson}/${p[1]}`, p[2])
  }
  return out
}

function describeStep(p: CompareProblem): string {
  const type = p.type ?? 'move'
  if (type === 'move') return p.instruction ?? ''
  const c = p.content as { title?: string; question?: string } | null
  return c?.title ?? c?.question ?? ''
}

function main() {
  const args = process.argv.slice(2).filter((a) => a !== '--')
  const file = args.find((a) => !a.startsWith('--'))
  if (!file) throw new Error('くらべる JSON を指定してください')
  const bi = args.indexOf('--base')
  const base = bi >= 0 ? args[bi + 1] : 'origin/main'
  const now = readLessonExport(JSON.parse(readFileSync(file, 'utf8')))
  const baseText = existsSync(base)
    ? readFileSync(base, 'utf8')
    : execFileSync(
        'git',
        ['show', `${base}:./${relative(process.cwd(), resolve(file)).replaceAll('\\', '/')}`],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
      )
  const before = readLessonExport(JSON.parse(baseText))
  if (!now || !before) throw new Error('lessonFullExport の形ではない')
  const mdPath = file.replace(/\.json$/, '.md')
  const levels = existsSync(mdPath) ? levelsFromReport(readFileSync(mdPath, 'utf8')) : new Map()

  for (const course of now) {
    const r = compareCourse(course, before)
    console.log(`## ${course.title}（くらべる相手: ${base}）\n`)
    if (!r.baselineFound) {
      console.log('くらべる相手に同じコースがない\n')
      continue
    }
    const sectionNo = new Map(course.sections.map((s, i) => [s.title, i + 1]))
    console.log(`新しいレッスン ${r.newLessonCount}・足したステップ ${r.addedStepCount}\n`)
    console.log('### 新しいレッスン\n')
    console.log('| セクション | 番号 | レッスン | ステップ | ハート |')
    console.log('|---|---|---|---|---|')
    for (const l of r.lessons.filter((x) => x.isNew)) {
      const hearts = lessonUsesHearts(l.lesson.problems, l.lesson.kind) ? '使う' : 'なし'
      console.log(
        `| ${l.sectionTitle} | ${sectionNo.get(l.sectionTitle)}-${l.number} | ${l.lesson.title} | ${l.lesson.problems.length} | ${hearts} |`,
      )
    }
    console.log('\n### 前からあるレッスンに足したステップ\n')
    console.log('| レッスン | 何問目 | 種類 | 段階 | 中身 |')
    console.log('|---|---|---|---|---|')
    for (const l of r.lessons.filter((x) => x.added.length > 0)) {
      for (const a of l.added) {
        const level = levels.get(`${l.sectionTitle}/${l.lesson.title}/${a.number}`) ?? '基本'
        console.log(
          `| ${sectionNo.get(l.sectionTitle)}-${l.number} ${l.lesson.title} | ${a.number} | ${TYPE_LABEL[a.problem.type ?? 'move']} | ${level} | ${describeStep(a.problem).replaceAll('|', '｜')} |`,
        )
      }
    }
    const removed = r.lessons.filter((l) => l.removedCount > 0)
    if (removed.length > 0 || r.removedLessons.length > 0) {
      console.log('\n### 消えたもの\n')
      for (const l of removed) console.log(`- ${l.lesson.title}: ステップ ${l.removedCount}`)
      for (const l of r.removedLessons) console.log(`- レッスン ${l.sectionTitle} / ${l.title}`)
    }
    console.log('')
  }
}

main()
