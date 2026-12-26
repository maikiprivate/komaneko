import { describe, expect, it } from 'vitest'

import type { ProblemData } from '../api/lesson'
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
