/**
 * ホームの「つづきから」に出すレッスンを決める
 *
 * レッスンは前のレッスンを終えないと進めない（進捗ロック）ので、
 * 「順番で最初の未完了のレッスン」がつぎにやるレッスンになる。
 */

import type { CourseData, CourseDetailData } from '../api/lesson'
import type { PieceType } from '../shogi/types'

export interface ContinueLesson {
  courseId: string
  courseTitle: string
  /** セクションの番号（1始まり） */
  sectionNumber: number
  sectionTitle: string
  lessonId: string
  lessonTitle: string
  /** そのセクションで終えたレッスンの数 */
  sectionCompletedLessons: number
  /** そのセクションのレッスンの数 */
  sectionTotalLessons: number
}

const isUnfinished = (course: CourseData) =>
  course.sections.some((section) => section.lessons.length > 0) &&
  course.progress.progressPercent < 100

/**
 * コース一覧から、つづきをやるコースを選ぶ
 * 駒塾で選んだコース（preferredId）が終わっていなければそれ、なければ終わっていない最初のコース。
 * 飛び級で開いたコースは、ほかに終わっていないコースがあれば後回しにする（飛び級した人は先の章から始める）
 */
export function pickCourseToContinue(
  courses: CourseData[],
  preferredId: string | null = null,
): CourseData | null {
  const preferred = courses.find((course) => course.id === preferredId)
  if (preferred && isUnfinished(preferred)) return preferred
  return (
    courses.find((course) => isUnfinished(course) && !course.skipUnlocked) ??
    courses.find(isUnfinished) ??
    null
  )
}

/** コース詳細（completedLessonIds 付き）から、つぎにやるレッスンを探す */
export function findContinueLesson(course: CourseDetailData): ContinueLesson | null {
  const completed = new Set(course.completedLessonIds)

  for (const [sectionIndex, section] of course.sections.entries()) {
    const next = section.lessons.find((lesson) => !completed.has(lesson.id))
    if (!next) continue
    return {
      courseId: course.id,
      courseTitle: course.title,
      sectionNumber: sectionIndex + 1,
      sectionTitle: section.title,
      lessonId: next.id,
      lessonTitle: next.title,
      sectionCompletedLessons: section.lessons.filter((lesson) => completed.has(lesson.id)).length,
      sectionTotalLessons: section.lessons.length,
    }
  }
  return null
}

/**
 * レッスンの題から、アイコンに出す駒を決める
 * 「桂馬」の馬、「竜王」の王のように別の駒の字を含む名前があるので、確かめる順番が大事
 */
const TITLE_PIECE_RULES: [RegExp, PieceType][] = [
  [/と金/, 'to'],
  [/成香/, 'narikyo'],
  [/成桂/, 'narikei'],
  [/成銀/, 'narigin'],
  [/[龍竜]/, 'ryu'],
  [/桂/, 'kei'],
  [/馬/, 'uma'],
  [/歩/, 'fu'],
  [/香/, 'kyo'],
  [/銀/, 'gin'],
  [/金/, 'kin'],
  [/角/, 'kaku'],
  [/飛/, 'hi'],
  [/[玉王]/, 'ou'],
]

export function pieceTypeForLessonTitle(title: string): PieceType | null {
  for (const [pattern, piece] of TITLE_PIECE_RULES) {
    if (pattern.test(title)) return piece
  }
  return null
}
