/**
 * 段の強さの確かめ（勝率の表）
 *
 * 時間がかかるので、STRENGTH_GAMES を付けたときだけ動く。
 *   STRENGTH_GAMES=20 npx vitest run lib/cpu/strength.test.ts
 *
 * 新しい段どうしと、新しい段と以前の CPU（legacy/）の組み合わせを、先後を入れ替えて指す。
 */

import { describe, it } from 'vitest'

import { chooseMove as legacyChooseMove } from './legacy/chooseMove'
import type { CpuLevelId as LegacyLevelId } from './legacy/levels'
import { CPU_LEVELS } from './levels'
import { type CpuPlayer, levelPlayer, matchUp } from './selfPlay'

const GAMES = Number(process.env.STRENGTH_GAMES ?? 0)

function legacyPlayer(id: LegacyLevelId): CpuPlayer {
  return {
    name: `以前の${id}`,
    choose: (state, _game, rng) => legacyChooseMove(state, id, { rng }),
  }
}

const LEGACY_IDS: LegacyLevelId[] = ['hajimete', 'yasashii', 'futsuu', 'tsuyome']

describe.runIf(GAMES > 0)('勝率の表', () => {
  it(
    '新しい段どうし・新しい段と以前の段',
    () => {
      const players: CpuPlayer[] = [
        ...CPU_LEVELS.map((l) => ({ ...levelPlayer(l.id), name: l.label })),
        ...LEGACY_IDS.map(legacyPlayer),
      ]
      const rows: string[] = []
      for (let i = 0; i < CPU_LEVELS.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
          const r = matchUp(players[i], players[j], GAMES, 7000 + i * 100 + j)
          rows.push(
            `${players[i].name} 対 ${players[j].name}: ${r.wins}勝 ${r.losses}敗 ${r.draws}分`,
          )
        }
      }
      console.log(rows.join('\n'))
    },
    24 * 3_600_000,
  )
})
