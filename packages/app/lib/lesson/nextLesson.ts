/**
 * レッスン結果の「次のレッスンへ」で開くレッスン
 *
 * 同じコース（章）の並びで、終えたレッスンのすぐ次。ユニット（セクション）の最後のレッスンなら、
 * 次のユニットの最初のレッスン（空のユニットは飛ばす）。コースの最後のレッスンなら null
 * （結果画面は「終了する」だけにして、駒塾の一覧に戻す。そこで「次の章へ」が出る）。
 */

import type { CourseDetailData, LessonSummary } from '../api/lesson'

export function findNextLesson(
  course: Pick<CourseDetailData, 'sections'>,
  lessonId: string,
): LessonSummary | null {
  const lessons = course.sections.flatMap((section) => section.lessons)
  const index = lessons.findIndex((lesson) => lesson.id === lessonId)
  if (index < 0) return null
  return lessons[index + 1] ?? null
}
