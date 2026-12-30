/**
 * 駒塾の飛び級テストの入口
 *
 * - SkipTestEntry: 選んでいる章のバナーの下。飛び級テストの対象の章だけに出す。
 *   受けられる・ハートが足りない・今日はもう受けた・飛び級で開いている、を出し分ける
 * - SkipTestBar: 下のレッスンまでスクロールして入口が見えなくなったら、上に出す細い帯。
 *   今の章の名前と、小さな「飛び級」ボタン（押すと案内のシートを開く）
 * - SkipTestGuide: 経験者（ルールを知っている・対局したことがある）への案内。
 *   駒塾の最初に、対象の章をならべて出す（閉じたら出さない。どれかの章を開いたら出さない）
 */

import { Pressable, StyleSheet, View } from 'react-native'

import { ChevronIcon, CloseIcon, HeartIcon } from '@/components/icons/AppIcons'
import { Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius, spacing } from '@/constants/Theme'
import type { SkipTestCourse, SkipTestRules } from '@/lib/api/skipTest'
import { type SkipEntryState, skipEntryState, skipEntryText } from '@/lib/skipTest/skipTest'

const { palette } = Colors

interface EntryProps {
  course: SkipTestCourse
  rules: SkipTestRules
  hearts: number | null
  onPress: () => void
}

const TITLES: Record<SkipEntryState, string> = {
  ready: 'この章を飛び級する',
  no_hearts: 'この章を飛び級する',
  taken_today: '飛び級テストは明日また受けられる',
  unlocked: '飛び級で開いています',
  unavailable: '飛び級テスト（準備中）',
}

