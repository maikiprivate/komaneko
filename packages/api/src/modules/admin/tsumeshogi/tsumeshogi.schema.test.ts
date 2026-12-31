import { describe, expect, it } from 'vitest'

import { createTsumeshogiSchema, tsumeshogiSfenSchema, usiMoveSchema } from './tsumeshogi.schema.js'

describe('tsumeshogi.schema', () => {
  it('SFEN の形（手数は省略可）', () => {
    expect(tsumeshogiSfenSchema.safeParse('7nl/7k1/9/7G1/9/9/9/9/9 b G').success).toBe(true)
    expect(tsumeshogiSfenSchema.safeParse('7nl/7k1/9/7G1/9/9/9/9/9 b 2G3p 1').success).toBe(true)
    expect(tsumeshogiSfenSchema.safeParse('7nl/7k1/9 b G').success).toBe(false)
    expect(tsumeshogiSfenSchema.safeParse('7nl/7k1/9/7G1/9/9/9/9/9 x -').success).toBe(false)
  })

  it('USI の手', () => {
    for (const m of ['7g7f', '2c2b+', 'G*2c', 'P*5e'])
      expect(usiMoveSchema.safeParse(m).success).toBe(true)
    for (const m of ['7g7', 'K*5e', '0a1b', 'g*2c'])
      expect(usiMoveSchema.safeParse(m).success).toBe(false)
  })

  it('手数は奇数、正解手順は手数と同じ長さ', () => {
    const base = { sfen: '7nl/7k1/9/7G1/9/9/9/9/9 b G' }
    expect(createTsumeshogiSchema.safeParse({ ...base, moveCount: 2 }).success).toBe(false)
    expect(
      createTsumeshogiSchema.safeParse({ ...base, moveCount: 3, solution: ['G*2c'] }).success,
    ).toBe(false)
    const ok = createTsumeshogiSchema.safeParse({ ...base, moveCount: 1, solution: ['G*2c'] })
    expect(ok.success && ok.data.status).toBe('draft')
  })
})
