/**
 * ご意見サービス（ビジネスロジック）
 *
 * - 設定画面から（general）とレッスンのあと（lesson）の2種類
 * - lesson はレッスンが今あることを確かめ、送られたときのレッスン名を一緒に保存する
 * - 送りすぎを防ぐため、1人が1時間に送れる数に上限を置く
 * - 一覧は管理者だけが読む（認可はルーターで確かめる）
 */

import type { FeedbackRating } from '@komaneko/shared'

import { AppError } from '../../shared/errors/AppError.js'
import type {
  FeedbackLessonSummary,
  FeedbackRepository,
  FeedbackWithUser,
} from './feedback.repository.js'
import {
  FEEDBACK_EDITABLE_MS,
  FEEDBACK_HOURLY_LIMIT,
  type ListFeedbackQuery,
  type SubmitFeedbackInput,
  type UpdateFeedbackInput,
} from './feedback.schema.js'

const HOUR_MS = 60 * 60 * 1000

/** 送信結果 */
export interface SubmitFeedbackResult {
  id: string
  createdAt: Date
}

/** 一覧の結果 */
export interface FeedbackListResult {
  items: FeedbackWithUser[]
  total: number
  limit: number
  offset: number
  hasMore: boolean
}

export class FeedbackService {
  constructor(
    private repository: FeedbackRepository,
    private now: () => Date = () => new Date(),
  ) {}

  /**
   * ご意見を保存する
   * @throws AppError FEEDBACK_RATE_LIMITED（送りすぎ）、LESSON_NOT_FOUND（レッスンがない）
   */
  async submit(userId: string, input: SubmitFeedbackInput): Promise<SubmitFeedbackResult> {
    const since = new Date(this.now().getTime() - HOUR_MS)
    const recentCount = await this.repository.countByUserSince(userId, since)
    if (recentCount >= FEEDBACK_HOURLY_LIMIT) {
      throw new AppError('FEEDBACK_RATE_LIMITED')
    }

    let lessonId: string | null = null
    let lessonTitle: string | null = null
    let rating: FeedbackRating | null = null
    if (input.kind === 'lesson') {
      lessonTitle = await this.repository.findLessonTitle(input.lessonId)
      if (lessonTitle === null) {
        throw new AppError('LESSON_NOT_FOUND')
      }
      lessonId = input.lessonId
      rating = input.rating
    }

    const feedback = await this.repository.create({
      userId,
      kind: input.kind,
      rating,
      lessonId,
      lessonTitle,
      message: input.message,
      appVersion: input.appVersion ?? null,
      platform: input.platform ?? null,
    })
    return { id: feedback.id, createdAt: feedback.createdAt }
  }

  /**
   * 送ったご意見に書き足す（評価の付け直し・ひとこと）
   * - 本人のご意見だけ。ほかの人のものは「ない」と同じに扱う
   * - 評価はレッスンのあとのご意見だけ
   * - 送ってから1時間まで
   * @throws AppError FEEDBACK_NOT_FOUND、FEEDBACK_EDIT_EXPIRED、INVALID_INPUT
   */
  async update(
    userId: string,
    id: string,
    input: UpdateFeedbackInput,
  ): Promise<SubmitFeedbackResult> {
    const feedback = await this.repository.findById(id)
    if (!feedback || feedback.userId !== userId) {
      throw new AppError('FEEDBACK_NOT_FOUND')
    }
    if (this.now().getTime() - feedback.createdAt.getTime() > FEEDBACK_EDITABLE_MS) {
      throw new AppError('FEEDBACK_EDIT_EXPIRED')
    }
    if (input.rating !== undefined && feedback.kind !== 'lesson') {
      throw new AppError('INVALID_INPUT', {
        errors: { rating: ['評価はレッスンのご意見だけです'] },
      })
    }
    if (feedback.kind === 'general' && input.message === '') {
      throw new AppError('INVALID_INPUT', { errors: { message: ['本文を入力してください'] } })
    }

    const updated = await this.repository.update(id, {
      ...(input.rating !== undefined && { rating: input.rating }),
      ...(input.message !== undefined && { message: input.message }),
    })
    return { id: updated.id, createdAt: updated.createdAt }
  }

  /**
   * 一覧（新しい順。種類・評価・レッスンで絞り込める）
   */
  async list(query: ListFeedbackQuery): Promise<FeedbackListResult> {
    const { limit, offset, ...filter } = query
    const { items, total } = await this.repository.findMany(filter, { limit, offset })
    return { items, total, limit, offset, hasMore: offset + items.length < total }
  }

  /** ご意見のあったレッスン（絞り込みの選択肢） */
  async listLessons(): Promise<FeedbackLessonSummary[]> {
    return this.repository.findLessons()
  }
}
