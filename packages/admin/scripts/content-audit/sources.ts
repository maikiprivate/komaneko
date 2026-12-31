/**
 * 駒塾の問題の点検（content-audit）で読む問題データ
 *
 * - 入門 第1〜6章: このブランチの output/*.json（main と同じもの）
 * - 第7章「戦法」: まだ main にないので、ブランチ feature/course-senpo の JSON を git show で読む
 * - 飛び級テスト: このブランチ（feature/lesson-skip から作った）の output/skip-test.json
 *
 * 1問ごとに「どこにあるか」（章・ユニット・レッスン・ステップ）をつけて平らに並べる。
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export type Step = string | { move: string; instruction?: string }

export interface RawProblem {
  order: number
  sfen: string
  playerTurn: string
  moveTree: Step[][]
  instruction: string
  explanation?: string
  type?: 'board' | 'quiz' | 'slide'
  content?: Record<string, unknown>
  patternId?: string
}

/** 1ステップ（場所つき） */
export interface AuditItem {
  /** 例: 第3章「損をしない」 */
  chapter: string
  /** ユニット（セクション）。飛び級は「飛び級テスト」 */
  unit: string
  lesson: string
  /** レッスンの中の何ステップ目か（1 始まり。飛び級は問題の順） */
  step: number
  kind: 'board' | 'quiz' | 'slide'
  problem: RawProblem
}

const OUTPUT = join(import.meta.dirname, '../lesson-autogen/output')

interface Source {
  chapter: string
  file: string
  /** ファイルがこのブランチにないときに読む git の参照 */
  gitRef?: string
}

export const LESSON_SOURCES: Source[] = [
  { chapter: '第1章「駒とルール」', file: 'koma-rules-course.json' },
  { chapter: '第2章「王手と詰み」', file: 'oute-tsumi-course.json' },
  { chapter: '第3章「損をしない」', file: 'son-wo-shinai-course.json' },
  { chapter: '第4章「序盤と作戦」', file: 'joban-sakusen-course.json' },
  { chapter: '第5章「中盤の戦い方」', file: 'chuban-course.json' },
  { chapter: '第6章「終盤の勝ち方」', file: 'shuban-course.json' },
  {
    chapter: '第7章「戦法」',
    file: 'senpo-course.json',
    gitRef:
      'origin/feature/course-senpo:packages/admin/scripts/lesson-autogen/output/senpo-course.json',
  },
]

function readSource(src: Source): unknown {
  const path = join(OUTPUT, src.file)
  if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8'))
  if (!src.gitRef) throw new Error(`${src.file} がない`)
  return JSON.parse(
    execFileSync('git', ['show', src.gitRef], { encoding: 'utf8', maxBuffer: 64e6 }),
  )
}

interface LessonExport {
  items: {
    title: string
    sections: { title: string; lessons: { title: string; problems: RawProblem[] }[] }[]
  }[]
}

interface SkipExport {
  items: { courseTitle: string; problems: RawProblem[] }[]
}

export function loadLessonItems(): AuditItem[] {
  const out: AuditItem[] = []
  for (const src of LESSON_SOURCES) {
    const data = readSource(src) as LessonExport
    for (const course of data.items) {
      for (const section of course.sections) {
        for (const lesson of section.lessons) {
          for (const [i, p] of lesson.problems.entries()) {
            out.push({
              chapter: src.chapter,
              unit: section.title,
              lesson: lesson.title,
              step: i + 1,
              kind: p.type ?? 'board',
              problem: p,
            })
          }
        }
      }
    }
  }
  return out
}

export function loadSkipItems(): AuditItem[] {
  const data = JSON.parse(readFileSync(join(OUTPUT, 'skip-test.json'), 'utf8')) as SkipExport
  return data.items.flatMap((item) =>
    item.problems.map((p) => ({
      chapter: `飛び級テスト「${item.courseTitle}」`,
      unit: '飛び級テスト',
      lesson: p.patternId ?? '',
      step: p.order,
      kind: 'board' as const,
      problem: p,
    })),
  )
}

export const stepMove = (s: Step): string => (typeof s === 'string' ? s : s.move)
