import { describe, expect, it } from 'vitest'

import type { ProblemData } from '../api/lessonTypes'
import { convertApiProblemToSequenceProblem, parseSfenMove } from './convertProblem'

function problem(moveTree: unknown, instruction = '最初の指示'): ProblemData {
  return {
    id: 'p1',
    sfen: '9/9/9/9/9/9/9/9/9 b - 1',
    playerTurn: 'black',
    moveTree,
    instruction,
    explanation: '',
  }
}

describe('parseSfenMove', () => {
  it('移動・成り・駒打ちを読む', () => {
    expect(parseSfenMove('5e5d')).toEqual({
      type: 'move',
      from: { row: 4, col: 4 },
      to: { row: 3, col: 4 },
    })
    expect(parseSfenMove('5c5b+')).toMatchObject({ promote: true })
    expect(parseSfenMove('G*3c')).toEqual({ type: 'drop', to: { row: 2, col: 6 }, piece: 'kin' })
  })

  it('読めない手は null', () => {
    expect(parseSfenMove('pass')).toBeNull()
    expect(parseSfenMove('0a1b')).toBeNull()
  })
})

describe('convertApiProblemToSequenceProblem', () => {
  it('既存の形式（string[][]）をそのまま変換する', () => {
    const result = convertApiProblemToSequenceProblem(problem([['5e5d', '5c5d', 'G*5c'], ['6e6d']]))
    expect(result?.correctSequences).toHaveLength(2)
    expect(result?.correctSequences[0].map((s) => s.type)).toEqual(['move', 'move', 'drop'])
    expect(result?.instruction).toBe('最初の指示')
  })

  it('指す問題のヒント（content.hint）を持たせる。形が違えば持たせない', () => {
    const hint = { text: '玉の逃げ道を数えるにゃ', squares: ['5a', '4a'] }
    expect(
      convertApiProblemToSequenceProblem({ ...problem([['5e5d']]), content: { hint } })?.hint,
    ).toEqual(hint)
    expect(convertApiProblemToSequenceProblem(problem([['5e5d']]))?.hint).toBeUndefined()
    expect(
      convertApiProblemToSequenceProblem({
        ...problem([['5e5d']]),
        content: { hint: { text: '' } },
      })?.hint,
    ).toBeUndefined()
  })

  it('相手の pass を pass のステップにする', () => {
    const result = convertApiProblemToSequenceProblem(problem([['5i4h', 'pass', '4h3h']]))
    expect(result?.correctSequences[0][1]).toEqual({ type: 'pass' })
    expect(result?.correctSequences[0]).toHaveLength(3)
  })

  it('自分の手番の指示文を持たせる', () => {
    const result = convertApiProblemToSequenceProblem(
      problem([['B*3e', '5b4a', { move: '3e5c+', instruction: '飛車を取るにゃ' }]]),
    )
    expect(result?.correctSequences[0][2]).toMatchObject({
      type: 'move',
      promote: true,
      instruction: '飛車を取るにゃ',
    })
  })

  it('読めない手があるパスはパスごと捨てる（手番がずれないように）', () => {
    const result = convertApiProblemToSequenceProblem(problem([['5e5d', 'xx', '4e4d'], ['6e6d']]))
    expect(result?.correctSequences).toHaveLength(1)
    expect(result?.correctSequences[0]).toHaveLength(1)
  })

  it('自分の手番や最後の pass があるパスは捨てる', () => {
    expect(convertApiProblemToSequenceProblem(problem([['pass', '5c5d', '5e5d']]))).toBeNull()
    expect(convertApiProblemToSequenceProblem(problem([['5e5d', 'pass']]))).toBeNull()
  })

  it('手順がなければ null', () => {
    expect(convertApiProblemToSequenceProblem(problem([]))).toBeNull()
    expect(convertApiProblemToSequenceProblem(problem(undefined))).toBeNull()
  })
})

describe('convertApiProblemToSequenceProblem（説明・クイズ）', () => {
  const diagram = {
    sfen: '9/9/9/9/9/9/9/7K1/9 b - 1',
    range: { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 },
  }

  it('種類のない問題は今までどおり指す問題', () => {
    expect(convertApiProblemToSequenceProblem(problem([['5e5d']]))?.kind).toBeUndefined()
  })

  it('説明は中身と図の局面を渡す', () => {
    const result = convertApiProblemToSequenceProblem({
      ...problem([]),
      type: 'slide',
      content: { title: '美濃囲い', body: 'この形にゃ', diagram },
    })
    expect(result).toMatchObject({
      kind: 'slide',
      slide: { title: '美濃囲い' },
      sfen: diagram.sfen,
      correctSequences: [],
    })
  })

  it('図のないクイズは空の盤', () => {
    const result = convertApiProblemToSequenceProblem({
      ...problem([]),
      sfen: 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1',
      type: 'quiz',
      content: { question: 'q', choices: ['a', 'b'], answerIndex: 1, explanation: '' },
    })
    expect(result?.kind).toBe('quiz')
    expect(result?.quiz?.answerIndex).toBe(1)
    expect(result?.sfen).toBe('9/9/9/9/9/9/9/9/9 b - 1')
  })

  it('中身が正しくないステップは出さない', () => {
    expect(
      convertApiProblemToSequenceProblem({
        ...problem([]),
        type: 'quiz',
        content: { question: 'q', choices: ['a'], answerIndex: 0, explanation: '' },
      }),
    ).toBeNull()
  })
})

describe('convertApiProblemToSequenceProblem（対局）', () => {
  const content = {
    title: '頭金で詰ませよう',
    intro: '駒猫の玉を詰ましてみるにゃ',
    playerSide: 'sente',
    goal: { type: 'mate' },
    maxMoves: 5,
    cpuLevel: 'hajimete',
    hint: { text: '玉の頭を見るにゃ' },
    solution: ['G*5b'],
  }
  const sfen = '4k4/9/4P4/9/9/9/9/9/4K4 b G 1'

  it('対局は中身と局面を渡す', () => {
    const result = convertApiProblemToSequenceProblem({
      ...problem([]),
      sfen,
      type: 'match',
      content,
    })
    expect(result).toMatchObject({ kind: 'match', sfen, match: { goal: { type: 'mate' } } })
  })

  it('中身が正しくない対局は出さない', () => {
    expect(
      convertApiProblemToSequenceProblem({
        ...problem([]),
        type: 'match',
        content: { ...content, maxMoves: 0 },
      }),
    ).toBeNull()
  })

  it('古いアプリのように知らない種類を指す問題として読んでも、手順が空なのでとばす', () => {
    // 古いアプリは 'match' を知らず move として読む。対局は moveTree: [] で保存するので出ない
    expect(
      convertApiProblemToSequenceProblem({ ...problem([]), sfen, type: 'move', content }),
    ).toBeNull()
    expect(
      convertApiProblemToSequenceProblem({
        ...problem([]),
        sfen,
        type: 'future-kind' as unknown as 'move',
        content,
      }),
    ).toBeNull()
  })
})