export function SkipTestEntry({ course, rules, hearts, onPress }: EntryProps) {
  const state = skipEntryState(course, hearts, rules)
  if (state === 'unavailable') return null

  if (state === 'unlocked') {
    return (
      <View style={[styles.unlocked]} accessible accessibilityLabel={skipEntryText(state, rules)}>
        <View style={styles.markSmall}>
          <Text style={styles.markSmallText}>飛</Text>
        </View>
        <Text style={styles.unlockedText}>{skipEntryText(state, rules)}</Text>
      </View>
    )
  }

  const muted = state !== 'ready'
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${TITLES[state]}。${skipEntryText(state, rules)}`}
      style={({ pressed }) => [styles.entry, muted && styles.entryMuted, pressed && styles.pressed]}
    >
      <View style={[styles.mark, muted && styles.markMuted]}>
        <Text style={styles.markText}>飛</Text>
      </View>
      <View style={styles.body}>
        <Text style={[styles.title, muted && styles.titleMuted]} numberOfLines={1}>
          {TITLES[state]}
        </Text>
        <Text style={styles.text}>{skipEntryText(state, rules)}</Text>
      </View>
      <View style={styles.side}>
        {state !== 'taken_today' && (
          <View style={styles.cost}>
            <HeartIcon size={14} />
            <Text style={styles.costText}>{rules.heartCost}</Text>
          </View>
        )}
        <ChevronIcon direction="right" size={16} color={palette.inkMute} />
      </View>
    </Pressable>
  )
}

interface BarProps {
  courseTitle: string
  state: SkipEntryState
  onPress: () => void
}

/** スクロール中の見出し（今の章 ＋「飛び級」） */
export function SkipTestBar({ courseTitle, state, onPress }: BarProps) {
  const muted = state !== 'ready'
  return (
    <View style={styles.bar}>
      <Text style={styles.barTitle} numberOfLines={1}>
        {courseTitle}
      </Text>
      <Pressable
        onPress={onPress}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`${courseTitle}の飛び級テスト`}
        style={({ pressed }) => [
          styles.barButton,
          muted && styles.barButtonMuted,
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.markSmall, muted && styles.markMuted]}>
          <Text style={styles.markSmallText}>飛</Text>
        </View>
        <Text style={[styles.barButtonText, muted && styles.barButtonTextMuted]}>飛び級</Text>
        <ChevronIcon
          direction="right"
          size={12}
          color={muted ? palette.inkMute : palette.orangeText}
        />
      </Pressable>
    </View>
  )
}

interface GuideProps {
  courses: SkipTestCourse[]
  onSelect: (courseId: string) => void
  onDismiss: () => void
}

/** 経験者への案内（駒塾の最初） */
export function SkipTestGuide({ courses, onSelect, onDismiss }: GuideProps) {
  const targets = courses.filter((c) => c.available && !c.unlocked)
  if (targets.length === 0) return null
  return (
    <View style={styles.guide}>
      <View style={styles.guideHead}>
        <Text style={styles.guideTitle}>将棋を知っているなら、飛び級できるにゃ</Text>
        <Pressable
          onPress={onDismiss}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="飛び級の案内を閉じる"
        >
          <CloseIcon size={18} />
        </Pressable>
      </View>
      <Text style={styles.guideText}>
        わかる章のテストに合格すると、その章までのレッスンが先に開くにゃ。どの章から受けてもいいにゃ
      </Text>
      <View style={styles.guideList}>
        {targets.map((c) => (
          <Pressable
            key={c.courseId}
            onPress={() => onSelect(c.courseId)}
            accessibilityRole="button"
            accessibilityLabel={`${c.title}の飛び級テスト`}
            style={({ pressed }) => [styles.guideChip, pressed && styles.pressed]}
          >
            <Text style={styles.guideChipText}>{c.title}</Text>
            <ChevronIcon direction="right" size={14} color={palette.orangeText} />
          </Pressable>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  pressed: { transform: [{ translateY: 2 }] },
  entry: {
    marginHorizontal: spacing.screen,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderColor: palette.orangeMid,
    backgroundColor: palette.orangeTint,
  },
  entryMuted: {
    borderColor: palette.line,
    backgroundColor: palette.white,
  },
  mark: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markMuted: { backgroundColor: palette.inkFaint },
  markText: { fontSize: 18, fontWeight: '900', color: palette.white },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '900', color: palette.orangeText },
  titleMuted: { color: palette.ink },
  text: { fontSize: 12, fontWeight: '700', color: palette.inkSub, lineHeight: 17 },
  side: { alignItems: 'flex-end', gap: 6 },
  cost: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  costText: { fontSize: 13, fontWeight: '900', color: palette.ink },
  unlocked: {
    marginHorizontal: spacing.screen,
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: palette.orangeTint,
    alignSelf: 'flex-start',
  },
  markSmall: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markSmallText: { fontSize: 11, fontWeight: '900', color: palette.white, lineHeight: 14 },
  unlockedText: { fontSize: 12, fontWeight: '700', color: palette.orangeText },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing.screen,
    paddingVertical: 8,
    backgroundColor: palette.cream,
    borderBottomWidth: 1,
    borderBottomColor: palette.line,
  },
  barTitle: { flex: 1, fontSize: 14, fontWeight: '900', color: palette.ink },
  barButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingLeft: 5,
    paddingRight: 10,
    borderRadius: 999,
    backgroundColor: palette.orangeTint,
    borderWidth: 1.5,
    borderColor: palette.orangeMid,
  },
  barButtonMuted: { backgroundColor: palette.white, borderColor: palette.line },
  barButtonText: { fontSize: 13, fontWeight: '900', color: palette.orangeText },
  barButtonTextMuted: { color: palette.inkSub },
  guide: {
    marginHorizontal: spacing.screen,
    marginBottom: 12,
    padding: 14,
    borderRadius: radius.card,
    backgroundColor: palette.white,
    borderWidth: 1.5,
    borderColor: palette.orangeMid,
    gap: 8,
  },
  guideHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  guideTitle: { flex: 1, fontSize: 15, fontWeight: '900', color: palette.ink },
  guideText: { fontSize: 13, fontWeight: '700', color: palette.inkSub, lineHeight: 19 },
  guideList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  guideChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: palette.orangeSoft,
  },
  guideChipText: { fontSize: 13, fontWeight: '900', color: palette.orangeText },
})
