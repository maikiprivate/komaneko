import { describe, expect, it } from 'vitest'

import {
  PASS_MOVE,
  findPathExplanation,
  findStepInstruction,
  isPassMove,
  normalizeMoveTree,
  serializeMoveStep,
  validateMoveTree,
} from './moveTree.js'

describe('validateMoveTree', () => {
  it('既存の形式（文字列の配列）を受け入れる', () => {
    expect(validateMoveTree([])).toEqual([])
    expect(validateMoveTree([['7g7f']])).toEqual([])
    expect(validateMoveTree([['5e5d', '5c5d', 'G*5c'], ['6e6d']])).toEqual([])
    expect(validateMoveTree([['2b8h+']])).toEqual([])
  })

  it('既存の形式で許していた空のパスも受け入れる', () => {
    expect(validateMoveTree([[]])).toEqual([])
  })

  it('相手の手番の pass を受け入れる', () => {
    expect(validateMoveTree([['5i4h', 'pass', '4h3h']])).toEqual([])
    expect(validateMoveTree([['5i4h', 'pass', '4h3h', 'pass', '3i3h']])).toEqual([])
  })

  it('自分の手番の指示文つきの手を受け入れる', () => {
    expect(
      validateMoveTree([
        ['B*3e', '5b4a', { move: '3e5c+', instruction: '飛車を取るにゃ' }],
        [{ move: '7g7f' }],
      ]),
    ).toEqual([])
  })

  it('空の指示文は「なし」として受け入れる', () => {
    expect(validateMoveTree([[{ move: '7g7f', instruction: '' }]])).toEqual([])
  })

  it('配列でない値を拒否する', () => {
    expect(validateMoveTree(undefined)).toHaveLength(1)
    expect(validateMoveTree('7g7f')).toHaveLength(1)
    expect(validateMoveTree(['7g7f'])).toEqual(['手順1: 手の配列で指定してください'])
  })

  it('無効な手を拒否する', () => {
    expect(validateMoveTree([['7g7z']])).toEqual(['手順1の1手目: 無効な手の形式です（7g7z）'])
    expect(validateMoveTree([['K*5e']])).toHaveLength(1)
    expect(validateMoveTree([[123]])).toHaveLength(1)
  })

  it('自分の手番の pass を拒否する', () => {
    expect(validateMoveTree([['pass']])).toEqual(['手順1の1手目: pass は相手の手番にだけ書けます'])
  })

  it('最後の pass を拒否する', () => {
    expect(validateMoveTree([['7g7f', 'pass']])).toEqual([
      '手順1の2手目: 手順の最後を pass にはできません',
    ])
  })

  it('相手の手番の指示文を拒否する', () => {
    expect(validateMoveTree([['7g7f', { move: '3c3d', instruction: 'x' }, '2g2f']])).toEqual([
      '手順1の2手目: 指示文は自分の手番にだけ書けます',
    ])
  })

  it('オブジェクトの余計な項目・型の違いを拒否する', () => {
    expect(validateMoveTree([[{ move: '7g7f', hint: 'x' }]])).toEqual([
      '手順1の1手目: 使えない項目があります（hint）',
    ])
    expect(validateMoveTree([[{ instruction: 'x' }]])).toHaveLength(1)
    expect(validateMoveTree([[{ move: '7g7f', instruction: 1 }]])).toHaveLength(1)
  })

  it('同じ局面の指示文がパスどうしで違うと拒否する', () => {
    expect(
      validateMoveTree([
        ['7g7f', '3c3d', { move: '2g2f', instruction: 'A' }],
        ['7g7f', '3c3d', { move: '8h2b+', instruction: 'B' }],
      ]),
    ).toEqual(['手順2の3手目: 同じ局面の指示文がほかの手順と違います'])
  })

  it('同じ局面で指示文を片方だけに書くのは受け入れる', () => {
    expect(
      validateMoveTree([
        ['7g7f', '3c3d', { move: '2g2f', instruction: 'A' }],
        ['7g7f', '3c3d', '8h2b+'],
      ]),
    ).toEqual([])
  })

  it('相手の手が違えば別の局面として扱う', () => {
    expect(
      validateMoveTree([
        ['7g7f', '3c3d', { move: '2g2f', instruction: 'A' }],
        ['7g7f', '8c8d', { move: '2g2f', instruction: 'B' }],
      ]),
    ).toEqual([])
  })
})

describe('normalizeMoveTree', () => {
  it('文字列とオブジェクトを同じ形にそろえる', () => {
    expect(
      normalizeMoveTree([['B*3e', 'pass', { move: '3e5c+', instruction: ' 取るにゃ ' }]]),
    ).toEqual([[{ move: 'B*3e' }, { move: 'pass' }, { move: '3e5c+', instruction: '取るにゃ' }]])
  })

  it('空の指示文は持たない', () => {
    expect(normalizeMoveTree([[{ move: '7g7f', instruction: '  ' }]])).toEqual([[{ move: '7g7f' }]])
  })

  it('読めない値は空の手・空の配列にする', () => {
    expect(normalizeMoveTree(null)).toEqual([])
    expect(normalizeMoveTree(['x'])).toEqual([[]])
    expect(normalizeMoveTree([[1]])).toEqual([[{ move: '' }]])
  })
})

