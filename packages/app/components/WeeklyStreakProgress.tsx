/**
 * 週間ストリーク進捗コンポーネント
 * ホーム画面とストリーク更新画面で共通利用
 *
 * 7つの丸（36px、間は等分）。曜日ラベル 12/700（今日は orangeInk）。
 * - 済み: 地 orange に白い炎
 * - 未: 地 cream、ふち 2px line
 * - まだ来ていない日: 2px 点線 dashed
 */

import { useEffect, useRef } from 'react'
import { Animated, StyleSheet, View } from 'react-native'

import { FlameIcon } from '@/components/icons/AppIcons'
import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import type { DayProgress } from '@/lib/streak/streakStorage'

const DAY_LABELS = ['月', '火', '水', '木', '金', '土', '日']
const CIRCLE_SIZE = 36

const { palette } = Colors

interface WeeklyStreakProgressProps {
  /** 週間の進捗データ（月曜始まり、7日分） */
  weeklyProgress: DayProgress[]
  /** 今日のインデックス（0=月曜, 6=日曜） */
  todayIndex: number
  /** 今日の完了をアニメーションで表示 */
  animateTodayCheck?: boolean
}

export function WeeklyStreakProgress({
  weeklyProgress,
  todayIndex,
  animateTodayCheck = false,
}: WeeklyStreakProgressProps) {
  // 今日の丸のアニメーション（0 → 1 で地がオレンジになり、炎がはねる）
  const animationProgress = useRef(new Animated.Value(0)).current
  // 前回のanimateTodayCheckの値を追跡
  const prevAnimateTodayCheck = useRef(false)

  useEffect(() => {
    // false → true の変化を検知したときのみアニメーション開始
    if (animateTodayCheck && !prevAnimateTodayCheck.current) {
      animationProgress.setValue(0)
      Animated.timing(animationProgress, {
        toValue: 1,
        duration: 500,
        useNativeDriver: false,
      }).start()
    }
    prevAnimateTodayCheck.current = animateTodayCheck
  }, [animateTodayCheck, animationProgress])

  const animatedBgColor = animationProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [palette.cream, palette.orange, palette.orange],
  })
  const animatedFlameScale = animationProgress.interpolate({
    inputRange: [0, 0.5, 0.7, 1],
    outputRange: [0, 0, 1.25, 1],
  })

  return (
    <View style={styles.weekRow}>
      {DAY_LABELS.map((day, index) => {
        const dayData = weeklyProgress[index]
        const isToday = index === todayIndex
        const isFuture = index > todayIndex
        const completed = dayData?.completed ?? false
        const shouldAnimateToday = animateTodayCheck && isToday

        return (
          <View key={day} style={styles.dayColumn}>
            <Text
              style={[
                styles.dayLabel,
                { color: isToday ? palette.orangeInk : palette.inkSub },
                isToday && styles.dayLabelToday,
              ]}
            >
              {day}
            </Text>

            {shouldAnimateToday ? (
              <Animated.View
                style={[styles.circle, styles.circleDone, { backgroundColor: animatedBgColor }]}
              >
                <Animated.View style={{ transform: [{ scale: animatedFlameScale }] }}>
                  <FlameIcon size={18} color={palette.white} />
                </Animated.View>
              </Animated.View>
            ) : (
              <View
                style={[
                  styles.circle,
                  completed
                    ? styles.circleDone
                    : isFuture
                      ? styles.circleFuture
                      : styles.circleIdle,
                ]}
                accessible
                accessibilityLabel={`${day}曜日 ${completed ? '学習済み' : '未学習'}`}
              >
                {completed && <FlameIcon size={18} color={palette.white} />}
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dayColumn: {
    width: 38,
    alignItems: 'center',
    gap: 4,
  },
  dayLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  dayLabelToday: {
    fontWeight: '900',
  },
  circle: {
    width: CIRCLE_SIZE,
    height: CIRCLE_SIZE,
    borderRadius: CIRCLE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleDone: {
    backgroundColor: palette.orange,
  },
  circleIdle: {
    backgroundColor: palette.cream,
    borderWidth: 2,
    borderColor: palette.line,
  },
  circleFuture: {
    backgroundColor: palette.cream,
    borderWidth: 2,
    borderColor: palette.dashed,
    borderStyle: 'dashed',
  },
})
