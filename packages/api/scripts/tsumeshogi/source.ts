/**
 * 詰将棋の元データ（mate3.sfen など。1行に SFEN が1つ）を読む
 */

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

/** 元データの置き場所（環境変数 TSUMESHOGI_SOURCE_DIR で変えられる） */
export const DEFAULT_SOURCE_DIR =
  process.env.TSUMESHOGI_SOURCE_DIR ?? '/Users/maikishinbo/Downloads/mate3_5_7_9_11'

/** 元データにある手数 */
export const SOURCE_MOVE_COUNTS = [3, 5, 7, 9, 11] as const

export function sourceFile(dir: string, moveCount: number): string {
  return path.join(dir, `mate${moveCount}.sfen`)
}

/** ファイルの全行を読む（空行は除く。1ファイル約100万行・約80MB） */
export function loadLines(file: string): string[] {
  if (!existsSync(file)) throw new Error(`ファイルが見つかりません: ${file}`)
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim() !== '')
}

/** 再現できる乱数（mulberry32） */
export function createRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 0〜total-1 から重ならないように count 個を選び、小さい順に返す */
export function sampleIndices(total: number, count: number, rng: () => number): number[] {
  if (count >= total) return Array.from({ length: total }, (_, i) => i)
  const picked = new Set<number>()
  while (picked.size < count) picked.add(Math.floor(rng() * total))
  return [...picked].sort((a, b) => a - b)
}
