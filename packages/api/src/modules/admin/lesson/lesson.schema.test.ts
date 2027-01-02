import { describe, expect, it } from 'vitest'

import {
  createCourseSchema,
  createLessonSchema,
  createProblemSchema,
  moveTreeSchema,
  updateCourseSchema,
  updateLessonSchema,
  updateProblemSchema,
} from './lesson.schema.js'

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

  it('正解ごとの解説（自分の手番）を受け入れ、相手の手番なら拒否する', () => {
    const moveTree = [['3f3e'], [{ move: '7f7e', explanation: '７六角の解説にゃ' }]]
    expect(moveTreeSchema.parse(moveTree)).toEqual(moveTree)
    const result = moveTreeSchema.safeParse([['7g7f', { move: '3c3d', explanation: 'x' }, '2g2f']])
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      '手順1の2手目: 正解ごとの解説は自分の手番にだけ書けます',
    )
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

describe('createProblemSchema のステップの種類', () => {
  it('種類を省略すると move（今までの問題と同じ）', () => {
    const result = createProblemSchema.parse({ sfen: SFEN, lessonId: LESSON_ID })
    expect(result.type).toBe('move')
    expect(result.content).toBeUndefined()
  })

  it('説明・クイズの中身を受け入れる', () => {
    const slide = createProblemSchema.parse({
      sfen: SFEN,
      lessonId: LESSON_ID,
      type: 'slide',
      content: {
        title: '美濃囲い',
        body: 'この形にゃ',
        diagram: {
          sfen: SFEN,
          range: { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 },
          highlights: [{ square: '2h', tone: 'strong' }],
          arrows: [{ from: '3i', to: '3h' }],
        },
      },
    })
    expect(slide.type).toBe('slide')

    const quiz = createProblemSchema.safeParse({
      sfen: SFEN,
      lessonId: LESSON_ID,
      type: 'quiz',
      content: {
        question: 'この囲いは？',
        choices: ['美濃', '舟'],
        answerIndex: 0,
        explanation: '',
      },
    })
    expect(quiz.success).toBe(true)
  })

  it('種類に合わない中身を拒否する', () => {
    expect(
      createProblemSchema.safeParse({ sfen: SFEN, lessonId: LESSON_ID, type: 'slide' }).success,
    ).toBe(false)
    expect(
      createProblemSchema.safeParse({
        sfen: SFEN,
        lessonId: LESSON_ID,
        type: 'move',
        content: { title: 'x', body: 'y' },
      }).success,
    ).toBe(false)
    expect(
      createProblemSchema.safeParse({
        sfen: SFEN,
        lessonId: LESSON_ID,
        type: 'quiz',
        content: { question: 'q', choices: ['a'], answerIndex: 0, explanation: '' },
      }).success,
    ).toBe(false)
    expect(
      createProblemSchema.safeParse({ sfen: SFEN, lessonId: LESSON_ID, type: 'video' }).success,
    ).toBe(false)
  })
})

describe('コースの公開状態（createCourseSchema / updateCourseSchema）', () => {
  it('アーカイブを受け付ける（管理画面・バックアップの形式とそろえる）', () => {
    expect(updateCourseSchema.parse({ status: 'archived' })).toEqual({ status: 'archived' })
    expect(createCourseSchema.parse({ title: 'A', status: 'archived' }).status).toBe('archived')
  })

  it('省略すると下書き', () => {
    expect(createCourseSchema.parse({ title: 'A' }).status).toBe('draft')
  })

  it('知らない値は、どの項目が悪いかわかるエラーにする', () => {
    const result = updateCourseSchema.safeParse({ status: 'deleted' })
    expect(result.success).toBe(false)
    expect(result.error?.flatten().fieldErrors.status).toEqual([
      '公開状態は draft・published・archived のどれかにしてください',
    ])
  })
})

describe('レッスンのハートの数（createLessonSchema / updateLessonSchema）', () => {
  const SECTION_ID = '00000000-0000-4000-8000-000000000001'

  it('0〜10 の整数と null（自動）を受け入れる', () => {
    for (const heartCost of [0, 1, 2, 10, null]) {
      expect(updateLessonSchema.safeParse({ heartCost }).success).toBe(true)
    }
    expect(
      createLessonSchema.safeParse({ title: 'a', sectionId: SECTION_ID, heartCost: 2 }).success,
    ).toBe(true)
  })

  it('省略できる（作るときは自動）', () => {
    const parsed = createLessonSchema.parse({ title: 'a', sectionId: SECTION_ID })
    expect(parsed.heartCost).toBeUndefined()
  })

  it('負の数・小数・11以上・文字は受け付けない', () => {
    for (const heartCost of [-1, 1.5, 11, '1']) {
      expect(updateLessonSchema.safeParse({ heartCost }).success).toBe(false)
    }
  })
})
