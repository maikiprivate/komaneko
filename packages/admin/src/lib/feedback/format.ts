/**
 * ご意見一覧の表示の決まり
 */

import {
  FEEDBACK_KIND_LABELS,
  FEEDBACK_RATING_LABELS,
  type FeedbackKind,
  type FeedbackRating,
  isFeedbackKind,
  isFeedbackRating,
} from '@komaneko/shared'

export function kindLabel(kind: string): string {
  return isFeedbackKind(kind) ? FEEDBACK_KIND_LABELS[kind] : kind
}

export function ratingLabel(rating: string | null): string {
  if (rating === null) return '—'
  return isFeedbackRating(rating) ? FEEDBACK_RATING_LABELS[rating] : rating
}

/** 日時を日本時間で「2026/12/29 23:05」の形にする */
export function formatFeedbackDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const parts = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}/${get('month')}/${get('day')} ${get('hour')}:${get('minute')}`
}

/** 送った人の表示（ユーザー名 → メール → ID の先頭） */
export function userLabel(user: { id: string; username: string | null; email: string | null }) {
  return user.username || user.email || `${user.id.slice(0, 8)}…`
}

/** URL のクエリから絞り込みを読む（知らない値は捨てる） */
export function parseFeedbackFilter(params: URLSearchParams): {
  kind?: FeedbackKind
  rating?: FeedbackRating
  lessonId?: string
} {
  const kind = params.get('kind')
  const rating = params.get('rating')
  const lessonId = params.get('lessonId')
  return {
    ...(isFeedbackKind(kind) && { kind }),
    ...(isFeedbackRating(rating) && { rating }),
    ...(lessonId && { lessonId }),
  }
}

/** レッスンの絞り込みの選択肢の表示（同じ名前のレッスンを見分けられるように場所も出す） */
export function lessonOptionLabel(option: {
  lessonTitle: string | null
  location: string | null
  count: number
}): string {
  const title = option.lessonTitle ?? '（名前のないレッスン）'
  const where = option.location ? `　${option.location}` : '　（今はないレッスン）'
  return `${title}（${option.count}）${where}`
}
