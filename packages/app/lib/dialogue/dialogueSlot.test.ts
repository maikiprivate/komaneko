import { describe, expect, it } from 'vitest'

import { getDialogueSlotKey, shouldReselectDialogue } from './dialogueSlot'

describe('getDialogueSlotKey', () => {
  it('端末の時刻（ローカル）の日付と時間帯で決まる', () => {
    expect(getDialogueSlotKey(new Date(2027, 0, 2, 7, 30))).toBe('2027-1-2:morning')
    expect(getDialogueSlotKey(new Date(2027, 0, 2, 2, 0))).toBe('2027-1-2:night')
  })

  it.each([
    [4, 59, 'night', 5, 0, 'morning'],
    [10, 59, 'morning', 11, 0, 'afternoon'],
    [16, 59, 'afternoon', 17, 0, 'evening'],
    [20, 59, 'evening', 21, 0, 'night'],
  ])('%i:%i(%s) と %i:%i(%s) は区切りが違う', (h1, m1, t1, h2, m2, t2) => {
    const before = getDialogueSlotKey(new Date(2027, 0, 2, h1, m1))
    const after = getDialogueSlotKey(new Date(2027, 0, 2, h2, m2))
    expect(before.endsWith(t1)).toBe(true)
    expect(after.endsWith(t2)).toBe(true)
    expect(before).not.toBe(after)
  })
})

describe('shouldReselectDialogue', () => {
  it('まだ選んでいなければ選ぶ', () => {
    expect(shouldReselectDialogue(null, new Date(2027, 0, 2, 9, 0))).toBe(true)
  })

  it('深夜に選んで、朝に戻ってきたら選び直す', () => {
    const prev = getDialogueSlotKey(new Date(2027, 0, 2, 2, 0))
    expect(shouldReselectDialogue(prev, new Date(2027, 0, 2, 8, 0))).toBe(true)
  })

  it('同じ時間帯の中で戻ってきても選び直さない', () => {
    const prev = getDialogueSlotKey(new Date(2027, 0, 2, 8, 0))
    expect(shouldReselectDialogue(prev, new Date(2027, 0, 2, 10, 59))).toBe(false)
  })

  it('同じ時間帯でも日付が変われば選び直す', () => {
    const prev = getDialogueSlotKey(new Date(2027, 0, 2, 8, 0))
    expect(shouldReselectDialogue(prev, new Date(2027, 0, 3, 8, 0))).toBe(true)
  })
})
