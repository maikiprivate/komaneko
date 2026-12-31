import { describe, expect, it } from 'vitest'

import type { LessonFullExport } from './generator'
import { withStableKeys } from './stableKeys'

function data(): LessonFullExport {
  return {
    meta: { version: '1.0', exportedAt: '2026-01-01T00:00:00.000Z', type: 'lesson', count: 1 },
    items: [
      {
        order: 1,
        title: '駒とルール',
        description: '',
        status: 'draft',
        sections: [
          {
            order: 1,
            title: '歩',
            lessons: [
              { order: 1, title: '歩の動き', problems: [] },
              { order: 2, title: 'おさらい', kind: 'review', problems: [] },
            ],
          },
          {
            order: 2,
            title: '香',
            lessons: [
              { order: 1, title: 'おさらい', kind: 'review', problems: [] },
              { order: 2, title: 'おさらい', kind: 'review', problems: [] },
            ],
          },
        ],
      },
    ],
  }
}

describe('withStableKeys', () => {
  it('コース・セクション・レッスンのタイトルから key を作る', () => {
    const course = withStableKeys(data()).items[0]
    expect(course?.key).toBe('ag:駒とルール')
    expect(course?.sections.map((s) => s.key)).toEqual(['ag:駒とルール/歩', 'ag:駒とルール/香'])
    expect(course?.sections[0]?.lessons.map((l) => l.key)).toEqual([
      'ag:駒とルール/歩/歩の動き',
      'ag:駒とルール/歩/おさらい',
    ])
  })

  it('同じ場所に同じ名前があれば #2 を付ける（ほかの場所の同じ名前はそのまま）', () => {
    const lessons = withStableKeys(data()).items[0]?.sections[1]?.lessons
    expect(lessons?.map((l) => l.key)).toEqual([
      'ag:駒とルール/香/おさらい',
      'ag:駒とルール/香/おさらい#2',
    ])
  })

  it('何度付けても同じ key（作り直しても変わらない）', () => {
    expect(withStableKeys(data())).toEqual(withStableKeys(data()))
  })

  it('key を先頭に置き、ほかの中身は変えない', () => {
    const course = withStableKeys(data()).items[0]
    expect(Object.keys(course ?? {})[0]).toBe('key')
    expect(course?.sections[0]?.lessons[1]).toMatchObject({ title: 'おさらい', kind: 'review' })
  })
})
