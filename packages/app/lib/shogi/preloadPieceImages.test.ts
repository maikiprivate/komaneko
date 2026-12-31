import { beforeEach, describe, expect, it, vi } from 'vitest'

const loadAsync = vi.fn()

vi.mock('expo-asset', () => ({ Asset: { loadAsync: (...args: unknown[]) => loadAsync(...args) } }))
vi.mock('./pieceImages', () => ({
  PIECE_IMAGES: {
    fu: 1,
    kyo: 2,
    kei: 3,
    gin: 4,
    kin: 5,
    kaku: 6,
    hi: 7,
    ou: 8,
    to: 9,
    narikyo: 10,
    narikei: 11,
    narigin: 12,
    uma: 13,
    ryu: 14,
  },
}))

import { preloadPieceImages } from './preloadPieceImages'

describe('preloadPieceImages', () => {
  beforeEach(() => {
    loadAsync.mockReset()
  })

  it('駒14種の画像をまとめて読み込む', async () => {
    loadAsync.mockResolvedValue([])
    await preloadPieceImages()
    expect(loadAsync).toHaveBeenCalledTimes(1)
    expect(loadAsync.mock.calls[0][0]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
  })

  it('読み込みに失敗してもエラーを投げない', async () => {
    loadAsync.mockRejectedValue(new Error('network'))
    await expect(preloadPieceImages()).resolves.toBeUndefined()
  })

  it('読み込みが終わらなくても、上限の時間で待つのをやめる', async () => {
    vi.useFakeTimers()
    loadAsync.mockReturnValue(new Promise(() => {}))
    let done = false
    const p = preloadPieceImages(3000).then(() => {
      done = true
    })
    await vi.advanceTimersByTimeAsync(2999)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await p
    expect(done).toBe(true)
    vi.useRealTimers()
  })
})
