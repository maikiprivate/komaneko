/**
 * 取り込みの差分を、画面に出すまとまり（コース・セクション・レッスン・詰将棋）にする
 */

import type { LessonDiffEntry, LessonImportDiff, TsumeshogiImportDiff } from '../../api/backup'

export interface DiffName {
  /** 名前（例: 歩の動き） */
  name: string
  /** どこのものか（例: 駒の動き › 歩） */
  where?: string
  /** 添え書き（例: 学習記録 3人・公開状態が変わる） */
  note?: string
  /** 目立たせる */
  warn?: boolean
}

export interface DiffGroup {
  title: string
  added: DiffName[]
  updated: DiffName[]
  deleted: DiffName[]
  /** 変わらない数 */
  unchangedCount: number
  /** すでにあるので取り込まない */
  skipped: DiffName[]
}

function lessonName(entry: LessonDiffEntry, level: 'course' | 'section' | 'lesson'): DiffName {
  if (level === 'course') return { name: entry.title }
  if (level === 'section') return { name: entry.title, where: entry.course }
  return { name: entry.title, where: [entry.course, entry.section].filter(Boolean).join(' › ') }
}

export function lessonDiffGroups(diff: LessonImportDiff): DiffGroup[] {
  return [
    {
      title: 'コース',
      added: diff.courses.added.map((e) => lessonName(e, 'course')),
      updated: diff.courses.updated.map((e) => lessonName(e, 'course')),
      deleted: [],
      unchangedCount: diff.courses.unchanged.length,
      skipped: diff.courses.skipped.map((e) => lessonName(e, 'course')),
    },
    {
      title: 'セクション',
      added: diff.sections.added.map((e) => lessonName(e, 'section')),
      updated: diff.sections.updated.map((e) => lessonName(e, 'section')),
      deleted: diff.sections.deleted.map((e) => lessonName(e, 'section')),
      unchangedCount: diff.sections.unchangedCount,
      skipped: [],
    },
    {
      title: 'レッスン',
      added: diff.lessons.added.map((e) =>
        e.restored
          ? {
              ...lessonName(e, 'lesson'),
              note: `前に消したレッスン。記録が戻る（${e.restoredLearnerCount ?? 0}人）`,
            }
          : lessonName(e, 'lesson'),
      ),
      updated: diff.lessons.updated.map((e) => lessonName(e, 'lesson')),
      deleted: diff.lessons.deleted.map((e) => ({
        ...lessonName(e, 'lesson'),
        note: `学習記録を持つ人 ${e.learnerCount}人（記録は残り、同じ内容を取り込めば戻る）`,
        warn: e.learnerCount > 0,
      })),
      unchangedCount: diff.lessons.unchangedCount,
      skipped: [],
    },
  ]
}

export function tsumeshogiDiffGroups(diff: TsumeshogiImportDiff): DiffGroup[] {
  return [
    {
      title: '詰将棋',
      added: diff.added.map((d) => ({ name: d.label })),
      updated: diff.updated.map((d) => ({
        name: d.label,
        note: `${d.changes.join('・')}が変わる`,
      })),
      deleted: diff.deleted.map((d) => ({ name: d.label })),
      unchangedCount: diff.unchangedCount,
      skipped: diff.skipped.map((d) => ({ name: d.label })),
    },
  ]
}

/** 何も変わらないか */
export function isEmptyDiff(groups: DiffGroup[]): boolean {
  return groups.every((g) => g.added.length + g.updated.length + g.deleted.length === 0)
}

/** 消えるものがあるか */
export function hasDeletions(groups: DiffGroup[]): boolean {
  return groups.some((g) => g.deleted.length > 0)
}
