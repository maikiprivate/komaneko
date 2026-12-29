import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value)
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key)
    }),
  },
}))

import {
  getStreakData,
  resetStreakData,
  saveStreakData,
  subscribeStreakData,
} from './streakStorage'

const data = {
  currentCount: 3,
  longestCount: 5,
  lastActiveDate: '2026-12-29',
  completedDates: ['2026-12-27', '2026-12-28', '2026-12-29'],
}

describe('連続記録のキャッシュ', () => {
  beforeEach(() => {
    store.clear()
  })

  it('消すと、まだ学習していない状態に戻る（ログイン・ログアウトで前の人の記録を出さない）', async () => {
    await saveStreakData(data)
    expect((await getStreakData()).currentCount).toBe(3)

    await resetStreakData()
    expect(await getStreakData()).toEqual({
      currentCount: 0,
      longestCount: 0,
      lastActiveDate: null,
      completedDates: [],
    })
  })

  it('保存したときと消したときに、登録した関数が呼ばれる', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeStreakData(listener)

    await saveStreakData(data)
    expect(listener).toHaveBeenCalledTimes(1)
    await resetStreakData()
    expect(listener).toHaveBeenCalledTimes(2)

    unsubscribe()
    await saveStreakData(data)
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
