/**
 * 今日の1問を取得するフック（画面にフォーカスが当たるたびに、日付が変わっていれば取り直す）
 */

import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import { type DailyProblem, getDailyProblem } from '../api/daily'
import { getCachedDailyProblem, setCachedDailyProblem } from './dailyCache'

export interface DailyProblemState {
  problem: DailyProblem | null
  isLoading: boolean
  hasError: boolean
  reload: () => void
}

export function useDailyProblem(): DailyProblemState {
  const [problem, setProblem] = useState<DailyProblem | null>(() => getCachedDailyProblem())
  const [isLoading, setIsLoading] = useState(false)
  const [hasError, setHasError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useFocusEffect(
    // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey は取り直しのきっかけ
    useCallback(() => {
      const cachedProblem = getCachedDailyProblem()
      if (cachedProblem) {
        setProblem(cachedProblem)
        setHasError(false)
        return
      }

      let cancelled = false
      setIsLoading(true)
      setHasError(false)
      setProblem(null)
      getDailyProblem()
        .then((data) => {
          setCachedDailyProblem(data)
          if (!cancelled) setProblem(data)
        })
        .catch(() => {
          if (!cancelled) setHasError(true)
        })
        .finally(() => {
          if (!cancelled) setIsLoading(false)
        })
      return () => {
        cancelled = true
      }
    }, [reloadKey]),
  )

  const reload = useCallback(() => setReloadKey((k) => k + 1), [])

  return { problem, isLoading, hasError, reload }
}
