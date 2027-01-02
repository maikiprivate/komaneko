import { describe, expect, it } from 'vitest'

import {
  countLessonSteps,
  isLessonHeartCost,
  isSquareInRange,
  lessonHeartCost,
  lessonUsesHearts,
  moveStepHint,
  normalizeLessonKind,
  normalizeLessonStepType,
  parseDiagramSquare,
  resolveSlideLayout,
  toDiagramSquare,
  validateBoardDiagram,
  validateLessonStepContent,
} from './lessonStep.js'

const SFEN = '9/9/9/9/9/9/9/7K1/9 b - 1'

describe('normalizeLessonStepType', () => {
  it('なし・知らない値は move', () => {
    expect(normalizeLessonStepType(undefined)).toBe('move')
    expect(normalizeLessonStepType(null)).toBe('move')
    expect(normalizeLessonStepType('video')).toBe('move')
    expect(normalizeLessonStepType('slide')).toBe('slide')
    expect(normalizeLessonStepType('quiz')).toBe('quiz')
  })
})

describe('lessonUsesHearts', () => {
  it('指す問題を1つでも含めば使う', () => {
    expect(lessonUsesHearts([{ type: 'slide' }, { type: 'move' }])).toBe(true)
    expect(lessonUsesHearts([{}])).toBe(true) // 今までの問題（種類なし）
  })
  it('説明とクイズだけなら使わない', () => {
    expect(lessonUsesHearts([{ type: 'slide' }, { type: 'quiz' }])).toBe(false)
    expect(lessonUsesHearts([])).toBe(false)
  })
  it('おさらいのレッスンは、指す問題があっても使わない', () => {
    expect(lessonUsesHearts([{ type: 'move' }], 'review')).toBe(false)
    expect(lessonUsesHearts([{ type: 'move' }], 'normal')).toBe(true)
    expect(lessonUsesHearts([{ type: 'move' }], undefined)).toBe(true)
    expect(lessonUsesHearts([{ type: 'move' }], 'unknown')).toBe(true)
  })
})

describe('lessonHeartCost', () => {
  it('決めていなければ自動（ふつう1・座学0・おさらい0）', () => {
    expect(lessonHeartCost([{ type: 'move' }])).toBe(1)
    expect(lessonHeartCost([{ type: 'move' }], 'normal', null)).toBe(1)
    expect(lessonHeartCost([{ type: 'slide' }, { type: 'quiz' }], 'normal', null)).toBe(0)
    expect(lessonHeartCost([{ type: 'move' }], 'review', undefined)).toBe(0)
  })
  it('決めた数があればそれを使う（0・2 など。座学・おさらいでも）', () => {
    expect(lessonHeartCost([{ type: 'move' }], 'normal', 0)).toBe(0)
    expect(lessonHeartCost([{ type: 'move' }], 'normal', 2)).toBe(2)
    expect(lessonHeartCost([{ type: 'slide' }], 'normal', 1)).toBe(1)
    expect(lessonHeartCost([{ type: 'move' }], 'review', 3)).toBe(3)
    expect(lessonUsesHearts([{ type: 'move' }], 'normal', 0)).toBe(false)
    expect(lessonUsesHearts([{ type: 'slide' }], 'normal', 2)).toBe(true)
  })
  it('正しくない数は使わず自動にする', () => {
    expect(lessonHeartCost([{ type: 'move' }], 'normal', -1)).toBe(1)
    expect(lessonHeartCost([{ type: 'move' }], 'normal', 1.5)).toBe(1)
    expect(lessonHeartCost([{ type: 'move' }], 'normal', 11)).toBe(1)
    expect(lessonHeartCost([{ type: 'move' }], 'normal', '2')).toBe(1)
  })
  it('isLessonHeartCost は 0〜10 の整数', () => {
    expect(isLessonHeartCost(0)).toBe(true)
    expect(isLessonHeartCost(10)).toBe(true)
    expect(isLessonHeartCost(11)).toBe(false)
    expect(isLessonHeartCost(null)).toBe(false)
  })
})

describe('normalizeLessonKind', () => {
  it('なし・知らない値は normal', () => {
    expect(normalizeLessonKind(undefined)).toBe('normal')
    expect(normalizeLessonKind(null)).toBe('normal')
    expect(normalizeLessonKind('weak')).toBe('normal')
    expect(normalizeLessonKind('review')).toBe('review')
  })
})

describe('countLessonSteps', () => {
  it('種類ごとに数える', () => {
    expect(
      countLessonSteps([{ type: 'slide' }, { type: 'slide' }, { type: 'quiz' }, { type: 'move' }]),
    ).toEqual({ move: 1, slide: 2, quiz: 1, match: 0 })
  })
})

