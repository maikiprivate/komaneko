/**
 * 進捗バー（どの画面でもオレンジ）
 * 溝 track、中身 orange、角丸 999。高さ: ホームのカード 12、詰将棋 10、駒塾のコース 8
 */

import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'

import Colors from '@/constants/Colors'
import { radius } from '@/constants/Theme'

const { palette } = Colors

interface ProgressBarProps {
  /** 0〜1 */
  progress: number
  height?: number
  style?: StyleProp<ViewStyle>
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

export function ProgressBar({ progress, height = 12, style }: ProgressBarProps) {
  const ratio = clamp01(progress)
  return (
    <View
      style={[styles.track, { height }, style]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
    >
      {ratio > 0 && <View style={[styles.fill, { width: `${ratio * 100}%` }]} />}
    </View>
  )
}

interface SegmentedProgressProps {
  /** 区切りの数（レッスンの問題数） */
  total: number
  /** 終わった数 */
  completed: number
  /** いまの区切りをどこまで塗るか（0〜1、既定 0.5） */
  currentRatio?: number
  height?: number
  gap?: number
  style?: StyleProp<ViewStyle>
}

/** 区切った進捗バー（レッスンの上）。終わった区切りは orange、いまの区切りは途中まで orangeMid */
export function SegmentedProgress({
  total,
  completed,
  currentRatio = 0.5,
  height = 12,
  gap = 6,
  style,
}: SegmentedProgressProps) {
  const count = Math.max(1, total)
  return (
    <View
      style={[styles.segmentRow, { gap }, style]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: count, now: Math.min(completed, count) }}
    >
      {Array.from({ length: count }).map((_, i) => {
        const ratio = i < completed ? 1 : i === completed ? clamp01(currentRatio) : 0
        const color = i < completed ? palette.orange : palette.orangeMid
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: 区切りは位置だけで決まる
          <View key={i} style={[styles.track, styles.segment, { height }]}>
            {ratio > 0 && (
              <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: color }]} />
            )}
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  track: {
    backgroundColor: palette.track,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: palette.orange,
  },
  segmentRow: {
    flexDirection: 'row',
  },
  segment: {
    flex: 1,
  },
})
