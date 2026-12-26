import { describe, expect, it } from 'vitest'

import { createProblemSchema, moveTreeSchema, updateProblemSchema } from './lesson.schema.js'

const LESSON_ID = '00000000-0000-4000-8000-000000000000'
const SFEN = '9/9/9/9/9/9/9/9/9 b - 1'

describe('moveTreeSchema', () => {
  it('既存の形式（string[][]）を受け入れる', () => {
    expect(moveTreeSchema.safeParse([['7g7f'], ['5e5d', '5c5d', 'G*5c']]).success).toBe(true)
    expect(moveTreeSchema.safeParse([]).success).toBe(true)
  })

  it('pass（自分の手が続く）と手ごとの指示文を受け入れる', () => {
    const result = moveTreeSchema.safeParse([
      ['5i4h', 'pass', { move: '4h3h', instruction: 'もう1手にゃ' }],
    ])
    expect(result.success).toBe(true)
  })

  it('規則に合わない手順のエラー文を返す', () => {
    const result = moveTreeSchema.safeParse([['pass']])
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe('手順1の1手目: pass は相手の手番にだけ書けます')
  })
})

describe('createProblemSchema / updateProblemSchema', () => {
  it('moveTree を省略すると空にする', () => {
    const result = createProblemSchema.parse({ sfen: SFEN, lessonId: LESSON_ID })
    expect(result.moveTree).toEqual([])
  })

  it('新しい形式の moveTree を受け入れる', () => {
    const moveTree = [['B*3e', '5b4a', { move: '3e5c+', instruction: '飛車を取るにゃ' }]]
    expect(
      createProblemSchema.parse({ sfen: SFEN, lessonId: LESSON_ID, moveTree }).moveTree,
    ).toEqual(moveTree)
    expect(updateProblemSchema.parse({ moveTree }).moveTree).toEqual(moveTree)
  })

  it('無効な手は拒否する', () => {
    expect(updateProblemSchema.safeParse({ moveTree: [['7g7z']] }).success).toBe(false)
    expect(updateProblemSchema.safeParse({ moveTree: 'x' }).success).toBe(false)
  })

  it('更新で moveTree を省略してよい', () => {
    expect(updateProblemSchema.parse({ instruction: 'a' }).moveTree).toBeUndefined()
  })
})
