/**
 * 週間ストリークと連続日数（AsyncStorage のキャッシュから）
 * 画面にフォーカスするたびに読み直す
 */

import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import {
  type WeeklyStreakInfo,
  calculateWeeklyProgress,
  getDemoToday,
  getStreakData,
} from './streakStorage'

const EMPTY: WeeklyStreakInfo = { weeklyProgress: [], todayIndex: 0, currentStreak: 0 }

export function useWeeklyStreak(): WeeklyStreakInfo {
  const [info, setInfo] = useState<WeeklyStreakInfo>(EMPTY)

  useFocusEffect(
    useCallback(() => {
      let cancelled = false
      const load = async () => {
        const data = await getStreakData()
        const demoToday = await getDemoToday()
        if (!cancelled) setInfo(calculateWeeklyProgress(data, demoToday))
      }
      load()
      return () => {
        cancelled = true
      }
    }, []),
  )

  return info
}