describe('serializeMoveStep', () => {
  it('指示文がなければ文字列にする', () => {
    expect(serializeMoveStep('7g7f')).toBe('7g7f')
    expect(serializeMoveStep('7g7f', '  ')).toBe('7g7f')
  })

  it('指示文があればオブジェクトにする', () => {
    expect(serializeMoveStep('7g7f', '歩を突くにゃ')).toEqual({
      move: '7g7f',
      instruction: '歩を突くにゃ',
    })
  })
})

describe('isPassMove', () => {
  it('pass だけを真にする', () => {
    expect(isPassMove(PASS_MOVE)).toBe(true)
    expect(isPassMove('7g7f')).toBe(false)
  })
})

describe('findStepInstruction', () => {
  const paths = [
    [{}, {}, { instruction: '3手目' }, {}, {}],
    [{ instruction: '1手目' }, {}, {}],
  ]

  it('いまの位置の指示文を返す', () => {
    expect(findStepInstruction(paths, [0], 2, '問題')).toBe('3手目')
  })

  it('いまの位置になければ前の指示文を引き継ぐ', () => {
    expect(findStepInstruction(paths, [0], 4, '問題')).toBe('3手目')
  })

  it('どこにもなければ問題の指示文を返す', () => {
    expect(findStepInstruction(paths, [0], 0, '問題')).toBe('問題')
  })

  it('残っているパスのうち最初に書かれた指示文を返す', () => {
    expect(findStepInstruction(paths, [0, 1], 0, '問題')).toBe('1手目')
    expect(findStepInstruction(paths, [1], 2, '問題')).toBe('1手目')
  })
})

describe('正解ごとの解説（explanation）', () => {
  it('自分の手番に書ける。今までの形もそのまま通る', () => {
    expect(validateMoveTree([['7g7f'], [{ move: '2g2f', explanation: '飛車先にゃ' }]])).toEqual([])
    expect(validateMoveTree([['7g7f', '8c8d', '2g2f']])).toEqual([])
  })

  it('相手の手番には書けない', () => {
    expect(validateMoveTree([['7g7f', { move: '8c8d', explanation: 'x' }, '2g2f']])).toEqual([
      '手順1の2手目: 正解ごとの解説は自分の手番にだけ書けます',
    ])
  })

  it('文字列でないとエラー', () => {
    expect(validateMoveTree([[{ move: '7g7f', explanation: 1 }]])).toEqual([
      '手順1の1手目: explanation は文字列で指定してください',
    ])
  })

  it('同じ手の解説は、手順どうしで同じにする（片方だけ書くのは可）', () => {
    expect(
      validateMoveTree([
        [{ move: '7g7f', explanation: 'A' }, '8c8d', '2g2f'],
        [{ move: '7g7f', explanation: 'B' }, '8c8d', '6g6f'],
      ]),
    ).toEqual(['手順2の1手目: 同じ手の解説がほかの手順と違います'])
    expect(
      validateMoveTree([
        [{ move: '7g7f', explanation: 'A' }, '8c8d', '2g2f'],
        ['7g7f', '8c8d', '6g6f'],
      ]),
    ).toEqual([])
  })

  it('そろえた形と保存の形で、解説を持つ', () => {
    expect(normalizeMoveTree([[{ move: '7g7f', explanation: ' 角道にゃ ' }]])).toEqual([
      [{ move: '7g7f', explanation: '角道にゃ' }],
    ])
    expect(serializeMoveStep('7g7f', undefined, '角道にゃ')).toEqual({
      move: '7g7f',
      explanation: '角道にゃ',
    })
    expect(serializeMoveStep('7g7f', '指示', '解説')).toEqual({
      move: '7g7f',
      instruction: '指示',
      explanation: '解説',
    })
    expect(serializeMoveStep('7g7f', ' ', ' ')).toBe('7g7f')
  })

  it('findPathExplanation: いちばん後ろの自分の手の解説、なければ共通の解説', () => {
    expect(findPathExplanation([{}, {}, {}], '共通')).toBe('共通')
    expect(findPathExplanation([{ explanation: '1手目' }, {}, {}], '共通')).toBe('1手目')
    expect(
      findPathExplanation([{ explanation: '1手目' }, {}, { explanation: '3手目' }], '共通'),
    ).toBe('3手目')
    // 相手の手番の解説は見ない
    expect(findPathExplanation([{}, { explanation: '相手' }, {}], '共通')).toBe('共通')
    expect(findPathExplanation(undefined, '共通')).toBe('共通')
  })
})
