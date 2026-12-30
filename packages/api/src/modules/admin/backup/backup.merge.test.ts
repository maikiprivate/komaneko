import { describe, expect, it } from 'vitest'

import { matchItems } from './backup.merge.js'

const e = (id: string, order: number, title: string) => ({ id, order, title })
const n = (order: number, title: string) => ({ order, title })

describe('matchItems', () => {
  it('同じ並び・同じタイトルなら、そのまま同じ ID を使う', () => {
    const result = matchItems([e('a', 1, '歩'), e('b', 2, '香')], [n(1, '歩'), n(2, '香')])
    expect(result).toEqual({ matchedIds: ['a', 'b'], unusedIds: [] })
  })

  it('間にレッスンが入っても、タイトルで元の ID を使う', () => {
    const result = matchItems(
      [e('a', 1, '歩'), e('b', 2, '香')],
      [n(1, '歩'), n(2, '新しいレッスン'), n(3, '香')],
    )
    expect(result).toEqual({ matchedIds: ['a', null, 'b'], unusedIds: [] })
  })

  it('タイトルを直しただけなら、順番で元の ID を使う', () => {
    const result = matchItems([e('a', 1, '歩'), e('b', 2, '香')], [n(1, '歩の動き'), n(2, '香')])
    expect(result).toEqual({ matchedIds: ['a', 'b'], unusedIds: [] })
  })

  it('取り込む側にないものは消す', () => {
    const result = matchItems([e('a', 1, '歩'), e('b', 2, '香')], [n(1, '歩')])
    expect(result).toEqual({ matchedIds: ['a'], unusedIds: ['b'] })
  })

  it('同じタイトルが2つあるときは、タイトルでなく順番で対応づける', () => {
    const result = matchItems(
      [e('a', 1, 'おさらい'), e('b', 2, '歩'), e('c', 3, 'おさらい')],
      [n(1, 'おさらい'), n(2, '歩'), n(3, 'おさらい')],
    )
    expect(result).toEqual({ matchedIds: ['a', 'b', 'c'], unusedIds: [] })
  })

  it('並べ替えても、タイトルで元の ID を使う', () => {
    const result = matchItems([e('a', 1, '歩'), e('b', 2, '香')], [n(1, '香'), n(2, '歩')])
    expect(result).toEqual({ matchedIds: ['b', 'a'], unusedIds: [] })
  })
})
