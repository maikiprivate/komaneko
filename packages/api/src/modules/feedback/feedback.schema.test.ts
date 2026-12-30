/**
 * ご意見スキーマのテスト
 */

import { FEEDBACK_MESSAGE_MAX_LENGTH } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'

import {
  listFeedbackQuerySchema,
  submitFeedbackSchema,
  updateFeedbackSchema,
} from './feedback.schema.js'

describe('submitFeedbackSchema', () => {
  it('設定画面からは本文が必須（空白だけは不可）', () => {
    expect(submitFeedbackSchema.safeParse({ kind: 'general', message: '  ' }).success).toBe(false)
    expect(submitFeedbackSchema.safeParse({ kind: 'general' }).success).toBe(false)
  })

  it('本文の前後の空白を落とす', () => {
    const result = submitFeedbackSchema.parse({ kind: 'general', message: ' よい \n' })
    expect(result.message).toBe('よい')
  })

  it('本文は上限まで', () => {
    const max = 'あ'.repeat(FEEDBACK_MESSAGE_MAX_LENGTH)
    expect(submitFeedbackSchema.safeParse({ kind: 'general', message: max }).success).toBe(true)
    expect(submitFeedbackSchema.safeParse({ kind: 'general', message: `${max}あ` }).success).toBe(
      false,
    )
  })

  it('レッスンのあとは評価とレッスンIDが必須。ひとことは省ける', () => {
    const result = submitFeedbackSchema.parse({ kind: 'lesson', lessonId: 'l-1', rating: 'good' })
    expect(result).toMatchObject({ kind: 'lesson', lessonId: 'l-1', rating: 'good', message: '' })

    expect(submitFeedbackSchema.safeParse({ kind: 'lesson', lessonId: 'l-1' }).success).toBe(false)
    expect(submitFeedbackSchema.safeParse({ kind: 'lesson', rating: 'good' }).success).toBe(false)
    expect(
      submitFeedbackSchema.safeParse({ kind: 'lesson', lessonId: 'l-1', rating: 'bad' }).success,
    ).toBe(false)
  })

  it('知らない種類や platform は受け付けない', () => {
    expect(submitFeedbackSchema.safeParse({ kind: 'other', message: 'a' }).success).toBe(false)
    expect(
      submitFeedbackSchema.safeParse({ kind: 'general', message: 'a', platform: 'pc' }).success,
    ).toBe(false)
  })
})

describe('updateFeedbackSchema', () => {
  it('評価か本文のどちらかが要る', () => {
    expect(updateFeedbackSchema.safeParse({}).success).toBe(false)
    expect(updateFeedbackSchema.safeParse({ rating: 'good' }).success).toBe(true)
    expect(updateFeedbackSchema.parse({ message: ' ひとこと ' })).toEqual({ message: 'ひとこと' })
  })

  it('本文の上限は送信と同じ', () => {
    const tooLong = 'あ'.repeat(FEEDBACK_MESSAGE_MAX_LENGTH + 1)
    expect(updateFeedbackSchema.safeParse({ message: tooLong }).success).toBe(false)
  })
})

describe('listFeedbackQuerySchema', () => {
  it('既定は50件・先頭から', () => {
    expect(listFeedbackQuerySchema.parse({})).toEqual({ limit: 50, offset: 0 })
  })

  it('クエリ文字列の数を読む。上限は100', () => {
    expect(listFeedbackQuerySchema.parse({ limit: '20', offset: '40' })).toMatchObject({
      limit: 20,
      offset: 40,
    })
    expect(listFeedbackQuerySchema.safeParse({ limit: '101' }).success).toBe(false)
  })

  it('種類と評価は決まった値だけ', () => {
    expect(listFeedbackQuerySchema.safeParse({ kind: 'lesson', rating: 'good' }).success).toBe(true)
    expect(listFeedbackQuerySchema.safeParse({ kind: 'x' }).success).toBe(false)
  })
})
