/**
 * コースを「くらべる相手」（前のコース。lessonFullExport の JSON）とくらべて、新しいものを見つける
 *
 * - 新しいレッスン: くらべる相手に同じレッスンがない（key、なければセクション名＋レッスン名でさがす）
 * - 足したステップ: 前からあるレッスンの中で、くらべる相手のそのレッスンにない中身のステップ
 *   （中身 = 種類・局面・指示文・正解の手順・スライドやクイズの中身。解説の文と順番は見ない）
 *
 * 管理画面「駒塾の中身」の NEW の印と、scripts/lesson-autogen/diff-course.ts の一覧に使う。副作用なし。
 */

import { normalizeMoveTree } from '@komaneko/shared'

/** くらべるのに使うステップの形（API の問題と、取り込みファイルの問題のどちらでもよい） */
export interface CompareProblem {
  id?: string
  type?: string
  sfen?: string
  playerTurn?: string
  instruction?: string
  /** 解説の文（くらべない） */
  explanation?: string
  moveTree?: unknown
  content?: unknown
}

export interface CompareLesson {
  id?: string
  key?: string | null
  title: string
  kind?: string
  problems: CompareProblem[]
}

export interface CompareSection {
  key?: string | null
  title: string
  lessons: CompareLesson[]
}

export interface CompareCourse {
  key?: string | null
  title: string
  sections: CompareSection[]
}

/**
 * キーの順をそろえた JSON（DB の jsonb はキーの順を変えるので）。undefined のキーは落とす。
 * omit のキーは、どの深さでも落とす
 */
function canonicalJson(value: unknown, omit: ReadonlySet<string> = new Set()): string {
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v, omit)).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([k, v]) => v !== undefined && !omit.has(k))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v, omit)}`).join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

/** クイズの解説の文はくらべない */
const OMIT_IN_CONTENT = new Set(['explanation'])

/** ステップの中身の目印（同じ中身なら同じ文字列） */
export function problemSignature(p: CompareProblem): string {
  const type = p.type ?? 'move'
  if (type === 'move') {
    return canonicalJson([
      type,
      p.sfen ?? '',
      p.playerTurn ?? 'black',
      p.instruction ?? '',
      normalizeMoveTree(p.moveTree ?? []),
    ])
  }
  return canonicalJson([type, p.content ?? null], OMIT_IN_CONTENT)
}

/** 足したステップ（何番目か。1 から） */
export interface AddedStep {
  /** レッスンの中の何番目か（1 から） */
  number: number
  problem: CompareProblem
}

export interface LessonComparison {
  sectionTitle: string
  /** セクションの中の何番目か（1 から） */
  number: number
  lesson: CompareLesson
  /** くらべる相手にないレッスン */
  isNew: boolean
  /** 前からあるレッスンに足したステップ（新しいレッスンでは空） */
  added: AddedStep[]
  /** 前からあるレッスンから消えたステップの数 */
  removedCount: number
}

export interface CourseComparison {
  /** くらべる相手に同じコースがあったか（なければ全部を新しいとはしない） */
  baselineFound: boolean
  lessons: LessonComparison[]
  /** くらべる相手にあって、いまのコースにないレッスン */
  removedLessons: { sectionTitle: string; title: string }[]
  newLessonCount: number
  addedStepCount: number
}

const titleKey = (sectionTitle: string, lessonTitle: string) =>
  `${sectionTitle}\u0000${lessonTitle}`

/** くらべる相手の中から同じコースをさがす（key、なければ名前） */
export function findBaselineCourse<C extends CompareCourse>(
  course: CompareCourse,
  baseline: readonly C[],
): C | null {
  if (course.key) {
    const byKey = baseline.find((c) => c.key === course.key)
    if (byKey) return byKey
  }
  return baseline.find((c) => c.title === course.title) ?? null
}

/** コースをくらべる相手とくらべる */
export function compareCourse(
  course: CompareCourse,
  baseline: readonly CompareCourse[],
): CourseComparison {
  const base = findBaselineCourse(course, baseline)
  const baseByKey = new Map<string, { section: CompareSection; lesson: CompareLesson }>()
  const baseByTitle = new Map<string, { section: CompareSection; lesson: CompareLesson }>()
  for (const section of base?.sections ?? []) {
    for (const lesson of section.lessons) {
      if (lesson.key) baseByKey.set(lesson.key, { section, lesson })
      baseByTitle.set(titleKey(section.title, lesson.title), { section, lesson })
    }
  }

  const matched = new Set<CompareLesson>()
  const lessons: LessonComparison[] = []
  for (const section of course.sections) {
    section.lessons.forEach((lesson, li) => {
      const hit =
        (lesson.key ? baseByKey.get(lesson.key) : undefined) ??
        baseByTitle.get(titleKey(section.title, lesson.title))
      const entry: LessonComparison = {
        sectionTitle: section.title,
        number: li + 1,
        lesson,
        isNew: false,
        added: [],
        removedCount: 0,
      }
      if (!base) {
        lessons.push(entry)
        return
      }
      if (!hit) {
        lessons.push({ ...entry, isNew: true })
        return
      }
      matched.add(hit.lesson)
      // 同じ中身のステップが何回あるか（同じ中身が2つあるレッスンもある）
      const left = new Map<string, number>()
      for (const p of hit.lesson.problems) {
        const s = problemSignature(p)
        left.set(s, (left.get(s) ?? 0) + 1)
      }
      lesson.problems.forEach((p, pi) => {
        const s = problemSignature(p)
        const n = left.get(s) ?? 0
        if (n > 0) left.set(s, n - 1)
        else entry.added.push({ number: pi + 1, problem: p })
      })
      entry.removedCount = [...left.values()].reduce((a, b) => a + b, 0)
      lessons.push(entry)
    })
  }

  const removedLessons = (base?.sections ?? []).flatMap((section) =>
    section.lessons
      .filter((l) => !matched.has(l))
      .map((l) => ({ sectionTitle: section.title, title: l.title })),
  )

  return {
    baselineFound: base !== null,
    lessons,
    removedLessons,
    newLessonCount: lessons.filter((l) => l.isNew).length,
    addedStepCount: lessons.reduce((n, l) => n + l.added.length, 0),
  }
}

/** lessonFullExport の JSON（{ items: [...] }）からコースの一覧を読む。形が違えば null */
export function readLessonExport(data: unknown): CompareCourse[] | null {
  const items = (data as { items?: unknown } | null)?.items
  if (!Array.isArray(items)) return null
  const ok = items.every(
    (c) =>
      c &&
      typeof c.title === 'string' &&
      Array.isArray(c.sections) &&
      c.sections.every(
        (s: CompareSection) =>
          s &&
          typeof s.title === 'string' &&
          Array.isArray(s.lessons) &&
          s.lessons.every((l) => l && typeof l.title === 'string' && Array.isArray(l.problems)),
      ),
  )
  return ok ? (items as CompareCourse[]) : null
}
