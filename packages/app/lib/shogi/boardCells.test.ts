import { describe, expect, it } from 'vitest'

import { getCellHighlight, toOriginalCoord } from './boardCells'

const none = { selected: false, possible: false, lastFrom: false, lastTo: false, hint: false }

describe('toOriginalCoord', () => {
  it('先手視点はそのまま', () => {
    expect(toOriginalCoord(2, 7, 'sente')).toEqual({ row: 2, col: 7 })
  })
  it('後手視点は180度回す', () => {
    expect(toOriginalCoord(2, 7, 'gote')).toEqual({ row: 6, col: 1 })
  })
})

describe('getCellHighlight', () => {
  it('何も指定がなければどれも false', () => {
    expect(getCellHighlight(0, 0, 'sente', {})).toEqual(none)
  })

  it('選択・移動先・最後の手・ヒントを元の盤面の座標でくらべる', () => {
    const h = {
      selectedPosition: { row: 6, col: 2 },
      possibleMoves: [{ row: 5, col: 2 }],
      lastMove: { from: { row: 2, col: 2 }, to: { row: 3, col: 2 } },
      hintHighlight: { from: { row: 8, col: 4 }, to: { row: 7, col: 4 } },
    }
    expect(getCellHighlight(6, 2, 'sente', h)).toEqual({ ...none, selected: true })
    expect(getCellHighlight(5, 2, 'sente', h)).toEqual({ ...none, possible: true })
    expect(getCellHighlight(2, 2, 'sente', h)).toEqual({ ...none, lastFrom: true })
    expect(getCellHighlight(3, 2, 'sente', h)).toEqual({ ...none, lastTo: true })
    expect(getCellHighlight(8, 4, 'sente', h)).toEqual({ ...none, hint: true })
    // ヒントの移動先はハイライトしない（動かす駒だけ）
    expect(getCellHighlight(7, 4, 'sente', h)).toEqual(none)
  })

  it('後手視点では表示の座標を回してからくらべる', () => {
    const h = { selectedPosition: { row: 6, col: 2 } }
    expect(getCellHighlight(2, 6, 'gote', h)).toEqual({ ...none, selected: true })
    expect(getCellHighlight(6, 2, 'gote', h)).toEqual(none)
  })

  it('問題のヒントの見る場所（area）のマスを光らせる', () => {
    const h = {
      hintHighlight: {
        to: { row: 0, col: 4 },
        area: [
          { row: 0, col: 4 },
          { row: 1, col: 3 },
        ],
      },
    }
    expect(getCellHighlight(0, 4, 'sente', h)).toEqual({ ...none, hint: true })
    expect(getCellHighlight(1, 3, 'sente', h)).toEqual({ ...none, hint: true })
    expect(getCellHighlight(2, 2, 'sente', h)).toEqual(none)
  })

  it('駒打ちの最後の手（移動元なし）は移動先だけ', () => {
    const h = { lastMove: { to: { row: 4, col: 4 } } }
    expect(getCellHighlight(4, 4, 'sente', h)).toEqual({ ...none, lastTo: true })
  })
})
