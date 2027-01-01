import { describe, expect, it } from 'vitest'

import type { ProblemData } from '../api/lessonTypes'
import { lessonDataHeartCost } from './heartCost'

const move = { type: 'move' } as ProblemData
const slide = { type: 'slide' } as ProblemData

describe('lessonDataHeartCost', () => {
  it('サーバーが返した数を使う（0・1・2）', () => {
    expect(lessonDataHeartCost({ heartCost: 0, usesHearts: false, problems: [move] })).toBe(0)
    expect(lessonDataHeartCost({ heartCost: 1, usesHearts: true, problems: [move] })).toBe(1)
    expect(lessonDataHeartCost({ heartCost: 2, usesHearts: true, problems: [move] })).toBe(2)
  })

  it('数を返さない古いサーバーは usesHearts で 1 か 0', () => {
    expect(lessonDataHeartCost({ usesHearts: true, problems: [slide] })).toBe(1)
    expect(lessonDataHeartCost({ usesHearts: false, problems: [move] })).toBe(0)
  })

  it('どちらも返さないときはステップと種類から決める', () => {
    expect(lessonDataHeartCost({ problems: [move] })).toBe(1)
    expect(lessonDataHeartCost({ problems: [slide] })).toBe(0)
    expect(lessonDataHeartCost({ problems: [move], kind: 'review' })).toBe(0)
  })

  it('おかしな数は使わない', () => {
    expect(lessonDataHeartCost({ heartCost: -1, usesHearts: true, problems: [move] })).toBe(1)
    expect(lessonDataHeartCost({ heartCost: 99, problems: [move] })).toBe(1)
  })
})
