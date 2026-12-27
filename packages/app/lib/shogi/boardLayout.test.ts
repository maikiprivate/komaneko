import { describe, expect, it } from 'vitest'

import { BOARD_VERTICAL_OVERHEAD, computeBoardLayout, getBoardHeight } from './boardLayout'

describe('getBoardHeight', () => {
  it('9マス分＋枠・筋の数字の高さ', () => {
    expect(getBoardHeight(36)).toBe(36 * 9 + BOARD_VERTICAL_OVERHEAD)
  })
})

describe('computeBoardLayout', () => {
  const standHeight = 40

  it('盤の下の領域がまだ測れていなければ、画面の幅から決める', () => {
    const layout = computeBoardLayout({ windowWidth: 402, areaHeight: null, standHeight })
    expect(layout.cellSize).toBe(Math.floor((402 - 48) / 9))
    expect(layout.boardWidth).toBe(layout.cellSize * 9 + 20)
  })

  it('高さが十分あれば、幅で決まる大きさのまま', () => {
    const layout = computeBoardLayout({ windowWidth: 402, areaHeight: 1000, standHeight })
    expect(layout.cellSize).toBe(39)
  })

  it('高さが足りなければ、駒台2つ・すき間・枠ごと入るようにマスを小さくする', () => {
    const areaHeight = 400
    const layout = computeBoardLayout({ windowWidth: 402, areaHeight, standHeight })
    const used = standHeight * 2 + 4 * 2 + getBoardHeight(layout.cellSize)
    expect(layout.cellSize).toBeLessThan(39)
    expect(used).toBeLessThanOrEqual(areaHeight)
    expect(standHeight * 2 + 4 * 2 + getBoardHeight(layout.cellSize + 1)).toBeGreaterThan(
      areaHeight,
    )
  })

  it('盤の下に置くもの（詰将棋の「1手目 / 3手詰め」など）の高さも差し引く', () => {
    const a = computeBoardLayout({ windowWidth: 402, areaHeight: 450, standHeight })
    const b = computeBoardLayout({
      windowWidth: 402,
      areaHeight: 450,
      standHeight,
      reservedHeight: 48,
    })
    expect(b.cellSize).toBeLessThan(a.cellSize)
  })

  it('どんなに狭くても最小の大きさより小さくしない', () => {
    const layout = computeBoardLayout({ windowWidth: 402, areaHeight: 100, standHeight })
    expect(layout.cellSize).toBe(24)
  })
})
