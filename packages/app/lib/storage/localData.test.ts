import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getAllKeys: vi.fn(async () => [...store.keys()]),
    multiRemove: vi.fn(async (keys: string[]) => {
      for (const key of keys) store.delete(key)
    }),
  },
}))

import AsyncStorage from '@react-native-async-storage/async-storage'

import { clearLocalData, isKomanekoKey } from './localData'

describe('isKomanekoKey', () => {
  it('@komaneko/ で始まるキーは消す', () => {
    expect(isKomanekoKey('@komaneko/streak')).toBe(true)
    expect(isKomanekoKey('@komaneko/auth')).toBe(true)
    expect(isKomanekoKey('@komaneko/access_token')).toBe(true)
    expect(isKomanekoKey('@komaneko/demo-today')).toBe(true)
  })

  it('頭が違う駒猫のキーも消す', () => {
    expect(isKomanekoKey('juku.selectedCourseId')).toBe(true)
    expect(isKomanekoKey('tsumeshogi_status_updates')).toBe(true)
  })

  it('ほかのライブラリのキーは消さない', () => {
    expect(isKomanekoKey('EXPO_CONSTANTS_INSTALLATION_ID')).toBe(false)
    expect(isKomanekoKey('komaneko/streak')).toBe(false)
    expect(isKomanekoKey('juku.selectedCourseId.old')).toBe(false)
  })
})

describe('clearLocalData', () => {
  beforeEach(() => {
    store.clear()
    vi.clearAllMocks()
  })

  it('駒猫のキーだけを消す', async () => {
    store.set('@komaneko/streak', '{}')
    store.set('@komaneko/auth', '{}')
    store.set('juku.selectedCourseId', 'c1')
    store.set('tsumeshogi_status_updates', '[]')
    store.set('other-library-key', 'x')

    await expect(clearLocalData()).resolves.toBe(true)

    expect([...store.keys()]).toEqual(['other-library-key'])
  })

  it('消すものがなければ multiRemove を呼ばない', async () => {
    store.set('other-library-key', 'x')

    await expect(clearLocalData()).resolves.toBe(true)

    expect(AsyncStorage.multiRemove).not.toHaveBeenCalled()
  })

  it('失敗したら false を返す', async () => {
    vi.mocked(AsyncStorage.getAllKeys).mockRejectedValueOnce(new Error('boom'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(clearLocalData()).resolves.toBe(false)
  })
})
