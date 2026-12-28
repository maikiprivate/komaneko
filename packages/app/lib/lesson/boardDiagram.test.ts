import { describe, expect, it } from 'vitest'

import { buildDiagramGrid, describeDiagram } from './boardDiagram'

// 美濃囲い（玉２八・銀３八・金４九・金５八）
const MINO = '9/9/9/9/9/4P4/5PPPP/4G1SK1/5G1NL b - 1'

describe('buildDiagramGrid', () => {
  it('範囲を省略すると盤全体', () => {
    const grid = buildDiagramGrid({ sfen: MINO })
    expect(grid.cols).toBe(9)
    expect(grid.rows).toBe(9)
    expect(grid.fileLabels[0]).toBe('9')
    expect(grid.rankLabels[8]).toBe('九')
  })

  it('範囲だけを切り出す（筋5〜1・段6〜9）', () => {
    const grid = buildDiagramGrid({
      sfen: MINO,
      range: { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 },
      highlights: [{ square: '2h', tone: 'strong' }],
    })
    expect(grid.cols).toBe(5)
    expect(grid.rows).toBe(4)
    expect(grid.fileLabels).toEqual(['5', '4', '3', '2', '1'])
    expect(grid.rankLabels).toEqual(['六', '七', '八', '九'])
    // 八段（row 2）の２筋（col 3）に玉
    const king = grid.cells[2]?.[3]
    expect(king?.square).toBe('2h')
    expect(king?.piece).toEqual({ type: 'ou', owner: 'sente' })
    expect(king?.tone).toBe('strong')
    // 六段の５筋に歩
    expect(grid.cells[0]?.[0]?.piece?.type).toBe('fu')
    expect(grid.cells[0]?.[1]?.piece).toBeNull()
  })

  it('矢印を切り出した中の位置にする。範囲の外の矢印は描かない', () => {
    const grid = buildDiagramGrid({
      sfen: MINO,
      range: { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 },
      arrows: [
        { from: '1f', to: '1g' },
        { from: '9a', to: '1g' },
      ],
    })
    expect(grid.arrows).toEqual([{ from: { col: 4, row: 0 }, to: { col: 4, row: 1 } }])
  })

  it('読み上げ用の説明', () => {
    const grid = buildDiagramGrid({
      sfen: MINO,
      range: { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 },
    })
    expect(describeDiagram(grid)).toBe('盤の図（5〜1筋、六〜九段、駒11枚）')
  })
})
