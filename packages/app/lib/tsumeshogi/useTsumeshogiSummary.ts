/**
 * ホームの詰将棋の行に出す、手数ごとの進み具合
 *
 * - total: 問題の数
 * - solved: 解いた数
 * - next: つぎの問題（解いていない一番小さい番号。挑戦中も含む）
 */

import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import { type TsumeshogiProblem, getTsumeshogiList } from '../api/tsumeshogi'

export interface TsumeshogiSummary {
  moveCount: number
  total: number
  solved: number
  next: TsumeshogiProblem | null
}

export function useTsumeshogiSummary(moveCount: number): TsumeshogiSummary | null {
  const [summary, setSummary] = useState<TsumeshogiSummary | null>(null)

  useFocusEffect(
    useCallback(() => {
      let cancelled = false
      const load = async () => {
        try {
          const [all, solved, inProgress, unsolved] = await Promise.all([
            getTsumeshogiList({ moveCount, limit: 1 }),
            getTsumeshogiList({ moveCount, statusFilter: 'solved', limit: 1 }),
            getTsumeshogiList({ moveCount, statusFilter: 'in_progress', limit: 1 }),
            getTsumeshogiList({ moveCount, statusFilter: 'unsolved', limit: 1 }),
          ])
          const candidates = [inProgress.problems[0], unsolved.problems[0]].filter(
            (p): p is TsumeshogiProblem => p !== undefined,
          )
          const next = candidates.sort((a, b) => a.problemNumber - b.problemNumber)[0] ?? null
          if (!cancelled) {
            setSummary({
              moveCount,
              total: all.pagination.total,
              solved: solved.pagination.total,
              next,
            })
          }
        } catch {
          // 取れなければ行は見出しだけ出す（前の結果があればそのまま）
        }
      }
      load()
      return () => {
        cancelled = true
      }
    }, [moveCount]),
  )

  return summary
}