describe('マス', () => {
  it('SFEN のマスと筋・段を行き来できる', () => {
    expect(parseDiagramSquare('7h')).toEqual({ file: 7, rank: 8 })
    expect(parseDiagramSquare('0a')).toBeNull()
    expect(toDiagramSquare(7, 8)).toBe('7h')
  })
  it('範囲に入っているか', () => {
    const range = { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 }
    expect(isSquareInRange('2h', range)).toBe(true)
    expect(isSquareInRange('6h', range)).toBe(false)
    expect(isSquareInRange('2e', range)).toBe(false)
    expect(isSquareInRange('9a', undefined)).toBe(true)
  })
})

describe('validateBoardDiagram', () => {
  it('正しい図を受け入れる', () => {
    expect(validateBoardDiagram({ sfen: SFEN })).toEqual([])
    expect(
      validateBoardDiagram({
        sfen: SFEN,
        range: { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 },
        highlights: [
          { square: '2h', tone: 'strong' },
          { square: '3h', tone: 'soft' },
        ],
        arrows: [{ from: '2h', to: '3g' }],
      }),
    ).toEqual([])
  })

  it('おかしな図を弾く', () => {
    expect(validateBoardDiagram({ sfen: 'abc' })).toHaveLength(1)
    expect(
      validateBoardDiagram({
        sfen: SFEN,
        range: { fileMin: 5, fileMax: 1, rankMin: 6, rankMax: 9 },
      }),
    ).toHaveLength(1)
    expect(
      validateBoardDiagram({ sfen: SFEN, highlights: [{ square: '2h', tone: 'red' }] }),
    ).toHaveLength(1)
    expect(validateBoardDiagram({ sfen: SFEN, arrows: [{ from: '2h', to: '2h' }] })).toHaveLength(1)
    expect(validateBoardDiagram({ sfen: SFEN, extra: 1 })).toHaveLength(1)
  })

  it('範囲の外の強調・矢印を弾く', () => {
    const range = { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 }
    expect(
      validateBoardDiagram({ sfen: SFEN, range, highlights: [{ square: '9a', tone: 'soft' }] }),
    ).toHaveLength(1)
    expect(
      validateBoardDiagram({ sfen: SFEN, range, arrows: [{ from: '2h', to: '2a' }] }),
    ).toHaveLength(1)
  })
})

describe('validateLessonStepContent', () => {
  it('指す問題は中身なしか、ヒントだけ', () => {
    expect(validateLessonStepContent('move', null)).toEqual([])
    expect(validateLessonStepContent('move', undefined)).toEqual([])
    expect(validateLessonStepContent('move', { title: 'x' })).toHaveLength(1)
    expect(validateLessonStepContent('move', {})).toEqual([])
    expect(
      validateLessonStepContent('move', {
        hint: { text: '玉の逃げ道を数えるにゃ', squares: ['5a', '4b'] },
      }),
    ).toEqual([])
    expect(validateLessonStepContent('move', { hint: { text: '考え方だけ' } })).toEqual([])
    expect(validateLessonStepContent('move', { hint: { text: '' } })).toHaveLength(1)
    expect(
      validateLessonStepContent('move', { hint: { text: 'x', squares: ['5j'] } }),
    ).toHaveLength(1)
    expect(validateLessonStepContent('move', { hint: { text: 'x', piece: 'kin' } })).toHaveLength(1)
    expect(validateLessonStepContent('move', { hint: 'x' })).toHaveLength(1)
  })

  it('moveStepHint: 正しい形のヒントだけ返す', () => {
    expect(moveStepHint(null)).toBeNull()
    expect(moveStepHint({ hint: { text: 'a', squares: ['5a'] } })).toEqual({
      text: 'a',
      squares: ['5a'],
    })
    expect(moveStepHint({ hint: { text: 'a' } })).toEqual({ text: 'a' })
    expect(moveStepHint({ hint: { text: '' } })).toBeNull()
    expect(moveStepHint({ title: 'x' })).toBeNull()
  })

  it('説明: タイトルと本文が要る', () => {
    expect(validateLessonStepContent('slide', { title: '美濃囲い', body: 'この形にゃ' })).toEqual(
      [],
    )
    expect(
      validateLessonStepContent('slide', {
        title: '美濃囲い',
        body: 'この形にゃ',
        diagram: { sfen: SFEN },
      }),
    ).toEqual([])
    expect(validateLessonStepContent('slide', { title: '', body: 'x' })).toEqual([
      'タイトルは必須です',
    ])
    expect(validateLessonStepContent('slide', null)).toHaveLength(1)
  })

  it('クイズ: 選択肢 2〜4 と正解の番号', () => {
    const ok = {
      question: 'この囲いの名前は？',
      choices: ['美濃囲い', '舟囲い'],
      answerIndex: 1,
      explanation: '',
    }
    expect(validateLessonStepContent('quiz', ok)).toEqual([])
    expect(
      validateLessonStepContent('quiz', { ...ok, choices: ['a'], answerIndex: 0 }),
    ).toHaveLength(1)
    expect(
      validateLessonStepContent('quiz', { ...ok, choices: ['a', 'b', 'c', 'd', 'e'] }),
    ).toHaveLength(1)
    expect(validateLessonStepContent('quiz', { ...ok, answerIndex: 2 })).toHaveLength(1)
    expect(validateLessonStepContent('quiz', { ...ok, choices: ['a', 'a'] })).toHaveLength(1)
    expect(validateLessonStepContent('quiz', { ...ok, choices: ['a', ''] })).toHaveLength(1)
  })
})

