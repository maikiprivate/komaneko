/**
 * 週間ストリークと連続日数（AsyncStorage のキャッシュから）
 * 画面にフォーカスするたびと、キャッシュが変わったとき（サーバーとの同期・ログアウトなど）に読み直す
 */

import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'

import {
  type WeeklyStreakInfo,
  calculateWeeklyProgress,
  getDemoToday,
  getStreakData,
  subscribeStreakData,
} from './streakStorage'

const EMPTY: WeeklyStreakInfo = { weeklyProgress: [], todayIndex: 0, currentStreak: 0 }

export function useWeeklyStreak(): WeeklyStreakInfo {
  const [info, setInfo] = useState<WeeklyStreakInfo>(EMPTY)

  const load = useCallback(async (isCancelled: () => boolean) => {
    const data = await getStreakData()
    const demoToday = await getDemoToday()
    if (!isCancelled()) setInfo(calculateWeeklyProgress(data, demoToday))
  }, [])

  useFocusEffect(
    useCallback(() => {
      let cancelled = false
      load(() => cancelled)
      return () => {
        cancelled = true
      }
    }, [load]),
  )

  useEffect(() => {
    let unmounted = false
    const unsubscribe = subscribeStreakData(() => {
      load(() => unmounted)
    })
    return () => {
      unmounted = true
      unsubscribe()
    }
  }, [load])

  return info
}
