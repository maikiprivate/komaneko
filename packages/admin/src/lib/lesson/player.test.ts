import { describe, expect, it } from 'vitest'

import type { ApiCourse, ApiLesson, ApiProblem } from '../../api/lesson'
import {
  buildPlayerLesson,
  findLesson,
  lessonPlayPath,
  listCourseLessons,
  parseStepParam,
  playIndexForStep,
  previewStepNumber,
} from './player'

function problem(id: string, over: Partial<ApiProblem>): ApiProblem {
  return {
    id,
    order: 0,
    sfen: '9/9/9/9/9/9/4P4/9/9 b - 1',
    playerTurn: 'black',
    moveTree: [['5g5f']],
    instruction: '歩を進めるにゃ',
    explanation: '',
    type: 'move',
    content: null,
    lessonId: 'l1',
    createdAt: '',
    updatedAt: '',
    ...over,
  }
}

const slide = (id: string) =>
  problem(id, { type: 'slide', moveTree: [], content: { title: '囲い', body: '王を守る形にゃ' } })
const quiz = (id: string) =>
  problem(id, {
    type: 'quiz',
    moveTree: [],
    content: { question: '名前は？', choices: ['美濃', '舟'], answerIndex: 0, explanation: '' },
  })

function lesson(id: string, problems: ApiProblem[], over: Partial<ApiLesson> = {}): ApiLesson {
  return {
    id,
    order: 0,
    title: `レッスン${id}`,
    kind: 'normal',
    heartCost: null,
    sectionId: 's',
    problems,
    createdAt: '',
    updatedAt: '',
    ...over,
  }
}

describe('buildPlayerLesson', () => {
  it('アプリの読み込みで、説明・クイズ・指す問題を解く画面の形にする', () => {
    const p = buildPlayerLesson(lesson('l1', [slide('a'), quiz('b'), problem('c', {})]))
    expect(p.lesson?.problems.map((x) => x.kind ?? 'move')).toEqual(['slide', 'quiz', 'move'])
    expect(p.lesson?.problems[2].correctSequences[0]).toEqual([
      { type: 'move', from: { row: 6, col: 4 }, to: { row: 5, col: 4 } },
    ])
    expect(p.stepNumbers).toEqual([1, 2, 3])
    expect(p.skipped).toEqual([])
    expect(p.heartCost).toBe(1)
    expect(p.hasMoveSteps).toBe(true)
    expect(p.isReview).toBe(false)
  })

  it('アプリが飛ばすステップ（手順を読めない・中身が足りない）を数える', () => {
    const p = buildPlayerLesson(
      lesson('l1', [
        slide('a'),
        problem('bad', { moveTree: [['zz']] }),
        problem('emptySlide', { type: 'slide', moveTree: [], content: { title: '', body: '' } }),
        problem('c', {}),
      ]),
    )
    expect(p.stepNumbers).toEqual([1, 4])
    expect(p.skipped).toEqual([
      { stepNumber: 2, type: 'move' },
      { stepNumber: 3, type: 'slide' },
    ])
  })

  it('出るステップがなければ lesson は null', () => {
    expect(buildPlayerLesson(lesson('l1', [])).lesson).toBeNull()
  })

  it('ハートの数はアプリと同じ決め方（座学・おさらいは0、決めてあればその数）', () => {
    expect(buildPlayerLesson(lesson('l1', [slide('a'), quiz('b')])).heartCost).toBe(0)
    const review = buildPlayerLesson(lesson('l1', [problem('a', {})], { kind: 'review' }))
    expect(review.heartCost).toBe(0)
    expect(review.isReview).toBe(true)
    expect(buildPlayerLesson(lesson('l1', [slide('a')], { heartCost: 3 })).heartCost).toBe(3)
  })
})

describe('playIndexForStep', () => {
  it('ステップ番号から解く順。出ないステップならそのあと、なければ最後', () => {
    const numbers = [1, 4, 5]
    expect(playIndexForStep(numbers, 1)).toBe(0)
    expect(playIndexForStep(numbers, 2)).toBe(1)
    expect(playIndexForStep(numbers, 5)).toBe(2)
    expect(playIndexForStep(numbers, 9)).toBe(2)
    expect(playIndexForStep(numbers, null)).toBe(0)
    expect(playIndexForStep([], 3)).toBe(0)
  })
})

describe('parseStepParam', () => {
  it('1 以上の整数だけ読む', () => {
    expect(parseStepParam('3')).toBe(3)
    expect(parseStepParam('0')).toBeNull()
    expect(parseStepParam('-1')).toBeNull()
    expect(parseStepParam('1.5')).toBeNull()
    expect(parseStepParam('abc')).toBeNull()
    expect(parseStepParam(null)).toBeNull()
  })
})

describe('コースの中のレッスン', () => {
  const course = {
    id: 'c1',
    title: 'コース',
    sections: [
      { id: 's1', title: 'A', lessons: [lesson('l1', []), lesson('l2', [])] },
      { id: 's2', title: 'B', lessons: [lesson('l3', [])] },
    ],
  } as unknown as ApiCourse

  it('セクションをまたいで順に並べ、「1-2」の番号を付ける', () => {
    expect(listCourseLessons(course).map((p) => `${p.label}:${p.lesson.id}`)).toEqual([
      '1-1:l1',
      '1-2:l2',
      '2-1:l3',
    ])
  })

  it('前・次のレッスン（セクションをまたぐ）', () => {
    const found = findLesson([course], 'l2')
    expect(found?.place.label).toBe('1-2')
    expect(found?.prev?.lesson.id).toBe('l1')
    expect(found?.next?.lesson.id).toBe('l3')
    expect(findLesson([course], 'l1')?.prev).toBeNull()
    expect(findLesson([course], 'l3')?.next).toBeNull()
    expect(findLesson([course], 'nope')).toBeNull()
  })

  it('解く画面の URL', () => {
    expect(lessonPlayPath('l1')).toBe('/lessons/play/l1')
    expect(lessonPlayPath('l1', 3)).toBe('/lessons/play/l1?step=3')
  })
})

describe('previewStepNumber', () => {
  it('保存したステップだけなら、選んでいる位置の番号', () => {
    const problems = [{}, {}, {}]
    expect(previewStepNumber(problems, 0)).toBe(1)
    expect(previewStepNumber(problems, 2)).toBe(3)
  })

  it('前にある保存していないステップは数えない', () => {
    expect(previewStepNumber([{ isNew: true }, {}, {}], 2)).toBe(2)
  })

  it('選んでいるのが新しいステップなら、そのあとの保存したステップ', () => {
    expect(previewStepNumber([{}, { isNew: true }, {}], 1)).toBe(2)
  })

  it('新しいステップが最後なら、保存した最後のステップ', () => {
    expect(previewStepNumber([{}, {}, { isNew: true }], 2)).toBe(2)
  })

  it('保存したステップがなければ null', () => {
    expect(previewStepNumber([{ isNew: true }], 0)).toBeNull()
    expect(previewStepNumber([], 0)).toBeNull()
  })
})
