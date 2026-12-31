import { describe, expect, it } from 'vitest'

import type { GameSummary } from './generate.js'
import { toYaneuraouKifuData, yaneuraouSourceRef } from './import.js'

const KIF = `先手：やねうら王（水匠5） 居飛車・矢倉
後手：やねうら王（水匠5） 居飛車・矢倉
開始日時：2026/12/31 18:00:00
手合割：平手
手数----指手---------消費時間--
   1 ７六歩(77)
   2 ８四歩(83)
   3 投了
`

const summary = {
  strategy: 'yagura',
  strategyLabel: '相矢倉（金矢倉）',
  seed: 7,
  genMethod: '最初の7手を決め、45手目まで戦法の手にしぼる',
  genEval: 'やねうら王 532a60ff / 水匠5（nn.bin 768068f0）',
  settings: { nodes: 300000, margin: 150, randomUntil: 60, window: 40, maxPly: 256 },
  usi: '7g7f 8c8d',
} as unknown as GameSummary

describe('toYaneuraouKifuData', () => {
  it('出典は yaneuraou、戦法・作り方・局面数・種を入れる', () => {
    const data = toYaneuraouKifuData(summary, KIF)
    if (data instanceof Error) throw data
    expect(data).toMatchObject({
      source: 'yaneuraou',
      sourceRef: 'yaneuraou:yagura:7',
      sourceNote: 'やねうら王（自作）',
      strategy: 'yagura',
      strategyLabel: '相矢倉（金矢倉）',
      genNodes: 300000,
      genSeed: 7,
      genEval: 'やねうら王 532a60ff / 水匠5（nn.bin 768068f0）',
      tags: ['矢倉'],
      moveCount: 2,
      result: 'gote', // 3手目に先手が投了
    })
    expect(data.playedAt?.toISOString()).toBe('2026-12-31T09:00:00.000Z')
  })

  it('KIF とまとめの指し手が違えば Error', () => {
    expect(toYaneuraouKifuData({ ...summary, usi: '7g7f' }, KIF)).toBeInstanceOf(Error)
  })

  it('目印は戦法と種から作る', () => {
    expect(yaneuraouSourceRef('aigakari', 12)).toBe('yaneuraou:aigakari:12')
  })
})
