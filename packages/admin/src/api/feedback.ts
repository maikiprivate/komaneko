/**
 * ご意見 管理APIクライアント
 */

import type { FeedbackKind, FeedbackRating } from '@komaneko/shared'

import { apiRequest, apiRequestJson } from './client'

/** ご意見の1件 */
export interface FeedbackItem {
  id: string
  kind: FeedbackKind
  rating: FeedbackRating | null
  lessonId: string | null
  lessonTitle: string | null
  message: string
  appVersion: string | null
  platform: string | null
  createdAt: string
  user: { id: string; username: string | null; email: string | null }
}

/** 無限スクロール形式のページ情報 */
export interface FeedbackPagination {
  total: number
  limit: number
  offset: number
  hasMore: boolean
}

/** 絞り込み */
export interface FeedbackFilter {
  kind?: FeedbackKind
  rating?: FeedbackRating
  lessonId?: string
}

/** ご意見のあったレッスン */
export interface FeedbackLessonOption {
  lessonId: string
  lessonTitle: string | null
  /** 「コース / セクション」（消えたレッスンは null） */
  location: string | null
  count: number
}

/** 一覧のクエリ文字列を作る（空の絞り込みは付けない） */
export function buildFeedbackQuery(
  filter: FeedbackFilter,
  page: { limit: number; offset: number },
): string {
  const params = new URLSearchParams()
  if (filter.kind) params.set('kind', filter.kind)
  if (filter.rating) params.set('rating', filter.rating)
  if (filter.lessonId) params.set('lessonId', filter.lessonId)
  params.set('limit', String(page.limit))
  params.set('offset', String(page.offset))
  return params.toString()
}

/** ご意見の一覧（新しい順） */
export async function getFeedbacks(
  filter: FeedbackFilter,
  page: { limit: number; offset: number },
): Promise<{ data: FeedbackItem[]; pagination: FeedbackPagination }> {
  return apiRequestJson(`/api/admin/feedback?${buildFeedbackQuery(filter, page)}`)
}

/** ご意見のあったレッスン（絞り込みの選択肢） */
export async function getFeedbackLessons(): Promise<FeedbackLessonOption[]> {
  return apiRequest<FeedbackLessonOption[]>('/api/admin/feedback/lessons')
}
