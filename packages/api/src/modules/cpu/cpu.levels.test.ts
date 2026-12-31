/**
 * 候補手の選び方のテスト
 */

import { describe, expect, it } from 'vitest'

import { MATE_BOUND, pickCandidate } from './cpu.levels.js'
import { MATE_SCORE, type UsiCandidate } from './usi-engine.js'

const c = (move: string, score: number, rank = 1): UsiCandidate => ({
  rank,
  score,
  move,
  pv: [move],
  depth: 1,
})

describe('pickCandidate', () => {
  const candidates = [c('a', 100, 1), c('b', 60, 2), c('c', -300, 3), c('d', -2000, 4)]

  it('温度 0 なら、いちばんよい手', () => {
    expect(pickCandidate(candidates, { temperature: 0, maxLoss: 1000 }, () => 0.99)?.move).toBe('a')
  })

  it('損の上限より悪い手は選ばない', () => {
    const picked = new Set<string>()
    for (let i = 0; i < 100; i++) {
      picked.add(
        pickCandidate(candidates, { temperature: 10_000, maxLoss: 450 }, () => i / 100)?.move ?? '',
      )
    }
    expect([...picked].sort()).toEqual(['a', 'b', 'c'])
  })

  it('点数の差が大きいほど選ばれにくい', () => {
    const counts: Record<string, number> = {}
    for (let i = 0; i < 1000; i++) {
      const m =
        pickCandidate(candidates, { temperature: 100, maxLoss: 1000 }, () => i / 1000)?.move ?? ''
      counts[m] = (counts[m] ?? 0) + 1
    }
    expect(counts.a).toBeGreaterThan(counts.b ?? 0)
    expect(counts.b).toBeGreaterThan(counts.c ?? 0)
    expect(counts.d).toBeUndefined()
  })

  it('詰ませられるときは必ず詰ませる', () => {
    const mate = [c('m', MATE_SCORE - 3, 1), c('x', MATE_BOUND - 1, 2), c('y', 500, 3)]
    for (const r of [0, 0.5, 0.99]) {
      expect(pickCandidate(mate, { temperature: 100_000, maxLoss: 1e9 }, () => r)?.move).toBe('m')
    }
  })

  it('候補がなければ null', () => {
    expect(pickCandidate([], { temperature: 100, maxLoss: 100 }, () => 0)).toBeNull()
  })
})
