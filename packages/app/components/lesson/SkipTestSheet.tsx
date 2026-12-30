/**
 * 飛び級テストの案内（下から出るシート）
 *
 * 駒塾で、飛び級テストの対象の章の
 * - 鍵つきのレッスンを押したとき
 * - スクロール中の見出しの「飛び級」を押したとき
 * に出す。合格すると開くことと、ハート・1日1回の条件を見せ、そのままテストを始められる。
 * 詳細: docs/designs/lesson-skip.md
 */

import { Modal, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { CheckIcon, HeartIcon } from '@/components/icons/AppIcons'
import { PrimaryButton, Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius, spacing } from '@/constants/Theme'
import type { SkipTestCourse, SkipTestRules } from '@/lib/api/skipTest'
import { skipEntryState, skipEntryText, skipSheetLead } from '@/lib/skipTest/skipTest'

const { palette } = Colors

interface Props {
  visible: boolean
  course: SkipTestCourse
  rules: SkipTestRules
  hearts: number | null
  /** 押した鍵つきのレッスンの名前（見出しから開いたときは null） */
  lessonTitle: string | null
  onStart: () => void
  onClose: () => void
}

export function SkipTestSheet({
  visible,
  course,
  rules,
  hearts,
  lessonTitle,
  onStart,
  onClose,
}: Props) {
  const insets = useSafeAreaInsets()
  const state = skipEntryState(course, hearts, rules)
  const conditions = [
    `盤の問題${rules.questionCount}問。${rules.passCount}問以上で合格`,
    `はじめるときにハートを${rules.heartCost}つ使う（戻らない）`,
    '同じ章は1日1回まで（0時に切り替わる）',
  ]

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="閉じる" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.head}>
          <View style={styles.mark}>
            <Text style={styles.markText}>飛</Text>
          </View>
          <View style={styles.headText}>
            <Text style={styles.kicker}>飛び級テスト ・ {course.title}</Text>
            <Text style={styles.title}>{skipSheetLead(lessonTitle)}</Text>
          </View>
        </View>

        <Text style={styles.lead}>
          飛び級テストに合格すると、この章までのレッスンがぜんぶ開くにゃ。開いたレッスンは、あとからふつうに学べるにゃ
        </Text>

        <View style={styles.list}>
          {conditions.map((c) => (
            <View key={c} style={styles.row}>
              <View style={styles.check}>
                <CheckIcon size={11} strokeWidth={3.5} />
              </View>
              <Text style={styles.rowText}>{c}</Text>
            </View>
          ))}
        </View>

        <View style={styles.heartsRow}>
          <HeartIcon size={14} />
          <Text style={styles.heartsText}>いまのハート {hearts ?? '-'} / 10</Text>
        </View>

        {state === 'ready' ? (
          <PrimaryButton
            label={`ハートを${rules.heartCost}つ使ってはじめる`}
            onPress={onStart}
            testID="skip-sheet-start"
          />
        ) : (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{skipEntryText(state, rules)}</Text>
          </View>
        )}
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
  markText: { fontSize: 20, fontWeight: '900', color: palette.white },
  headText: { flex: 1, gap: 2 },
  kicker: { fontSize: 12, fontWeight: '800', color: palette.orangeText },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '900', color: palette.ink },
  lead: { fontSize: 14, lineHeight: 21, fontWeight: '700', color: palette.inkSub },
  list: {
    gap: 8,
    padding: 14,
    borderRadius: radius.tile,
    backgroundColor: palette.white,
    borderWidth: 1.5,
    borderColor: palette.line,
  },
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
  heartsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  heartsText: { fontSize: 13, fontWeight: '800', color: palette.ink },
  notice: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.tile,
    backgroundColor: palette.orangeSoft,
  },
  noticeText: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '800',
    color: palette.orangeText,
    textAlign: 'center',
  },
})
