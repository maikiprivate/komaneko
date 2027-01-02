import { describe, expect, it } from 'vitest'

import {
  courseExportSchema,
  lessonFullExportSchema,
  uploadImportQuerySchema,
} from './backup.schema.js'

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

  it('正解ごとの解説を取り込める（書き出したまま戻る）', () => {
    const moveTree = [['3f3e'], [{ move: '7f7e', explanation: '７六角の解説にゃ' }]]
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

describe('lessonFullExportSchema のステップの種類', () => {
  const problemOf = (data: unknown) =>
    lessonFullExportSchema.parse(data).items[0]?.sections[0]?.lessons[0]?.problems[0]

  it('種類のない今までのファイルは move にする', () => {
    expect(problemOf(exportData([['7g7f']]))?.type).toBe('move')
  })

  it('説明・クイズを受け入れる', () => {
    const slide = problemOf(
      exportData([], {
        type: 'slide',
        content: {
          title: '美濃囲い',
          body: 'この形にゃ',
          diagram: { sfen: '9/9/9/9/9/9/9/9/9 b - 1' },
        },
      }),
    )
    expect(slide?.type).toBe('slide')
    expect(slide?.content).toMatchObject({ title: '美濃囲い' })

    const quiz = problemOf(
      exportData([], {
        type: 'quiz',
        content: {
          question: 'この囲いは？',
          choices: ['美濃', '舟'],
          answerIndex: 1,
          explanation: '',
        },
      }),
    )
    expect(quiz?.type).toBe('quiz')
  })

  it('対局（後手番も）を受け入れ、中身の正しくない対局は取り込まない', () => {
    const content = {
      title: '頭金で詰ませよう',
      intro: '駒猫の玉を詰ましてみるにゃ',
      playerSide: 'gote',
      goal: { type: 'mate' },
      maxMoves: 5,
      cpuLevel: 'hajimete',
      cpuPieces: ['ou'],
      hint: { text: '玉の頭を見るにゃ' },
      solution: ['G*5h'],
    }
    const match = problemOf(
      exportData([], {
        type: 'match',
        playerTurn: 'white',
        sfen: '9/9/9/9/9/9/9/9/4K4 w g 1',
        content,
      }),
    )
    expect(match?.type).toBe('match')
    expect(match?.playerTurn).toBe('white')
    expect(match?.content).toMatchObject({ goal: { type: 'mate' } })

    const bad = lessonFullExportSchema.safeParse(
      exportData([], { type: 'match', content: { ...content, maxMoves: 0 } }),
    )
    expect(bad.success).toBe(false)
  })

  it('中身の正しくないステップは、どの問題かが分かるエラーにする', () => {
    const result = lessonFullExportSchema.safeParse(
      exportData([], { type: 'quiz', content: { question: 'q', choices: ['a'], answerIndex: 0 } }),
    )
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toMatch(
      /^items\.0\.sections\.0\.lessons\.0\.problems\.0: /,
    )
  })
})

describe('lessonFullExportSchema のレッスンの種類（kind）', () => {
  const withKind = (kind: unknown) => {
    const data = exportData([['7g7f']])
    const lesson = data.items[0]?.sections[0]?.lessons[0] as Record<string, unknown>
    if (kind !== undefined) lesson.kind = kind
    return data
  }
  const kindOf = (data: unknown) =>
    lessonFullExportSchema.parse(data).items[0]?.sections[0]?.lessons[0]?.kind

  it('省略したら normal（今までのファイル）', () => {
    expect(kindOf(withKind(undefined))).toBe('normal')
  })

  it('review（おさらい）を受け入れる', () => {
    expect(kindOf(withKind('review'))).toBe('review')
  })

  it('知らない種類は取り込まない', () => {
    expect(lessonFullExportSchema.safeParse(withKind('weak')).success).toBe(false)
  })
})

describe('lessonFullExportSchema のハートの数（heartCost）', () => {
  const withCost = (heartCost: unknown) => {
    const data = exportData([['7g7f']])
    const lesson = data.items[0]?.sections[0]?.lessons[0] as Record<string, unknown>
    if (heartCost !== undefined) lesson.heartCost = heartCost
    return data
  }
  const costOf = (data: unknown) =>
    lessonFullExportSchema.parse(data).items[0]?.sections[0]?.lessons[0]?.heartCost

  it('省略したら書かない（自動。今までのファイル・自動生成のファイル）', () => {
    expect(costOf(withCost(undefined))).toBeUndefined()
  })

  it('0〜10 と null を受け入れる', () => {
    expect(costOf(withCost(0))).toBe(0)
    expect(costOf(withCost(2))).toBe(2)
    expect(costOf(withCost(null))).toBeNull()
  })

  it('範囲の外・小数は取り込まない', () => {
    expect(lessonFullExportSchema.safeParse(withCost(11)).success).toBe(false)
    expect(lessonFullExportSchema.safeParse(withCost(-1)).success).toBe(false)
    expect(lessonFullExportSchema.safeParse(withCost(0.5)).success).toBe(false)
  })
})

describe('uploadImportQuerySchema（アップロードの取り込みのクエリ）', () => {
  it('dryRun を省くと実際に取り込む（false）', () => {
    expect(uploadImportQuerySchema.parse({})).toEqual({ duplicateAction: 'skip', dryRun: false })
  })

  it('dryRun=true / 1 で試しに取り込む', () => {
    expect(uploadImportQuerySchema.parse({ dryRun: 'true' }).dryRun).toBe(true)
    expect(uploadImportQuerySchema.parse({ dryRun: '1', duplicateAction: 'overwrite' })).toEqual({
      duplicateAction: 'overwrite',
      dryRun: true,
    })
  })

  it('打ち間違いは受け付けない（黙って書き込まない）', () => {
    expect(uploadImportQuerySchema.safeParse({ dryRun: 'yes' }).success).toBe(false)
    expect(uploadImportQuerySchema.safeParse({ duplicateAction: 'overwrit' }).success).toBe(false)
  })
})

describe('コースの公開状態（courseExportSchema）', () => {
  it('アーカイブを受け付け、知らない値は受け付けない', () => {
    const base = { order: 1, title: 'A', description: '', sections: [] }
    expect(courseExportSchema.safeParse({ ...base, status: 'archived' }).success).toBe(true)
    expect(courseExportSchema.safeParse({ ...base, status: 'hidden' }).success).toBe(false)
  })
})

describe('変わらない目印（key）', () => {
  function withLessonKeys(...keys: (string | undefined)[]) {
    const data = exportData([])
    const section = data.items[0]?.sections[0]
    const lesson = section?.lessons[0]
    if (!section || !lesson) throw new Error('fixture')
    section.lessons = keys.map((key, i) => ({ ...lesson, order: i + 1, ...(key && { key }) }))
    return data
  }

  it('key は省略できる（今までのファイル）', () => {
    expect(lessonFullExportSchema.safeParse(withLessonKeys(undefined, undefined)).success).toBe(
      true,
    )
  })

  it('key があれば書き出したまま読む', () => {
    const result = lessonFullExportSchema.parse(withLessonKeys('a', 'b'))
    expect(result.items[0]?.sections[0]?.lessons.map((l) => l.key)).toEqual(['a', 'b'])
  })

  it('同じ key が2つあるファイルは受けつけない', () => {
    expect(lessonFullExportSchema.safeParse(withLessonKeys('a', 'a')).success).toBe(false)
  })

  it('空の key は受けつけない', () => {
    expect(lessonFullExportSchema.safeParse(withLessonKeys('')).success).toBe(true)
    const data = withLessonKeys('x')
    const lesson = data.items[0]?.sections[0]?.lessons[0] as Record<string, unknown>
    lesson.key = ''
    expect(lessonFullExportSchema.safeParse(data).success).toBe(false)
  })
})
