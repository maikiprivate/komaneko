import { describe, expect, it } from 'vitest'

import { buildOnePointDiagram } from './onePointDiagram'

describe('buildOnePointDiagram', () => {
  it('draws the gold general: six squares, the two back diagonals blocked', () => {
    expect(buildOnePointDiagram('kin')).toEqual({
      label: '金',
      cells: [
        ['movable', 'movable', 'movable'],
        ['movable', 'piece', 'movable'],
        ['blocked', 'movable', 'blocked'],
      ],
    })
  })

  it('draws the silver general: forward three and the back diagonals', () => {
    expect(buildOnePointDiagram('gin')?.cells).toEqual([
      ['movable', 'movable', 'movable'],
      ['blocked', 'piece', 'blocked'],
      ['movable', 'blocked', 'movable'],
    ])
  })

  it('draws the pawn: only straight forward', () => {
    expect(buildOnePointDiagram('fu')?.cells).toEqual([
      ['blocked', 'movable', 'blocked'],
      ['blocked', 'piece', 'blocked'],
      ['blocked', 'blocked', 'blocked'],
    ])
  })

  it('draws the king in all eight directions', () => {
    const diagram = buildOnePointDiagram('ou')
    expect(diagram?.label).toBe('王')
    expect(diagram?.cells.flat().filter((c) => c === 'movable')).toHaveLength(8)
  })

  it('draws promoted minor pieces like the gold, with a one-letter label', () => {
    for (const piece of ['to', 'narikyo', 'narikei', 'narigin'] as const) {
      const diagram = buildOnePointDiagram(piece)
      expect(diagram?.cells).toEqual(buildOnePointDiagram('kin')?.cells)
      expect(diagram?.label).toHaveLength(1)
    }
  })

  it('gives no diagram for pieces that reach beyond the 3x3 (knight, lance, rook, bishop and their promotions)', () => {
    for (const piece of ['kei', 'kyo', 'hi', 'kaku', 'ryu', 'uma'] as const) {
      expect(buildOnePointDiagram(piece)).toBeNull()
    }
  })
})
