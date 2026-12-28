import { describe, expect, it } from 'vitest'

import {
  countLessonSteps,
  isSquareInRange,
  lessonUsesHearts,
  normalizeLessonStepType,
  parseDiagramSquare,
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
})

describe('countLessonSteps', () => {
  it('種類ごとに数える', () => {
    expect(
      countLessonSteps([{ type: 'slide' }, { type: 'slide' }, { type: 'quiz' }, { type: 'move' }]),
    ).toEqual({ move: 1, slide: 2, quiz: 1 })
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
  it('指す問題は中身なし', () => {
    expect(validateLessonStepContent('move', null)).toEqual([])
    expect(validateLessonStepContent('move', undefined)).toEqual([])
    expect(validateLessonStepContent('move', { title: 'x' })).toHaveLength(1)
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
