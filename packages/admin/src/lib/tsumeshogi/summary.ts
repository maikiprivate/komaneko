/**
 * 確かめた結果の一言（一覧のバッジ用）と、手数ごとの数
 */

import type { VerifyResult } from './verify'

export type VerifyGrade = 'ok' | 'warning' | 'error'

export interface VerifySummary {
  grade: VerifyGrade
  label: string
  /** いちばん大事な理由（エラー → 警告の順） */
  detail?: string
}

export function summarizeVerify(result: VerifyResult): VerifySummary {
  const error = result.issues.find((i) => i.level === 'error')
  if (error) return { grade: 'error', label: 'エラー', detail: error.message }
  const warnings = result.issues.filter((i) => i.level === 'warning')
  if (warnings.length > 0) {
    return { grade: 'warning', label: `余詰 ${warnings.length}`, detail: warnings[0]!.message }
  }
  return { grade: 'ok', label: 'OK' }
}

/** 一覧のタブに出す手数（いつも 1・3・5・7。ほかの手数は問題があれば足す） */
export function moveCountTabs(moveCounts: number[]): number[] {
  return [...new Set([1, 3, 5, 7, ...moveCounts])].sort((a, b) => a - b)
}

/** 並べ替え: index の問題を1つ上（-1）か下（+1）に動かした ID の並び */
export function moveItem<T>(items: T[], index: number, delta: -1 | 1): T[] | null {
  const target = index + delta
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return null
  const next = [...items]
  ;[next[index], next[target]] = [next[target]!, next[index]!]
  return next
}
