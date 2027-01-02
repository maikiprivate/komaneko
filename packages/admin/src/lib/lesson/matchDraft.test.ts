import { type MatchStepContent, validateMatchContent } from '@komaneko/shared'
import { describe, expect, it } from 'vitest'

import { buildMatchContent, createEmptyMatchDraft, toMatchDraft, withTurn } from './matchDraft'

const contents: MatchStepContent[] = [
  {
    title: '頭金で詰ませよう',
    intro: '覚えた頭金で詰ますにゃ',
    playerSide: 'sente',
    goal: { type: 'mate' },
    maxMoves: 10,
    cpuLevel: 'hajimete',
    cpuPieces: ['ou'],
    hint: { text: '玉の頭にゃ', squares: ['5b'] },
    solution: ['G*5b'],
    review: 'ばっちりにゃ',
  },
  {
    title: '駒を取ろう',
    intro: 'i',
    playerSide: 'gote',
    goal: { type: 'capture', count: 3, pieces: ['fu', 'kyo'] },
    maxMoves: 8,
    cpuLevel: 'yasashii',
    cpuOpening: [['5a4a', '5a6a'], ['P*5e']],
    hint: { text: 'h' },
    solution: ['5c5d', '5a4a'],
  },
  {
    title: '守ろう',
    intro: 'i',
    playerSide: 'sente',
    goal: { type: 'survive', maxLoss: 3 },
    maxMoves: 10,
    cpuLevel: 'futsuu',
    hint: { text: 'h' },
    solution: ['5i4h'],
  },
  {
    title: '敵陣へ',
    intro: 'i',
    playerSide: 'sente',
    goal: { type: 'reach', piece: 'gin', squares: ['2c', '3c'], promote: true },
    maxMoves: 10,
    cpuLevel: 'hajimete',
    hint: { text: 'h' },
    solution: ['3h2g'],
  },
  {
    title: '囲い',
    intro: 'i',
    playerSide: 'sente',
    goal: {
      type: 'shape',
      placements: [
        { piece: 'ou', square: '2h' },
        { piece: 'gin', square: '3h' },
      ],
    },
    maxMoves: 12,
    cpuLevel: 'hajimete',
    hint: { text: 'h' },
    solution: ['5i4h'],
  },
]

describe('対局の下書き', () => {
  it('content → 下書き → content で元にもどる', () => {
    for (const content of contents) {
      expect(buildMatchContent(toMatchDraft(content))).toEqual(content)
      expect(validateMatchContent(buildMatchContent(toMatchDraft(content)))).toEqual([])
    }
  })

  it('形がくずれた content は空の下書き', () => {
    expect(toMatchDraft({ title: 1 })).toEqual(createEmptyMatchDraft())
  })

  it('空の下書きは検査で落ちる（題・一言・ヒント・お手本）', () => {
    const errors = validateMatchContent(buildMatchContent(createEmptyMatchDraft()))
    expect(errors).toContain('題を入力してください')
    expect(errors).toContain('ヒントの文を入力してください')
  })

  it('数でない手数は検査で落ちる', () => {
    const draft = { ...toMatchDraft(contents[0]), maxMoves: 'じゅう' }
    expect(validateMatchContent(buildMatchContent(draft)).length).toBe(1)
  })

  it('手番をあなたの側にそろえる', () => {
    expect(withTurn('4k4/9/9/9/9/9/9/9/4K4 b - 1', 'gote')).toBe('4k4/9/9/9/9/9/9/9/4K4 w - 1')
    expect(withTurn('4k4/9/9/9/9/9/9/9/4K4 w R2G 1', 'sente')).toBe('4k4/9/9/9/9/9/9/9/4K4 b R2G 1')
    expect(withTurn('4k4/9/9/9/9/9/9/9/4K4', 'sente')).toBe('4k4/9/9/9/9/9/9/9/4K4 b - 1')
  })
})
