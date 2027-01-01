/**
 * 取り込みの差分（足す・変わる・消える）
 *
 * 取り込む前に「試しに取り込む（dry run）」で結果を見せるために使う。実際の取り込みでも同じ差分を返す。
 * ここは DB を読まない純粋な関数だけ（読むのは backup.service.ts）。
 */

import { Prisma } from '@prisma/client'

import type { CourseCreateInput, CourseOverwriteInput } from './backup.repository.js'
import type { TsumeshogiExportItem } from './backup.schema.js'

// =============================================================================
// 共通
// =============================================================================

/** キーの順番によらない JSON の文字列（DB の Json と取り込むファイルの中身をくらべる） */
export function stableStringify(value: unknown): string {
  if (value === Prisma.DbNull || value === Prisma.JsonNull || value === undefined) return 'null'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`
}

// =============================================================================
// 詰将棋
// =============================================================================

export interface TsumeshogiDiffItem {
  /** 表示名（例: 3手詰 第12問） */
  label: string
  moveCount: number
  problemNumber: number
}

export interface TsumeshogiChangedItem extends TsumeshogiDiffItem {
  /** 変わる項目（局面・手数・問題番号・公開状態） */
  changes: string[]
}

export interface TsumeshogiImportDiff {
  added: TsumeshogiDiffItem[]
  updated: TsumeshogiChangedItem[]
  /** 詰将棋の取り込みでは消えない（いつも空） */
  deleted: TsumeshogiDiffItem[]
  /** 同じものがすでにあり、上書きしても変わらない数 */
  unchangedCount: number
  /** すでにあるので取り込まない（スキップ）もの */
  skipped: TsumeshogiDiffItem[]
}

export function tsumeshogiLabel(item: { moveCount: number; problemNumber: number }): string {
  return `${item.moveCount}手詰 第${item.problemNumber}問`
}

/** 上書きで変わる項目 */
export function tsumeshogiChanges(
  existing: TsumeshogiExportItem,
  incoming: TsumeshogiExportItem,
): string[] {
  const changes: string[] = []
  if (existing.sfen !== incoming.sfen) changes.push('局面')
  if (existing.moveCount !== incoming.moveCount) changes.push('手数')
  if (existing.problemNumber !== incoming.problemNumber) changes.push('問題番号')
  if (existing.status !== incoming.status) changes.push('公開状態')
  // 正解手順・解説は、ファイルにあるときだけ上書きする（ないファイルでは変えない）
  if (
    incoming.solution !== undefined &&
    (existing.solution ?? []).join(' ') !== incoming.solution.join(' ')
  ) {
    changes.push('正解手順')
  }
  if (incoming.explanation !== undefined && (existing.explanation ?? '') !== incoming.explanation) {
    changes.push('解説')
  }
  return changes
}

// =============================================================================
// レッスン
// =============================================================================

/** 差分の1件（どのコースの、どのセクションの、何か） */
export interface LessonDiffEntry {
  course: string
  section?: string
  title: string
}

export interface DeletedLessonEntry extends LessonDiffEntry {
  /** このレッスンの学習記録を持つ人の数（記録は残り、同じ key で取り込めば戻る） */
  learnerCount: number
}

export interface AddedLessonEntry extends LessonDiffEntry {
  /** 消したレッスン（または同じコースの別の場所のレッスン）を、もとの ID で作り直す */
  restored?: boolean
  /** 作り直して記録が戻る人の数 */
  restoredLearnerCount?: number
}

export interface LessonImportDiff {
  courses: {
    added: LessonDiffEntry[]
    updated: LessonDiffEntry[]
    unchanged: LessonDiffEntry[]
    /** すでにあるので取り込まない（スキップ） */
    skipped: LessonDiffEntry[]
  }
  sections: {
    added: LessonDiffEntry[]
    updated: LessonDiffEntry[]
    deleted: LessonDiffEntry[]
    unchangedCount: number
  }
  lessons: {
    added: AddedLessonEntry[]
    updated: LessonDiffEntry[]
    deleted: DeletedLessonEntry[]
    unchangedCount: number
  }
  /** 消えるレッスンのどれかに学習記録を持つ人の数（同じ人は1人と数える） */
  deletedLessonLearnerCount: number
}

export function emptyLessonDiff(): LessonImportDiff {
  return {
    courses: { added: [], updated: [], unchanged: [], skipped: [] },
    sections: { added: [], updated: [], deleted: [], unchangedCount: 0 },
    lessons: { added: [], updated: [], deleted: [], unchangedCount: 0 },
    deletedLessonLearnerCount: 0,
  }
}

/** 上書きの前の、いまのコースの中身（くらべるのに使う） */
export interface CourseForDiff {
  id: string
  title: string
  description: string
  status: string
  sections: {
    id: string
    order: number
    title: string
    lessons: {
      id: string
      order: number
      title: string
      kind: string
      heartCost: number | null
      problems: {
        order: number
        sfen: string
        playerTurn: string
        moveTree: unknown
        instruction: string
        explanation: string
        type: string
        content: unknown
      }[]
    }[]
  }[]
}

type ProblemLike = CourseForDiff['sections'][number]['lessons'][number]['problems'][number]

function problemsFingerprint(problems: ProblemLike[]): string {
  return stableStringify(
    [...problems]
      .sort((a, b) => a.order - b.order)
      .map((p) => ({
        order: p.order,
        sfen: p.sfen,
        playerTurn: p.playerTurn,
        moveTree: p.moveTree,
        instruction: p.instruction,
        explanation: p.explanation,
        type: p.type,
        content: p.content,
      })),
  )
}

/** 足すレッスンの1件（もとの ID で作り直すなら、記録が戻る人数も） */
function addedLessonEntry(
  entry: LessonDiffEntry,
  restoreId: string | undefined,
  learnersByLesson: Map<string, Set<string>>,
): AddedLessonEntry {
  if (!restoreId) return entry
  return {
    ...entry,
    restored: true,
    restoredLearnerCount: learnersByLesson.get(restoreId)?.size ?? 0,
  }
}

/** 新しく作るコース: 中のセクション・レッスンはすべて「足す」 */
export function addCourseToDiff(
  diff: LessonImportDiff,
  input: CourseCreateInput,
  learnersByLesson: Map<string, Set<string>> = new Map(),
): void {
  diff.courses.added.push({ course: input.title, title: input.title })
  for (const section of input.sections) {
    diff.sections.added.push({ course: input.title, title: section.title })
    for (const lesson of section.lessons) {
      diff.lessons.added.push(
        addedLessonEntry(
          { course: input.title, section: section.title, title: lesson.title },
          lesson.restoreId,
          learnersByLesson,
        ),
      )
    }
  }
}

/**
 * 上書きするコースの差分を足す
 *
 * @param existing いまの中身
 * @param plan 上書きの計画（BackupService.planCourseOverwrite）
 * @param learnersByLesson レッスンごとの学習記録を持つ人（消えるレッスンの人数を出す）
 * @returns 消えるレッスンの ID（人数をまとめて数えるため）
 */
export function addOverwriteToDiff(
  diff: LessonImportDiff,
  existing: CourseForDiff,
  plan: CourseOverwriteInput,
  learnersByLesson: Map<string, Set<string>>,
): string[] {
  const courseName = plan.title
  const before = {
    sections:
      diff.sections.added.length + diff.sections.updated.length + diff.sections.deleted.length,
    lessons: diff.lessons.added.length + diff.lessons.updated.length + diff.lessons.deleted.length,
  }
  const existingSections = new Map(existing.sections.map((s) => [s.id, s]))
  const existingLessons = new Map(
    existing.sections.flatMap((s) => s.lessons.map((l) => [l.id, { ...l, section: s.title }])),
  )

  for (const section of plan.sections) {
    const current = section.existingId ? existingSections.get(section.existingId) : undefined
    if (!current) {
      diff.sections.added.push({ course: courseName, title: section.title })
    } else if (current.title !== section.title || current.order !== section.order) {
      diff.sections.updated.push({ course: courseName, title: section.title })
    } else {
      diff.sections.unchangedCount++
    }

    for (const lesson of section.lessons) {
      const entry = { course: courseName, section: section.title, title: lesson.title }
      const currentLesson = lesson.existingId ? existingLessons.get(lesson.existingId) : undefined
      if (!currentLesson) {
        diff.lessons.added.push(addedLessonEntry(entry, lesson.restoreId, learnersByLesson))
        continue
      }
      const changed =
        currentLesson.title !== lesson.title ||
        currentLesson.order !== lesson.order ||
        currentLesson.kind !== lesson.kind ||
        currentLesson.heartCost !== lesson.heartCost ||
        currentLesson.section !== section.title ||
        problemsFingerprint(currentLesson.problems) !== problemsFingerprint(lesson.problems)
      if (changed) {
        diff.lessons.updated.push(entry)
      } else {
        diff.lessons.unchangedCount++
      }
    }
  }

  // 消えるもの: ファイルにないセクション（中のレッスンも）と、ファイルにないレッスン
  // 同じコースの中で動かすだけのレッスン（もとの ID で作り直す）は「消える」に数えない
  const movedIds = new Set(plan.restoreIds)
  const deletedLessonIds: string[] = []
  const pushDeletedLesson = (lessonId: string) => {
    const lesson = existingLessons.get(lessonId)
    if (!lesson || movedIds.has(lessonId)) return
    deletedLessonIds.push(lessonId)
    diff.lessons.deleted.push({
      course: courseName,
      section: lesson.section,
      title: lesson.title,
      learnerCount: learnersByLesson.get(lessonId)?.size ?? 0,
    })
  }
  for (const sectionId of plan.deleteSectionIds) {
    const section = existingSections.get(sectionId)
    if (!section) continue
    diff.sections.deleted.push({ course: courseName, title: section.title })
    for (const lesson of section.lessons) pushDeletedLesson(lesson.id)
  }
  for (const lessonId of plan.deleteLessonIds) pushDeletedLesson(lessonId)

  const childrenChanged =
    diff.sections.added.length + diff.sections.updated.length + diff.sections.deleted.length !==
      before.sections ||
    diff.lessons.added.length + diff.lessons.updated.length + diff.lessons.deleted.length !==
      before.lessons
  const courseChanged =
    existing.title !== plan.title ||
    existing.description !== plan.description ||
    existing.status !== plan.status
  const courseEntry = { course: courseName, title: courseName }
  if (courseChanged || childrenChanged) {
    diff.courses.updated.push(courseEntry)
  } else {
    diff.courses.unchanged.push(courseEntry)
  }
  return deletedLessonIds
}

/** 消えるレッスンのどれかに学習記録を持つ人の数（同じ人は1人） */
export function countDistinctLearners(
  lessonIds: string[],
  learnersByLesson: Map<string, Set<string>>,
): number {
  const users = new Set<string>()
  for (const id of lessonIds) {
    for (const user of learnersByLesson.get(id) ?? []) users.add(user)
  }
  return users.size
}
