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

describe('matchItems（key）', () => {
  const ek = (id: string, order: number, title: string, key: string) => ({ id, order, title, key })
  const nk = (order: number, title: string, key?: string) => ({ order, title, key })

  it('key が同じなら、名前・順番が変わっても同じ ID', () => {
    const result = matchItems(
      [ek('a', 1, '歩', 'k-fu'), ek('b', 2, '香', 'k-kyo')],
      [nk(1, '香（直した）', 'k-kyo'), nk(2, '歩の動き', 'k-fu')],
    )
    expect(result).toEqual({ matchedIds: ['b', 'a'], unusedIds: [] })
  })

  it('key のないファイルは今までどおり名前・順番で照らし合わせる', () => {
    const result = matchItems([ek('a', 1, '歩', 'k-fu')], [nk(1, '歩')])
    expect(result).toEqual({ matchedIds: ['a'], unusedIds: [] })
  })

  it('ほかで使う key（claimed）の行は、名前・順番では選ばない', () => {
    const result = matchItems([ek('a', 1, '歩', 'k-fu')], [nk(1, '歩', 'k-new')], {
      claimedKeys: new Set(['k-fu', 'k-new']),
    })
    expect(result).toEqual({ matchedIds: [null], unusedIds: ['a'] })
  })

  it('DB の別の場所・控えにある key（known）の取り込む側は、名前・順番では照らし合わせない', () => {
    const result = matchItems([ek('a', 1, '歩', 'k-fu')], [nk(1, '歩', 'k-old')], {
      knownKeys: new Set(['k-old']),
    })
    expect(result).toEqual({ matchedIds: [null], unusedIds: ['a'] })
  })
})
