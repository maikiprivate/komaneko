/**
 * コース（章）の公開状態
 *
 * - draft: 下書き（アプリに出さない）
 * - published: 公開中（アプリに出す）
 * - archived: アーカイブ（もう使わない。アプリでは下書きと同じく出さない。飛び級の対象にもしない）
 *
 * アプリに出すのは published だけ。管理画面・管理者 API・バックアップの形式は3つとも受け付ける。
 */
export const COURSE_STATUSES = ['draft', 'published', 'archived'] as const
export type CourseStatus = (typeof COURSE_STATUSES)[number]

/** コースの公開状態か */
export function isCourseStatus(value: unknown): value is CourseStatus {
  return typeof value === 'string' && (COURSE_STATUSES as readonly string[]).includes(value)
}

/** アプリ（利用者）に出すコースか。published だけ（draft・archived・知らない値は出さない） */
export function isCourseVisibleToUsers(status: unknown): boolean {
  return status === 'published'
}
