import { validateLessonStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'

import {
  addChartBar,
  addChoice,
  addPointItem,
  buildLectureContent,
  createEmptyDraft,
  positionToSquare,
  removeChartBar,
  removeChoice,
  removePointItem,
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
    expect(content).toEqual({ title: '囲い', body: '王を守るにゃ', layout: 'character' })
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

  it('説明: ポイントカードは要点だけ、図解は棒だけを書き、読み戻すと同じ下書きになる', () => {
    const base = { ...createEmptyDraft('slide'), title: '向き', body: '気をつけるにゃ' }
    const points = {
      ...base,
      layout: 'points' as const,
      points: {
        headline: '囲いごとに、強い向きがある',
        items: [
          { icon: 'shield' as const, title: '美濃囲い', text: '横からの攻めに強い' },
          { title: '矢倉囲い', text: '上からの攻めに強い' },
        ],
      },
    }
    const pc = buildLectureContent('slide', points, SFEN)
    expect(pc).toEqual({
      title: '向き',
      body: '気をつけるにゃ',
      layout: 'points',
      points: points.points,
    })
    expect(validateLessonStepContent('slide', pc)).toEqual([])
    expect(toLectureDraft('slide', pc)).toEqual(points)

    const chart = {
      ...base,
      layout: 'chart' as const,
      chart: {
        title: '手数',
        note: '  ',
        minLabel: '少ない',
        maxLabel: '多い',
        bars: [
          { label: '舟', value: 30 },
          { label: '穴熊', value: 90 },
        ],
      },
    }
    const cc = buildLectureContent('slide', chart, SFEN)
    expect(cc).toEqual({
      title: '向き',
      body: '気をつけるにゃ',
      layout: 'chart',
      chart: { title: '手数', minLabel: '少ない', maxLabel: '多い', bars: chart.chart.bars },
    })
    expect(validateLessonStepContent('slide', cc)).toEqual([])
  })

  it('説明: 盤の図があれば見せ方を書かない', () => {
    const d = { ...createEmptyDraft('slide'), title: 'a', body: 'b', layout: 'chart' as const }
    const content = buildLectureContent('slide', { ...d, hasDiagram: true }, SFEN)
    expect(content).toEqual({ title: 'a', body: 'b', diagram: { sfen: SFEN } })
    expect(validateLessonStepContent('slide', content)).toEqual([])
  })
})

describe('要点・棒の数', () => {
  it('要点は 2〜3、棒は 2〜5', () => {
    let d = createEmptyDraft('slide')
    d = addPointItem(addPointItem(d))
    expect(d.points.items).toHaveLength(3)
    d = removePointItem(removePointItem(d, 0), 0)
    expect(d.points.items).toHaveLength(2)
    for (let i = 0; i < 5; i++) d = addChartBar(d)
    expect(d.chart.bars).toHaveLength(5)
    for (let i = 0; i < 5; i++) d = removeChartBar(d, 0)
    expect(d.chart.bars).toHaveLength(2)
  })
})
