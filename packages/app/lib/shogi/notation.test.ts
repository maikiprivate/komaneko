import { describe, expect, it } from 'vitest'

import { formatMove } from './notation'

describe('formatMove', () => {
  it('盤上の手', () => {
    expect(
      formatMove(
        {
          type: 'move',
          from: { row: 6, col: 2 },
          to: { row: 5, col: 2 },
          piece: 'fu',
          promote: false,
        },
        'sente',
      ),
    ).toBe('☗７六歩')
  })

  it('成る手', () => {
    expect(
      formatMove(
        {
          type: 'move',
          from: { row: 7, col: 1 },
          to: { row: 1, col: 7 },
          piece: 'kaku',
          promote: true,
        },
        'sente',
      ),
    ).toBe('☗２二角成')
  })

  it('打つ手', () => {
    expect(formatMove({ type: 'drop', to: { row: 4, col: 4 }, piece: 'kin' }, 'gote')).toBe(
      '☖５五金打',
    )
  })
})
