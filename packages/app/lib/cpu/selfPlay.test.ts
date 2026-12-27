/**
 * CPU 同士の対局
 *
 * ふだんは少ない局数だけ。勝率の表は strength.test.ts（STRENGTH_GAMES を付けたときだけ動く）。
 */

import { describe, expect, it } from 'vitest'

import { createSeededRng } from './chooseMove'
import { CPU_LEVELS } from './levels'
import { matchUp, playCpuGame } from './selfPlay'

describe('CPU 同士の対局', () => {
  it('ひとつ上の段は、ひとつ下の段に勝ち越す（各2局）', () => {
    for (let i = 1; i < CPU_LEVELS.length; i++) {
      const r = matchUp(CPU_LEVELS[i].id, CPU_LEVELS[i - 1].id, 2, 1000 * i)
      expect(r.wins).toBeGreaterThan(r.losses)
    }
  }, 120_000)

  it('最後まで指しきれる（詰み・千日手・手数切れのどれかで終わる）', () => {
    const r = playCpuGame('tsuyome', 'tsuyome', createSeededRng(3))
    expect(['checkmate', 'sennichite', 'perpetualCheck', 'maxPlies']).toContain(r.reason)
  }, 120_000)
})
