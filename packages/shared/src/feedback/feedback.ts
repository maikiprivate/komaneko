/**
 * ご意見（ユーザーからのフィードバック）の決まりごと
 *
 * API・アプリ・管理画面で同じ値を使う。
 * - general: 設定画面の「ご意見・ご要望を送る」から（本文が必須）
 * - lesson: レッスンの終わりの画面から（評価が必須。ひとことは任意）
 */

/** ご意見の種類 */
export const FEEDBACK_KINDS = ['general', 'lesson'] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]

/** レッスンの評価 */
export const FEEDBACK_RATINGS = ['good', 'confusing'] as const
export type FeedbackRating = (typeof FEEDBACK_RATINGS)[number]

/** 本文の長さの上限（文字数） */
export const FEEDBACK_MESSAGE_MAX_LENGTH = 1000

/** 種類の表示名 */
export const FEEDBACK_KIND_LABELS: Record<FeedbackKind, string> = {
  general: '設定画面から',
  lesson: 'レッスンのあと',
}

/** 評価の表示名 */
export const FEEDBACK_RATING_LABELS: Record<FeedbackRating, string> = {
  good: 'よかった',
  confusing: 'わかりにくかった',
}

export function isFeedbackKind(value: unknown): value is FeedbackKind {
  return typeof value === 'string' && (FEEDBACK_KINDS as readonly string[]).includes(value)
}

export function isFeedbackRating(value: unknown): value is FeedbackRating {
  return typeof value === 'string' && (FEEDBACK_RATINGS as readonly string[]).includes(value)
}

/** 本文の文字数（サロゲートペアの絵文字も1文字と数える） */
export function countFeedbackChars(message: string): number {
  return Array.from(message).length
}

/** 本文の確かめた結果 */
export type FeedbackMessageCheck =
  | { ok: true; message: string }
  | { ok: false; reason: 'empty' | 'too_long' }

/**
 * 本文を確かめる（前後の空白を落としてから数える）
 * @param required 空を許さないとき true（設定画面からのご意見）
 */
export function checkFeedbackMessage(message: string, required: boolean): FeedbackMessageCheck {
  const trimmed = message.trim()
  if (required && trimmed.length === 0) return { ok: false, reason: 'empty' }
  if (countFeedbackChars(trimmed) > FEEDBACK_MESSAGE_MAX_LENGTH) {
    return { ok: false, reason: 'too_long' }
  }
  return { ok: true, message: trimmed }
}
