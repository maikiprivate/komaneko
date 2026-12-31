import { describe, expect, it } from 'vitest'

import { biasLabel, binomialTwoSided, divergencePlies, median } from './report.js'

describe('report の道具', () => {
  it('中央値', () => {
    expect(median([])).toBeNull()
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
  })

  it('二項検定（両側）', () => {
    expect(binomialTwoSided(10, 20)).toBeCloseTo(1, 5)
    expect(binomialTwoSided(20, 20)).toBeCloseTo(2 / 2 ** 20, 10)
    expect(binomialTwoSided(15, 20)).toBeCloseTo(0.0414, 3)
  })

  it('勝率の偏り', () => {
    expect(biasLabel(2, 1)).toBe('—')
    expect(biasLabel(10, 9)).toBe('なし')
    expect(biasLabel(16, 3)).toMatch(/^大きい/)
  })

  it('2局ずつ比べて、はじめて違う手になった手数', () => {
    expect(
      divergencePlies([
        ['a', 'b', 'c'],
        ['a', 'b', 'd'],
        ['a', 'x'],
      ]),
    ).toEqual([3, 2, 2])
  })
})
