import { describe, expect, it } from 'vitest'

import { type CompareCourse, compareCourse, problemSignature, readLessonExport } from './compare'

const move = (sfen: string, instruction = '指すにゃ') => ({
  type: 'move',
  sfen,
  playerTurn: 'black',
  instruction,
  moveTree: [['7g7f']],
})
const slide = (title: string) => ({ type: 'slide', content: { title, body: '本文' } })

const baseline: CompareCourse = {
  key: 'ag:c',
  title: 'コース',
  sections: [
    {
      title: 'A',
      lessons: [
        {
          key: 'ag:c/A/1',
          title: 'レッスン1',
          problems: [slide('はじめ'), move('s1'), move('s2')],
        },
        { key: 'ag:c/A/2', title: 'レッスン2', problems: [move('s3')] },
        { key: 'ag:c/A/old', title: '消えるレッスン', problems: [move('s9')] },
      ],
    },
  ],
}

describe('compareCourse', () => {
  it('新しいレッスンと、前からあるレッスンに足したステップ（何番目か）を見つける', () => {
    const now: CompareCourse = {
      key: 'ag:c',
      title: 'コース',
      sections: [
        {
          title: 'A',
          lessons: [
            {
              key: 'ag:c/A/1',
              title: 'レッスン1',
              problems: [slide('はじめ'), move('s1'), move('s2'), move('s4')],
            },
            { key: 'ag:c/A/new', title: 'おさらい', kind: 'review', problems: [move('s5')] },
            { key: 'ag:c/A/2', title: 'レッスン2', problems: [move('s6'), move('s3')] },
          ],
        },
      ],
    }
    const r = compareCourse(now, [baseline])
    expect(r.baselineFound).toBe(true)
    expect(r.newLessonCount).toBe(1)
    expect(r.addedStepCount).toBe(2)
    expect(
      r.lessons.map((l) => [l.lesson.title, l.number, l.isNew, l.added.map((a) => a.number)]),
    ).toEqual([
      ['レッスン1', 1, false, [4]],
      ['おさらい', 2, true, []],
      ['レッスン2', 3, false, [1]],
    ])
    expect(r.removedLessons).toEqual([{ sectionTitle: 'A', title: '消えるレッスン' }])
  })

  it('解説の文と順番が変わっただけなら足したとはしない。中身が変わったステップは足したことにする', () => {
    const now: CompareCourse = {
      ...baseline,
      sections: [
        {
          title: 'A',
          lessons: [
            {
              key: 'ag:c/A/1',
              title: 'レッスン1',
              problems: [
                { ...move('s2'), explanation: '別の解説' },
                slide('はじめ'),
                move('s1', '別の指示'),
              ],
            },
          ],
        },
      ],
    }
    const l = compareCourse(now, [baseline]).lessons[0]
    expect(l.added.map((a) => a.number)).toEqual([3])
    expect(l.removedCount).toBe(1)
  })

  it('key がなければセクション名とレッスン名でさがす。くらべる相手にコースがなければ何も新しいとしない', () => {
    const noKey: CompareCourse = {
      title: 'コース',
      sections: [{ title: 'A', lessons: [{ title: 'レッスン2', problems: [move('s3')] }] }],
    }
    expect(compareCourse(noKey, [baseline]).lessons[0]).toMatchObject({ isNew: false, added: [] })
    const other = compareCourse({ ...noKey, key: 'ag:x', title: '別のコース' }, [baseline])
    expect(other.baselineFound).toBe(false)
    expect(other.newLessonCount + other.addedStepCount).toBe(0)
  })

  it('中身のキーの順（DB の jsonb）とクイズの解説の文はくらべない', () => {
    const quiz = (content: object) => ({ type: 'quiz', content })
    expect(
      problemSignature(
        quiz({ question: 'Q', choices: ['a', 'b'], answerIndex: 1, explanation: 'x' }),
      ),
    ).toBe(
      problemSignature(
        quiz({ answerIndex: 1, choices: ['a', 'b'], explanation: 'y', question: 'Q' }),
      ),
    )
    expect(problemSignature(quiz({ question: 'Q', choices: ['a', 'b'] }))).not.toBe(
      problemSignature(quiz({ question: 'Q', choices: ['b', 'a'] })),
    )
  })

  it('正解の手順は文字列でも { move } でも同じ', () => {
    expect(problemSignature(move('s1'))).toBe(
      problemSignature({ ...move('s1'), moveTree: [[{ move: '7g7f' }]] }),
    )
  })
})

describe('readLessonExport', () => {
  it('lessonFullExport の形だけを読む', () => {
    expect(readLessonExport({ meta: {}, items: [baseline] })).toHaveLength(1)
    expect(readLessonExport({ items: [{ title: 'x' }] })).toBeNull()
    expect(readLessonExport([])).toBeNull()
    expect(readLessonExport(null)).toBeNull()
  })
})
