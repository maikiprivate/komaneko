/**
 * 章（コース）が終わったか と、次の章
 *
 * 駒塾で、章が終わったら固定フッターに「次の章へ」を出すために使う。
 * - skipped: 飛び級テストに合格した章（レッスンは完了の扱いではないが、章としては先へ進んでよい）
 * - cleared: レッスンをぜんぶクリアした章
 * 詳細: docs/designs/lesson-skip.md
 */

import type { CourseData } from '@/lib/api/lesson'

export type ChapterDone = 'skipped' | 'cleared'

/** 章が終わったか（終わっていなければ null）。ぜんぶクリアしていれば、飛び級より「クリア」を出す */
export function chapterDoneState(course: CourseData): ChapterDone | null {
  const { completedLessons, totalLessons } = course.progress
  if (totalLessons > 0 && completedLessons >= totalLessons) return 'cleared'
  if (course.skipUnlocked) return 'skipped'
  return null
}

/** 次の章（一覧の並びで次。最後の章なら null） */
export function nextChapter(courses: CourseData[], currentId: string): CourseData | null {
  const i = courses.findIndex((c) => c.id === currentId)
  return i >= 0 && i + 1 < courses.length ? courses[i + 1] : null
}

/** 章のバナーの進み具合の文（飛び級で合格した章は、レッスンの数を「クリア」で数える） */
export function chapterProgressText(course: CourseData): string {
  const { completedLessons, totalLessons } = course.progress
  return course.skipUnlocked
    ? `${completedLessons} / ${totalLessons} クリア`
    : `${completedLessons} / ${totalLessons} レッスン`
}
