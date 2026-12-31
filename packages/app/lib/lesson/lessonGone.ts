/**
 * レッスンがなくなったとき（管理画面で消された・取り込み直しで入れ替わった）の扱い
 *
 * レッスンを開くとき（GET /api/lesson/lessons/:id）と、終えたときの記録（POST /api/lesson/record）で
 * 404（LESSON_NOT_FOUND / COURSE_NOT_FOUND）が返ったら、止まったように見せずに
 * 「このレッスンはなくなりました」と出して、駒塾の一覧に戻す。
 */


export const LESSON_GONE_TITLE = 'このレッスンはなくなりました'
export const LESSON_GONE_MESSAGE =
  'レッスンが入れ替わったか、なくなったみたいにゃ。一覧からえらびなおしてにゃ。'

/** 戻り先（駒塾の一覧） */
export function lessonListPath(courseId: string | undefined): string {
  return courseId ? `/(tabs)/lesson?courseId=${courseId}` : '/(tabs)/lesson'
}

/** レッスン（またはコース）がもうないことを示すエラーか */
export function isLessonGoneError(error: unknown): boolean {
  // ApiError（lib/api/client.ts）の code を見る。client は読み込むと設定まで読むので、形だけで判定する
  if (!(error instanceof Error) || !('code' in error)) return false
  const code = (error as { code?: unknown }).code
  return code === 'LESSON_NOT_FOUND' || code === 'COURSE_NOT_FOUND'
}
