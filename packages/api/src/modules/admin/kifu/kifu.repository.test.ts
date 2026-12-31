/**
 * 参考棋譜の絞り込み条件（Prisma の where）のテスト
 */

import { describe, expect, it } from 'vitest'

import { buildKifuWhere } from './kifu.repository.js'
import { listKifuQuerySchema } from './kifu.schema.js'

const where = (q: Record<string, string>) => buildKifuWhere(listKifuQuerySchema.parse(q))

describe('buildKifuWhere', () => {
  it('条件がなければ空', () => {
    expect(where({})).toEqual({})
  })

  it('戦型・囲いは、どちらかの側（any）か、先手・後手を選べる', () => {
    expect(where({ style: 'shiken' })).toEqual({
      AND: [{ OR: [{ senteStyle: 'shiken' }, { goteStyle: 'shiken' }] }],
    })
    expect(
      where({ style: 'naka', styleSide: 'gote', castle: 'fune', castleSide: 'sente' }),
    ).toEqual({
      AND: [{ goteStyle: 'naka' }, { senteCastle: 'fune' }],
    })
  })

  it('対局日は日本時間の日付で、to の日も含める', () => {
    expect(where({ from: '2025-01-01', to: '2025-01-31' })).toEqual({
      AND: [
        { playedAt: { gte: new Date('2024-12-31T15:00:00.000Z') } },
        { playedAt: { lt: new Date('2025-01-31T15:00:00.000Z') } },
      ],
    })
  })

  it('レーティングは両者とも（上限・下限）', () => {
    expect(where({ minRate: '3000', maxRate: '4000' })).toEqual({
      AND: [
        { senteRate: { gte: 3000 } },
        { goteRate: { gte: 3000 } },
        { senteRate: { lte: 4000 } },
        { goteRate: { lte: 4000 } },
      ],
    })
  })

  it('手数・勝敗・出典・対局者', () => {
    expect(
      where({ minMoves: '40', maxMoves: '120', result: 'gote', source: 'floodgate', q: 'gikou' }),
    ).toEqual({
      AND: [
        { source: 'floodgate' },
        { moveCount: { gte: 40 } },
        { moveCount: { lte: 120 } },
        { result: 'gote' },
        {
          OR: [
            { senteName: { contains: 'gikou', mode: 'insensitive' } },
            { goteName: { contains: 'gikou', mode: 'insensitive' } },
          ],
        },
      ],
    })
  })

  it('攻め方（どちらかの側・先手・後手）と、やねうら王の戦法で絞る', () => {
    expect(where({ attack: 'bougin' })).toEqual({
      AND: [{ OR: [{ senteAttack: 'bougin' }, { goteAttack: 'bougin' }] }],
    })
    expect(
      where({
        source: 'yaneuraou',
        strategy: 'shiken-vs-bougin',
        attack: 'naname_bougin',
        attackSide: 'sente',
      }),
    ).toEqual({
      AND: [
        { source: 'yaneuraou' },
        { senteAttack: 'naname_bougin' },
        { strategy: 'shiken-vs-bougin' },
      ],
    })
  })
})
