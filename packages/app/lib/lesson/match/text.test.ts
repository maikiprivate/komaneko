import type { MatchStepContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'

import {
  matchClearText,
  matchFailText,
  matchGoalText,
  matchNextHelp,
  matchProgressText,
  matchRules,
} from './text'

const content: MatchStepContent = {
  title: '頭金で詰ませよう',
  intro: 'i',
  playerSide: 'sente',
  goal: { type: 'mate' },
  maxMoves: 10,
  cpuLevel: 'hajimete',
  cpuPieces: ['ou'],
  hint: { text: 'h' },
  solution: ['G*5b'],
}

describe('対局のステップの文', () => {
  it('目的の一文', () => {
    expect(matchGoalText(content)).toBe('10手以内に駒猫の玉を詰ます')
  })

  it('決まり: 側・持ち駒・駒猫の強さとしぼり・やり直し', () => {
    expect(matchRules('4k4/9/9/9/9/9/9/9/4K4 b R2G 1', content)).toEqual([
      'あなたは先手（▲）・下から指す',
      '持ち駒: 飛・金2枚',
      '駒猫の強さ: はじめて。玉だけ動かす',
      '負けても何回でもやり直せる（ハートは減らない）',
    ])
    const gote = { ...content, playerSide: 'gote' as const, cpuPieces: undefined }
    expect(matchRules('4k4/9/9/9/9/9/9/9/4K4 w - 1', gote)).toEqual([
      'あなたは後手（△）・下から指す',
      '駒猫の強さ: はじめて',
      '負けても何回でもやり直せる（ハートは減らない）',
    ])
  })

  it('失敗・達成の一文', () => {
    expect(matchFailText('mated', 10)).toBe('駒猫に詰まされちゃったにゃ')
    expect(matchFailText('moves', 10)).toBe('10手では目的を果たせなかったにゃ')
    expect(matchClearText({ movesUsed: 6 }, 1)).toBe('1回目で、6手で目的を果たしたにゃ！')
    expect(matchClearText({ movesUsed: 6 }, 3)).toBe('3回目で、6手で目的を果たしたにゃ！')
  })

  it('失敗の回数で、ヒント → お手本 → とばす', () => {
    expect(matchNextHelp(0)).toBeNull()
    expect(matchNextHelp(1)).toContain('ヒント')
    expect(matchNextHelp(2)).toContain('お手本')
    expect(matchNextHelp(3)).toContain('とばして')
  })

  it('進み具合', () => {
    expect(
      matchProgressText({ goal: { type: 'capture', count: 3 } }, { captured: 1, balance: 2 }),
    ).toBe('取った駒 1 / 3')
    expect(
      matchProgressText({ goal: { type: 'capture', material: 3 } }, { captured: 0, balance: -1 }),
    ).toBe('駒得 歩0枚分 / 3')
    expect(
      matchProgressText({ goal: { type: 'survive', maxLoss: 3 } }, { captured: 0, balance: -2 }),
    ).toBe('駒損 歩2枚分')
    expect(matchProgressText({ goal: { type: 'mate' } }, { captured: 0, balance: 0 })).toBeNull()
  })
})
