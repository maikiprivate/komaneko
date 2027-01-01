/**
 * 正解ごとの解説（最後の手段。docs/designs/lesson-per-answer-explanation.md）
 */

import { describe, expect, it } from 'vitest'

import {
  createDefaultPath,
  deserializeMoveTree,
  serializeMoveTree,
  setExplanationAtPath,
} from './moveTreeUtils'
import { formatMoveTree, listAnswerExplanations } from './overview'

const SFEN = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1'

describe('正解ごとの解説の読み書き', () => {
  it('解説を持つ手だけオブジェクト、ほかは文字列のまま往復する', () => {
    const data = [
      ['7g7f', '3c3d', { move: '2g2f', explanation: '飛車先にゃ' }],
      ['7g7f', '3c3d', '6g6f'],
    ]
    expect(serializeMoveTree(deserializeMoveTree(data, SFEN))).toEqual(data)
  })

  it('指示文と解説を両方持てる', () => {
    const data = [[{ move: '7g7f', instruction: '角道を開けるにゃ', explanation: '角道にゃ' }]]
    expect(serializeMoveTree(deserializeMoveTree(data, SFEN))).toEqual(data)
  })

  it('setExplanationAtPath: 自分の手に書く・空で消す・相手の手は変えない', () => {
    const tree = deserializeMoveTree([['7g7f', '3c3d', '2g2f']], SFEN)
    const path = createDefaultPath(tree)
    const written = setExplanationAtPath(tree, path, 2, 'この手の解説')
    expect(serializeMoveTree(written)).toEqual([
      ['7g7f', '3c3d', { move: '2g2f', explanation: 'この手の解説' }],
    ])
    expect(serializeMoveTree(tree)).toEqual([['7g7f', '3c3d', '2g2f']])
    expect(serializeMoveTree(setExplanationAtPath(written, path, 2, '  '))).toEqual([
      ['7g7f', '3c3d', '2g2f'],
    ])
    expect(setExplanationAtPath(tree, path, 1, 'x')).toBe(tree)
  })
})

describe('listAnswerExplanations（レッスンを見る画面）', () => {
  it('解説のある手までの手順と文を、同じ手は1つにまとめて並べる', () => {
    const sequences = formatMoveTree(SFEN, 'black', [
      [{ move: '7g7f', explanation: '角道にゃ' }, '3c3d', '2g2f'],
      [{ move: '7g7f', explanation: '角道にゃ' }, '3c3d', '6g6f'],
      ['2g2f'],
    ])
    expect(listAnswerExplanations(sequences)).toEqual([{ moves: '▲7六歩', text: '角道にゃ' }])
  })

  it('解説がなければ空', () => {
    expect(listAnswerExplanations(formatMoveTree(SFEN, 'black', [['7g7f'], ['2g2f']]))).toEqual([])
  })
})
