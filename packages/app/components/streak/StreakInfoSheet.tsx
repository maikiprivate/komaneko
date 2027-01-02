/**
 * 連続学習のシート（下から出る）
 *
 * 炎のマーク（連続日数）を押すと出す。連続日数、今週の記録、今日の様子、
 * 何をすると1日に数えるか、いちばん長い記録を見せる。ハートのシートと同じ形。
 */

import { Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { WeeklyStreakProgress } from '@/components/WeeklyStreakProgress'
import { CheckIcon, FlameIcon } from '@/components/icons/AppIcons'
import { Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius, spacing } from '@/constants/Theme'
import {
  STREAK_RULES,
  STREAK_RULE_NOTE,
  longestStreakText,
  streakTitle,
  streakTodayNote,
  streakTodayText,
} from '@/lib/streak/streakSheetText'
import type { WeeklyStreakInfo } from '@/lib/streak/streakStorage'

const { palette } = Colors

interface Props {
  visible: boolean
  streak: WeeklyStreakInfo
  onClose: () => void
}

export function StreakInfoSheet({ visible, streak, onClose }: Props) {
  const insets = useSafeAreaInsets()
  const completedToday = streak.completedToday ?? false
  const note = streakTodayNote(streak.currentStreak, completedToday)
  const longest = longestStreakText(streak.longestStreak)

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="閉じる" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]} testID="streak-sheet">
        <View style={styles.head}>
          <View style={styles.mark}>
            <FlameIcon size={26} color={palette.white} />
          </View>
          <View style={styles.headText}>
            <Text style={styles.kicker}>連続学習</Text>
            <Text style={styles.title}>{streakTitle(streak.currentStreak)}</Text>
          </View>
          {longest && <Text style={styles.longest}>{longest}</Text>}
        </View>

        {streak.weeklyProgress.length === 7 && (
          <View style={styles.week}>
            <WeeklyStreakProgress
              weeklyProgress={streak.weeklyProgress}
              todayIndex={streak.todayIndex}
            />
          </View>
        )}

        <View style={[styles.notice, completedToday && styles.noticeDone]}>
          <Text style={[styles.noticeText, completedToday && styles.noticeTextDone]}>
            {streakTodayText(streak.currentStreak, completedToday)}
          </Text>
          {note && <Text style={styles.noticeNote}>{note}</Text>}
        </View>

        <View style={styles.rules}>
          <Text style={styles.rulesTitle}>1日に数えるのは</Text>
          {STREAK_RULES.map((r) => (
            <View key={r} style={styles.row}>
              <View style={styles.check}>
                <CheckIcon size={11} strokeWidth={3.5} />
              </View>
              <Text style={styles.rowText}>{r}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.lead}>{STREAK_RULE_NOTE}</Text>
        <TextButton label="とじる" onPress={onClose} />
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: palette.scrim,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: palette.cream,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: 22,
    paddingHorizontal: spacing.header,
    gap: 14,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headText: { flex: 1, gap: 2 },
  kicker: { fontSize: 12, fontWeight: '800', color: palette.orangeText },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '900', color: palette.ink },
  longest: { fontSize: 12, fontWeight: '800', color: palette.inkSub },
  week: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: radius.tile,
    backgroundColor: palette.white,
    borderWidth: 1.5,
    borderColor: palette.line,
  },
  notice: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.tile,
    backgroundColor: palette.orangeSoft,
    gap: 4,
  },
  noticeDone: { backgroundColor: palette.greenSoft },
  noticeText: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '900',
    color: palette.orangeText,
    textAlign: 'center',
  },
  noticeTextDone: { color: palette.greenInk },
  noticeNote: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
    color: palette.orangeText,
    textAlign: 'center',
  },
  rules: {
    gap: 8,
    padding: 14,
    borderRadius: radius.tile,
    backgroundColor: palette.white,
    borderWidth: 1.5,
    borderColor: palette.line,
  },
  rulesTitle: { fontSize: 12, fontWeight: '800', color: palette.inkSub },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  check: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, fontSize: 13, lineHeight: 19, fontWeight: '700', color: palette.ink },
  lead: { fontSize: 13, lineHeight: 20, fontWeight: '700', color: palette.inkSub },
})
