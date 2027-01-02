/**
 * シード付き乱数（mulberry32）
 *
 * 同じシードなら同じ乱数列になるため、生成結果を再現できる。
 */

export interface Rng {
  /** 作ったときのシード（ほかの乱数を、この乱数を進めずに作るため。createRng の乱数だけが持つ） */
  readonly seed?: number
  /** [0, 1) の乱数 */
  next(): number
  /** [min, max] の整数 */
  int(min: number, max: number): number
  /** 配列から1つ選ぶ */
  pick<T>(items: readonly T[]): T
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    seed: seed >>> 0,
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (items) => {
      if (items.length === 0) throw new Error('pick: empty array')
      return items[Math.floor(next() * items.length)]
    },
  }
}
