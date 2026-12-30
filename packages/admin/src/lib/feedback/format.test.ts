import { describe, expect, it } from 'vitest'

import { buildFeedbackQuery } from '../../api/feedback'
import {
  formatFeedbackDate,
  kindLabel,
  lessonOptionLabel,
  parseFeedbackFilter,
  ratingLabel,
  userLabel,
} from './format'

describe('ご意見一覧の表示', () => {
  it('種類と評価を日本語で出す', () => {
    expect(kindLabel('general')).toBe('設定画面から')
    expect(kindLabel('lesson')).toBe('レッスンのあと')
    expect(ratingLabel('good')).toBe('よかった')
    expect(ratingLabel('confusing')).toBe('わかりにくかった')
    expect(ratingLabel(null)).toBe('—')
  })

  it('日時は日本時間で出す', () => {
    expect(formatFeedbackDate('2026-12-29T14:05:00.000Z')).toBe('2026/12/29 23:05')
  })

  it('送った人はユーザー名、なければメール、なければIDの先頭', () => {
    expect(userLabel({ id: 'abcdefghij', username: 'neko', email: 'a@b' })).toBe('neko')
    expect(userLabel({ id: 'abcdefghij', username: null, email: 'a@b' })).toBe('a@b')
    expect(userLabel({ id: 'abcdefghij', username: null, email: null })).toBe('abcdefgh…')
  })

  it('URL の絞り込みは知らない値を捨てる', () => {
    expect(parseFeedbackFilter(new URLSearchParams('kind=lesson&rating=bad&lessonId=l-1'))).toEqual(
      { kind: 'lesson', lessonId: 'l-1' },
    )
    expect(parseFeedbackFilter(new URLSearchParams(''))).toEqual({})
  })

  it('レッスンの選択肢は名前・件数・場所を出す', () => {
    expect(
      lessonOptionLabel({ lessonTitle: '玉の動き', location: '駒とルール / 駒の動き', count: 2 }),
    ).toBe('玉の動き（2）　駒とルール / 駒の動き')
    expect(lessonOptionLabel({ lessonTitle: null, location: null, count: 1 })).toBe(
      '（名前のないレッスン）（1）　（今はないレッスン）',
    )
  })

  it('一覧のクエリは空の絞り込みを付けない', () => {
    expect(buildFeedbackQuery({}, { limit: 50, offset: 0 })).toBe('limit=50&offset=0')
    expect(
      buildFeedbackQuery(
        { kind: 'lesson', rating: 'good', lessonId: 'l 1' },
        { limit: 20, offset: 40 },
      ),
    ).toBe('kind=lesson&rating=good&lessonId=l+1&limit=20&offset=40')
  })
})
