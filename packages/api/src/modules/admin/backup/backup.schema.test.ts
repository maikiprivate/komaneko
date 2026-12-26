import { describe, expect, it } from 'vitest'

import { lessonFullExportSchema } from './backup.schema.js'

function exportData(moveTree: unknown, extra: Record<string, unknown> = {}) {
  return {
    meta: { version: '1.0', exportedAt: '2026-12-26T00:00:00.000Z', type: 'lesson', count: 1 },
    items: [
      {
        order: 1,
        title: 'コース',
        description: '',
        status: 'draft',
        sections: [
          {
            order: 1,
            title: 'セクション',
            lessons: [
              {
                order: 1,
                title: 'レッスン',
                problems: [
                  {
                    order: 1,
                    sfen: '9/9/9/9/9/9/9/9/9 b - 1',
                    playerTurn: 'black',
                    ...(moveTree === undefined ? {} : { moveTree }),
                    instruction: '',
                    explanation: '',
                    ...extra,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  }
}

describe('lessonFullExportSchema の moveTree', () => {
  it('既存の取り込みファイル（string[][]）を受け入れる', () => {
    expect(lessonFullExportSchema.safeParse(exportData([['7g7f']])).success).toBe(true)
  })

  it('moveTree がない問題は空の手順にする', () => {
    const result = lessonFullExportSchema.parse(exportData(undefined))
    expect(result.items[0]?.sections[0]?.lessons[0]?.problems[0]?.moveTree).toEqual([])
  })

  it('連続手（pass）と手ごとの指示文を受け入れる', () => {
    const moveTree = [['5i4h', 'pass', { move: '4h3h', instruction: 'もう1手にゃ' }]]
    const result = lessonFullExportSchema.parse(exportData(moveTree))
    expect(result.items[0]?.sections[0]?.lessons[0]?.problems[0]?.moveTree).toEqual(moveTree)
  })

  it('規則に合わない手順は、どの問題かが分かるエラーにする', () => {
    const result = lessonFullExportSchema.safeParse(
      exportData([['7g7f', { move: '3c3d', instruction: 'x' }, '2g2f']]),
    )
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      'items.0.sections.0.lessons.0.problems.0.moveTree: 手順1の2手目: 指示文は自分の手番にだけ書けます',
    )
  })

  it('形式の違う moveTree（文字列など）を拒否する', () => {
    expect(lessonFullExportSchema.safeParse(exportData('7g7f')).success).toBe(false)
  })
})
