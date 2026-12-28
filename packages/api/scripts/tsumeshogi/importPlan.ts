/**
 * 選んだ問題（select.ts の出力）を DB に足すときの、問題番号の付け方
 *
 * - すでに DB にある SFEN は足さない（Tsumeshogi.sfen は重複不可）
 * - 問題番号は、手数ごとにいまの最大の番号の次から、選んだ順（簡単な順）に付ける
 */

export interface PlannedItem {
  sfen: string
  moveCount: number
  problemNumber: number
}

export interface ImportPlan {
  create: PlannedItem[]
  /** すでにあるので足さない SFEN */
  skipped: string[]
}

export function planImport(
  items: { sfen: string; moveCount: number }[],
  existingSfens: Set<string>,
  maxNumbers: Map<number, number>,
): ImportPlan {
  const next = new Map(maxNumbers)
  const seen = new Set(existingSfens)
  const create: PlannedItem[] = []
  const skipped: string[] = []
  for (const item of items) {
    if (seen.has(item.sfen)) {
      skipped.push(item.sfen)
      continue
    }
    seen.add(item.sfen)
    const n = (next.get(item.moveCount) ?? 0) + 1
    next.set(item.moveCount, n)
    create.push({ sfen: item.sfen, moveCount: item.moveCount, problemNumber: n })
  }
  return { create, skipped }
}
