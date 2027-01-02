import { describe, expect, it } from 'vitest'

import type { SequenceMove, SequenceProblem } from '../../mocks/lessonData'
import { convertApiProblemToSequenceProblem, parseSfenMove } from './convertProblem'
import {
  allPathIndices,
  getSolvedExplanation,
  getStepInstruction,
  isSequenceComplete,
  matchPlayerMove,
  pickOpponentStep,
} from './sequence'

function build(moveTree: unknown, instruction = '最初の指示', explanation = ''): SequenceProblem {
  const result = convertApiProblemToSequenceProblem({
    id: 'p1',
    sfen: '9/9/9/9/9/9/9/9/9 b - 1',
    playerTurn: 'black',
    moveTree,
    instruction,
    explanation,
  })
  if (!result) throw new Error('変換できない')
  return result
}

function move(sfen: string): SequenceMove {
  const parsed = parseSfenMove(sfen)
  if (!parsed) throw new Error(sfen)
  return parsed
}

describe('自分の手が続く問題（pass）', () => {
  const problem = build([['5i4h', 'pass', '4h3h']])

  it('1手目のあと相手の手番は pass になる', () => {
    const active = matchPlayerMove(problem, allPathIndices(problem), 0, move('5i4h'))
    expect(active).toEqual([0])
    expect(isSequenceComplete(problem, active, 1)).toBe(false)
    expect(pickOpponentStep(problem, active, 1)).toEqual({
      step: { type: 'pass' },
      activePathIndices: [0],
    })
  })

  it('pass のあと自分の2手目で手順が終わる', () => {
    expect(matchPlayerMove(problem, [0], 2, move('4h3h'))).toEqual([0])
    expect(isSequenceComplete(problem, [0], 3)).toBe(true)
  })

  it('pass の位置で自分の手が一致することはない', () => {
    expect(matchPlayerMove(problem, [0], 1, move('5i4h'))).toEqual([])
  })
})

describe('相手の手でパスを絞る', () => {
  const problem = build([
    ['7g7f', '3c3d', '8h2b+'],
    ['7g7f', '8c8d', '2g2f'],
  ])

  it('最初に残っているパスの手を指し、同じ手のパスだけを残す', () => {
    const picked = pickOpponentStep(problem, [0, 1], 1)
    expect(picked?.step).toMatchObject({ type: 'move', to: { row: 3, col: 6 } })
    expect(picked?.activePathIndices).toEqual([0])
  })

  it('相手の手番の手がなければ null', () => {
    expect(pickOpponentStep(problem, [0], 3)).toBeNull()
  })
})

describe('手ごとの指示文', () => {
  const problem = build([
    ['B*3e', '5b4a', { move: '3e5c+', instruction: '残った飛車を取るにゃ！' }, '4a5b', '5c5b'],
  ])

  it('1手目は問題の指示文', () => {
    expect(getStepInstruction(problem, [0], 0)).toBe('最初の指示')
  })

  it('相手の手のあと、指示文のある手番で切り替わる', () => {
    expect(getStepInstruction(problem, [0], 2)).toBe('残った飛車を取るにゃ！')
  })

  it('指示文のない手番では直前の指示文のまま', () => {
    expect(getStepInstruction(problem, [0], 4)).toBe('残った飛車を取るにゃ！')
  })

  it('1手目の指示文は問題の指示文より優先する', () => {
    const first = build([[{ move: '7g7f', instruction: '歩を突くにゃ' }]])
    expect(getStepInstruction(first, [0], 0)).toBe('歩を突くにゃ')
  })
})

describe('途中で間違えたとき', () => {
  const problem = build([['B*3e', '5b4a', '3e5c+']])

  it('間違えた手番の位置と残っているパスはそのまま（直前の局面から同じ手をやり直せる）', () => {
    const active = [0]
    expect(matchPlayerMove(problem, active, 2, move('3e4d'))).toEqual([])
    // 呼び出し側は index=2・active=[0] のまま盤面だけ戻す。正しい手なら続きから進む
    expect(matchPlayerMove(problem, active, 2, move('3e5c+'))).toEqual([0])
    expect(isSequenceComplete(problem, active, 3)).toBe(true)
  })
})

describe('正解ごとの解説', () => {
  it('解説のない正解は共通の解説、書いた正解はその解説', () => {
    const problem = build(
      [['3f3e'], [{ move: '7f7e', explanation: '７六角の解説にゃ' }]],
      '指示',
      '共通の解説にゃ',
    )
    const a = matchPlayerMove(problem, allPathIndices(problem), 0, move('3f3e'))
    expect(getSolvedExplanation(problem, a)).toBe('共通の解説にゃ')
    const b = matchPlayerMove(problem, allPathIndices(problem), 0, move('7f7e'))
    expect(getSolvedExplanation(problem, b)).toBe('７六角の解説にゃ')
  })

  it('今までのデータ（文字列だけ）は共通の解説', () => {
    const problem = build([['3f3e'], ['7f7e']], '指示', '共通')
    expect(getSolvedExplanation(problem, [1])).toBe('共通')
  })

  it('3手目で分かれる: 指した3手目の解説。1手目の解説より後ろを優先', () => {
    const problem = build(
      [
        [{ move: '4d4a', explanation: '1手目の解説' }, '2b3a', '4a3a+'],
        ['4d4a', '2b3a', { move: 'S*2b', explanation: '銀打ちの解説' }],
      ],
      '指示',
      '共通',
    )
    let active = matchPlayerMove(problem, allPathIndices(problem), 0, move('4d4a'))
    active = pickOpponentStep(problem, active, 1)?.activePathIndices ?? []
    expect(active).toEqual([0, 1])
    expect(getSolvedExplanation(problem, matchPlayerMove(problem, active, 2, move('4a3a+')))).toBe(
      '1手目の解説',
    )
    expect(getSolvedExplanation(problem, matchPlayerMove(problem, active, 2, move('S*2b')))).toBe(
      '銀打ちの解説',
    )
  })
})
