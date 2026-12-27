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
  it('上の段はひとつ下の段に勝ち越す（隣どうし各4局の合計）', () => {
    // 隣の段の勝率は7〜8割に合わせてあるので、1組4局だと負け越すこともある。合計で見る
    let wins = 0
    let games = 0
    for (let i = 1; i < CPU_LEVELS.length; i++) {
      const r = matchUp(CPU_LEVELS[i].id, CPU_LEVELS[i - 1].id, 4, 1000 * i)
      wins += r.wins
      games += 4
    }
    expect(wins / games).toBeGreaterThan(0.6)
  }, 240_000)

  it('最後まで指しきれる（詰み・千日手・手数切れのどれかで終わる）', () => {
    const r = playCpuGame('tsuyoi', 'tsuyoi', createSeededRng(3))
    expect(['checkmate', 'sennichite', 'perpetualCheck', 'maxPlies']).toContain(r.reason)
  }, 120_000)
})
