/**
 * 手数ごとの詰将棋の進み具合（ホームの詰将棋の行・詰将棋タブの進み具合のカード）
 *
 * - total: 問題の数
 * - solved: 解いた数
 * - next: つぎの問題（まだ手を付けていない一番小さい番号。それがなければ挑戦中の一番小さい番号）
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
          // 案では挑戦中の11を飛ばして「問題13 にちょうせん」なので、未着手を先にする
          const next: TsumeshogiProblem | null =
            unsolved.problems[0] ?? inProgress.problems[0] ?? null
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

  // 手数を切り替えた直後は、前の手数の結果を出さない
  return summary?.moveCount === moveCount ? summary : null
}
