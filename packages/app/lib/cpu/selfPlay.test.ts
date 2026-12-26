/**
 * CPU 同士の対局
 *
 * ふだんは少ない局数だけ。SELFPLAY_GAMES=20 などを付けると、各組み合わせをその局数指して勝率を出す。
 *   SELFPLAY_GAMES=20 npx vitest run lib/cpu/selfPlay.test.ts
 */

import { describe, expect, it } from 'vitest'

import { createSeededRng } from './chooseMove'
import { CPU_LEVELS, type CpuLevelId } from './levels'
import { playCpuGame } from './selfPlay'

const LEVEL_IDS = CPU_LEVELS.map((l) => l.id)

/** stronger が weaker に何局勝ったか（先後を入れ替えて games 局） */
function matchUp(stronger: CpuLevelId, weaker: CpuLevelId, games: number, seed: number) {
  let wins = 0
  let losses = 0
  let draws = 0
  let maxThinkMs = 0
  let totalPlies = 0
  for (let i = 0; i < games; i++) {
    const rng = createSeededRng(seed + i)
    const strongerIsSente = i % 2 === 0
    const result = strongerIsSente
      ? playCpuGame(stronger, weaker, rng)
      : playCpuGame(weaker, stronger, rng)
    maxThinkMs = Math.max(maxThinkMs, result.maxThinkMs)
    totalPlies += result.plies
    if (result.winner === null) draws++
    else if ((result.winner === 'sente') === strongerIsSente) wins++
    else losses++
  }
  return { wins, losses, draws, maxThinkMs, avgPlies: Math.round(totalPlies / games) }
}

const GAMES = Number(process.env.SELFPLAY_GAMES ?? 0)

describe('CPU 同士の対局', () => {
  it('「はじめて」より上の段階は「はじめて」に負けない（各2局）', () => {
    for (let i = 1; i < LEVEL_IDS.length; i++) {
      const r = matchUp(LEVEL_IDS[i], 'hajimete', 2, 1000 * i)
      expect(r.losses).toBe(0)
      expect(r.wins).toBeGreaterThanOrEqual(1)
    }
  }, 120_000)

  it('「つよめ」は「ふつう」に勝ち越す（4局）', () => {
    const r = matchUp('tsuyome', 'futsuu', 4, 500)
    expect(r.wins).toBeGreaterThan(r.losses)
  }, 120_000)

  it.runIf(GAMES > 0)(
    '勝率の表',
    () => {
      const rows: string[] = []
      for (let i = 0; i < LEVEL_IDS.length; i++) {
        for (let j = 0; j < i; j++) {
          const r = matchUp(LEVEL_IDS[i], LEVEL_IDS[j], GAMES, 7000 + i * 100 + j * 10)
          rows.push(
            `${LEVEL_IDS[i]} vs ${LEVEL_IDS[j]}: ${r.wins}勝 ${r.losses}敗 ${r.draws}分 （平均${r.avgPlies}手、1手の最長 ${r.maxThinkMs}ms）`,
          )
        }
      }
      console.log(rows.join('\n'))
    },
    3_600_000,
  )
})
