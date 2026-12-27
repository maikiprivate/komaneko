/**
 * 段の強さの確かめ（勝率の表）
 *
 * 時間がかかるので、STRENGTH_GAMES を付けたときだけ動く。
 *   STRENGTH_GAMES=20 npx vitest run lib/cpu/strength.test.ts
 *
 * 段どうしのすべての組み合わせを、先後を入れ替えて指す。
 * 隣の段どうしは、上の段がだいたい7〜8割勝つのが目安。
 */

import { describe, it } from 'vitest'

import { CPU_LEVELS } from './levels'
import { type CpuPlayer, levelPlayer, matchUp } from './selfPlay'

const GAMES = Number(process.env.STRENGTH_GAMES ?? 0)

describe.runIf(GAMES > 0)('勝率の表', () => {
  it(
    '段どうし',
    () => {
      const players: CpuPlayer[] = CPU_LEVELS.map((l) => ({ ...levelPlayer(l.id), name: l.label }))
      const rows: string[] = []
      for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
          const r = matchUp(players[j], players[i], GAMES, 7000 + i * 100 + j)
          rows.push(
            `${players[j].name} 対 ${players[i].name}: ${r.wins}勝 ${r.losses}敗 ${r.draws}分`,
          )
        }
      }
      console.log(rows.join('\n'))
    },
    24 * 3_600_000,
  )
})
