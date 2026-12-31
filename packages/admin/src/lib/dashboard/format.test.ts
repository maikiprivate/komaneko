import { describe, expect, it } from 'vitest'

import {
  deltaOf,
  formatDelta,
  formatLongDate,
  formatShortDate,
  lastDays,
  niceScale,
  rateDeltaPoints,
} from './format'

describe('増減', () => {
  it('向きと差', () => {
    expect(deltaOf(31, 28)).toEqual({ diff: 3, direction: 'up' })
    expect(deltaOf(2, 5)).toEqual({ diff: -3, direction: 'down' })
    expect(deltaOf(4, 4)).toEqual({ diff: 0, direction: 'flat' })
  })
  it('表示', () => {
    expect(formatDelta(3)).toBe('▲3')
    expect(formatDelta(-1200)).toBe('▼1,200')
    expect(formatDelta(0)).toBe('±0')
  })
  it('正解率の差（ポイント）', () => {
    expect(rateDeltaPoints(0.75, 0.4)).toBe(35)
    expect(rateDeltaPoints(0.5, null)).toBeNull()
  })
})

describe('日付', () => {
  it('短い形・長い形', () => {
    expect(formatShortDate('2026-12-02')).toBe('12/2')
    expect(formatLongDate('2026-12-31')).toBe('12月31日（木）')
  })
})

describe('niceScale', () => {
  it('きりのよい上限ときざみ', () => {
    expect(niceScale(31)).toEqual({ max: 40, step: 20, ticks: [0, 20, 40] })
    expect(niceScale(7)).toEqual({ max: 10, step: 5, ticks: [0, 5, 10] })
    expect(niceScale(0)).toEqual({ max: 1, step: 1, ticks: [0, 1] })
    expect(niceScale(2).ticks.at(-1)).toBeGreaterThanOrEqual(2)
  })
  it('目盛りはいつも0から上限まで', () => {
    for (const max of [1, 3, 9, 54, 120, 999]) {
      const s = niceScale(max)
      expect(s.ticks[0]).toBe(0)
      expect(s.ticks.at(-1)).toBe(s.max)
      expect(s.max).toBeGreaterThanOrEqual(max)
    }
  })
})

describe('lastDays', () => {
  it('最後の n 件', () => {
    expect(lastDays([1, 2, 3, 4], 2)).toEqual([3, 4])
    expect(lastDays([1], 5)).toEqual([1])
  })
})
