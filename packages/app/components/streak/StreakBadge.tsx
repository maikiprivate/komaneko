/**
 * 連続日数のバッジ（押すと連続学習のシート）
 */

import { useState } from 'react'

import { StatusBadge } from '@/components/ui'
import type { WeeklyStreakInfo } from '@/lib/streak/streakStorage'

import { StreakInfoSheet } from './StreakInfoSheet'

interface Props {
  streak: WeeklyStreakInfo
}

export function StreakBadge({ streak }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <StatusBadge kind="streak" value={streak.currentStreak} onPress={() => setOpen(true)} />
      <StreakInfoSheet visible={open} streak={streak} onClose={() => setOpen(false)} />
    </>
  )
}