describe('説明の見せ方（図がないとき）', () => {
  const base = { title: 'くらべる', body: '少ない手数で組めるにゃ。' }
  const points = {
    headline: '固い囲いほど、手数がかかる',
    items: [
      { icon: 'bolt', title: '舟囲い・美濃囲い', text: '少ない手数で組める' },
      { icon: 'shield', title: '矢倉・穴熊', text: '固いけれど手数がかかる' },
    ],
  }
  const chart = {
    title: '組むのにかかる手数',
    minLabel: '少ない',
    maxLabel: '多い',
    bars: [
      { label: '舟囲い', value: 30 },
      { label: '穴熊', value: 90 },
    ],
  }

  it('見せ方なし・character・points・chart はどれも通る', () => {
    expect(validateLessonStepContent('slide', base)).toEqual([])
    expect(validateLessonStepContent('slide', { ...base, layout: 'character' })).toEqual([])
    expect(validateLessonStepContent('slide', { ...base, layout: 'points', points })).toEqual([])
    expect(validateLessonStepContent('slide', { ...base, layout: 'chart', chart })).toEqual([])
  })

  it('知らない見せ方、図があるのに見せ方、見せ方に合わない中身はエラー', () => {
    expect(validateLessonStepContent('slide', { ...base, layout: 'big' })).not.toEqual([])
    expect(
      validateLessonStepContent('slide', { ...base, layout: 'character', diagram: { sfen: SFEN } }),
    ).toEqual(['盤の図があるときは、見せ方を選べません'])
    expect(validateLessonStepContent('slide', { ...base, layout: 'points' })).not.toEqual([])
    expect(validateLessonStepContent('slide', { ...base, layout: 'chart', points })).not.toEqual([])
    expect(validateLessonStepContent('slide', { ...base, points })).not.toEqual([])
  })

  it('ポイント: 要点は2〜3個、アイコンは決まったもの、文字数の上限', () => {
    const one = { ...points, items: [points.items[0]] }
    expect(
      validateLessonStepContent('slide', { ...base, layout: 'points', points: one }),
    ).toContain('ポイント: 要点は2〜3個にしてください')
    const badIcon = { ...points, items: [{ ...points.items[0], icon: 'cat' }, points.items[1]] }
    expect(
      validateLessonStepContent('slide', { ...base, layout: 'points', points: badIcon }),
    ).not.toEqual([])
    const long = { ...points, headline: 'あ'.repeat(33) }
    expect(
      validateLessonStepContent('slide', { ...base, layout: 'points', points: long }),
    ).not.toEqual([])
  })

  it('図解: 棒は2〜5本、長さは0〜100の整数', () => {
    const oneBar = { ...chart, bars: [chart.bars[0]] }
    expect(
      validateLessonStepContent('slide', { ...base, layout: 'chart', chart: oneBar }),
    ).toContain('図解: 棒は2〜5本にしてください')
    const bad = { ...chart, bars: [{ label: '舟囲い', value: 120 }, chart.bars[1]] }
    expect(validateLessonStepContent('slide', { ...base, layout: 'chart', chart: bad })).toContain(
      '図解の棒1: 長さは 0〜100 の整数で指定してください',
    )
  })

  it('resolveSlideLayout: 図があれば null、なければ指定か character', () => {
    expect(resolveSlideLayout({ diagram: { sfen: SFEN }, layout: 'chart' })).toBeNull()
    expect(resolveSlideLayout({})).toBe('character')
    expect(resolveSlideLayout({ layout: 'points' })).toBe('points')
    expect(resolveSlideLayout({ layout: 'unknown' })).toBe('character')
  })
})
