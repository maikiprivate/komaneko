/**
 * 駒塾の「近日公開」（これから増やすコース）
 *
 * いまのコース（入門 第1〜7章）のあとに、まだないコースを「近日公開」として見せる。
 * 最後の章を終えた人が「もう何もない」と思わないようにするため。
 *
 * アプリに固定で置く（DB・API・管理画面は変えない）。
 * - 中身の名前はまだ決まっていないので、仮の名前（初級・中級）だけ出す
 * - 本物のコースは今までどおり published だけが API から届く。下書きのコースがここに混ざることはない
 * - 本物の初級コースを公開したら、ここから「初級」を消す
 * 詳細: docs/designs/lesson-coming-soon.md
 */

import type { CourseData } from '@/lib/api/lesson'

export interface ComingSoonCourse {
  key: string
  title: string
}

/** 近日公開のコース（並びの順）。中身の名前は出さない */
export const COMING_SOON_COURSES: readonly ComingSoonCourse[] = [
  { key: 'shokyu', title: '初級' },
  { key: 'chukyu', title: '中級' },
]

/** 近日公開の印 */
export const COMING_SOON_LABEL = '近日公開'

/** 近日公開のものを押したときの一言 */
export const COMING_SOON_MESSAGE = '準備中だにゃ。もうすぐ増えるにゃ'

/** 最後の章を終えたときの一言（次のコースは準備中） */
export const NEXT_COURSE_COMING_SOON = '次のコースは準備中だにゃ。もうすぐ増えるにゃ'

/**
 * 近日公開を見せるか: 本物の章の一覧の最後の章を見ているとき。
 * 近日公開のコースがないとき・章が1つもないときは出さない
 */
export function isLastChapter(courses: Pick<CourseData, 'id'>[], courseId: string): boolean {
  if (COMING_SOON_COURSES.length === 0 || courses.length === 0) return false
  return courses[courses.length - 1].id === courseId
}
