import { describe, expect, it } from 'vitest'

import { toSenteScore } from './generate.js'
import { openingPosition } from './opening-eval.js'
import { findStrategy } from './strategies/index.js'
import type { StrategyDef } from './strategy.js'

describe('しぼり終わりの評価値', () => {
  const def = { ...(findStrategy('yagura') as StrategyDef), restrictUntilPly: 3 }

  it('restrictUntilPly 手目まで指した局面と、そこで手番の側を返す', () => {
    expect(openingPosition(def, '7g7f 8c8d 6g6f 3c3d 2g2f')).toEqual({
      moves: ['7g7f', '8c8d', '6g6f'],
      side: 'gote',
    })
    expect(openingPosition({ ...def, restrictUntilPly: 4 }, '7g7f 8c8d 6g6f 3c3d 2g2f')?.side).toBe(
      'sente',
    )
  })

  it('手数が足りない棋譜は null', () => {
    expect(openingPosition(def, '7g7f 8c8d 6g6f')).toBeNull()
  })

  it('後手番の点数は符号を変えて先手から見る', () => {
    expect(toSenteScore(120, 'sente')).toBe(120)
    expect(toSenteScore(120, 'gote')).toBe(-120)
  })
})
