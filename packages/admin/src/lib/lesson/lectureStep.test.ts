import { validateLessonStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'

import {
  addChoice,
  buildLectureContent,
  createEmptyDraft,
  positionToSquare,
  removeChoice,
  squareToPosition,
  toLectureDraft,
  toggleArrow,
  toggleHighlight,
} from './lectureStep'

const SFEN = '9/9/9/9/9/4P4/5PPPP/4G1SK1/5G1NL b - 1'
const RANGE = { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 }

describe('マスと位置', () => {
  it('盤の位置と SFEN のマスを行き来できる', () => {
    // ２八 = row 7（八段）, col 7（9筋が col 0）
    expect(positionToSquare({ row: 7, col: 7 })).toBe('2h')
    expect(squareToPosition('2h')).toEqual({ row: 7, col: 7 })
    expect(squareToPosition('x')).toBeNull()
  })
})

describe('toggleHighlight', () => {
  it('足す・塗りかえる・はずす', () => {
    const a = toggleHighlight([], '2h', 'strong')
    expect(a).toEqual([{ square: '2h', tone: 'strong' }])
    const b = toggleHighlight(a, '2h', 'soft')
    expect(b).toEqual([{ square: '2h', tone: 'soft' }])
    expect(toggleHighlight(b, '2h', 'soft')).toEqual([])
  })
})

describe('toggleArrow', () => {
  it('足す・同じ矢印ははずす・同じマスどうしは無視', () => {
    const a = toggleArrow([], '1f', '1g')
    expect(a).toEqual([{ from: '1f', to: '1g' }])
    expect(toggleArrow(a, '1f', '1g')).toEqual([])
    expect(toggleArrow(a, '1f', '1f')).toBe(a)
  })
})

describe('選択肢', () => {
  it('4つまで足せて、2つは残す。正解の番号もずらす', () => {
    let d = createEmptyDraft('quiz')
    d = addChoice(addChoice(addChoice(d)))
    expect(d.choices).toHaveLength(4)
    d = { ...d, answerIndex: 3 }
    d = removeChoice(d, 1)
    expect(d.choices).toHaveLength(3)
    expect(d.answerIndex).toBe(2)
    d = removeChoice(removeChoice(d, 0), 0)
    expect(d.choices).toHaveLength(2)
  })
})

describe('buildLectureContent / toLectureDraft', () => {
  it('説明: 図がなければ diagram を書かない', () => {
    const d = { ...createEmptyDraft('slide'), title: '囲い', body: '王を守るにゃ' }
    const content = buildLectureContent('slide', d, SFEN)
    expect(content).toEqual({ title: '囲い', body: '王を守るにゃ' })
    expect(validateLessonStepContent('slide', content)).toEqual([])
  })

  it('範囲の外の強調・矢印は落とし、盤全体なら range を書かない', () => {
    const d = {
      ...createEmptyDraft('slide'),
      title: 't',
      body: 'b',
      hasDiagram: true,
      range: RANGE,
      highlights: [
        { square: '2h', tone: 'strong' as const },
        { square: '9a', tone: 'soft' as const },
      ],
      arrows: [
        { from: '1f', to: '1g' },
        { from: '5a', to: '5f' },
      ],
    }
    const content = buildLectureContent('slide', d, SFEN)
    expect(content).toEqual({
      title: 't',
      body: 'b',
      diagram: {
        sfen: SFEN,
        range: RANGE,
        highlights: [{ square: '2h', tone: 'strong' }],
        arrows: [{ from: '1f', to: '1g' }],
      },
    })
    expect(validateLessonStepContent('slide', content)).toEqual([])

    const full = buildLectureContent(
      'slide',
      { ...d, range: createEmptyDraft('slide').range },
      SFEN,
    )
    expect(full).toMatchObject({ diagram: { sfen: SFEN } })
    expect((full as { diagram: { range?: unknown } }).diagram.range).toBeUndefined()
  })

  it('クイズを保存して読み戻すと同じ下書きになる', () => {
    const d = {
      ...createEmptyDraft('quiz'),
      question: 'この囲いは？',
      choices: ['美濃', '舟', '矢倉'],
      answerIndex: 2,
      explanation: '矢倉にゃ',
      hasDiagram: true,
      range: RANGE,
      highlights: [{ square: '2h', tone: 'soft' as const }],
    }
    const content = buildLectureContent('quiz', d, SFEN)
    expect(validateLessonStepContent('quiz', content)).toEqual([])
    expect(toLectureDraft('quiz', content)).toEqual(d)
  })

  it('形の違う content は空の下書きにする', () => {
    expect(toLectureDraft('quiz', null)).toEqual(createEmptyDraft('quiz'))
  })
})
