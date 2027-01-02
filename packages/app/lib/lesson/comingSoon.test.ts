import { describe, expect, it } from 'vitest'

import { COMING_SOON_COURSES, COMING_SOON_MESSAGE, isLastChapter } from './comingSoon'

describe('近日公開', () => {
  it('仮の名前だけ（初級・中級）', () => {
    expect(COMING_SOON_COURSES.map((c) => c.title)).toEqual(['初級', '中級'])
  })

  it('一言は「駒猫」の口ぐせで、「ねこ」と書かない', () => {
    expect(COMING_SOON_MESSAGE).toBe('準備中だにゃ。もうすぐ増えるにゃ')
    expect(COMING_SOON_MESSAGE).not.toMatch(/ねこ|ネコ/)
  })

  it('最後の章のときだけ true', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    expect(isLastChapter(list, 'c')).toBe(true)
    expect(isLastChapter(list, 'b')).toBe(false)
    expect(isLastChapter(list, 'x')).toBe(false)
    expect(isLastChapter([], 'c')).toBe(false)
  })
})
