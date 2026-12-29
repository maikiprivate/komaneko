/**
 * ホーム画面
 *
 * 上から: ヘッダー（ロゴ・連続日数・体力・設定）/ 駒猫と吹き出し / 今日の1問 /
 * 「つづきから」カード（主ボタンはこの画面でこれだけ）/ 週間カード / 詰将棋への行 / 駒猫と対局への行
 */

import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from 'react-native'

import { WeeklyStreakProgress } from '@/components/WeeklyStreakProgress'
import { ChevronIcon, GearIcon } from '@/components/icons/AppIcons'
import { SettingsModal } from '@/components/settings/SettingsModal'
import {
  Card,
  IconButton,
  PrimaryButton,
  ProgressBar,
  ScreenHeader,
  SpeechBubble,
  StatusBadge,
  Text,
} from '@/components/ui'
import Colors from '@/constants/Colors'
import { radius, spacing, typography } from '@/constants/Theme'
import { type DailyCardState, getDailyCardState } from '@/lib/daily/dailyState'
import { useDailyProblem } from '@/lib/daily/useDailyProblem'
import { type DialogueCategory, useDialogueWithPriority } from '@/lib/dialogue'
import { formatRecoveryTime } from '@/lib/hearts/heartsUtils'
import { useHearts } from '@/lib/hearts/useHearts'
import { pieceTypeForLessonTitle } from '@/lib/lesson/continueLesson'
import { type ContinueLessonState, useContinueLesson } from '@/lib/lesson/useContinueLesson'
import { getPieceImage } from '@/lib/shogi/pieceImages'
import { useWeeklyStreak } from '@/lib/streak/useWeeklyStreak'
import { useTsumeshogiSummary } from '@/lib/tsumeshogi/useTsumeshogiSummary'

const { palette } = Colors
const characterSitting = require('@/assets/images/character/sitting.png')

/** ホーム画面のセリフカテゴリ（優先度順） */
const HOME_DIALOGUE_CATEGORIES: DialogueCategory[] = ['comeback', 'home_greeting']

/** ホームの詰将棋の行に出す手数 */
const HOME_TSUMESHOGI_MOVE_COUNT = 3

export default function HomeScreen() {
  const [isSettingsVisible, setIsSettingsVisible] = useState(false)
  const { hearts, isLoading: heartsLoading, error: heartsError } = useHearts()
  const streakInfo = useWeeklyStreak()
  const continueLesson = useContinueLesson()
  const tsumeshogi = useTsumeshogiSummary(HOME_TSUMESHOGI_MOVE_COUNT)
  const daily = useDailyProblem()
  const dailyCard = getDailyCardState(daily.problem, {
    isLoading: daily.isLoading,
    hasError: daily.hasError,
  })

  // 駒猫セリフ（コンテキストに応じて選択）
  const dialogueContext = useMemo(
    () => ({
      streakDays: streakInfo.currentStreak,
      currentHearts: hearts?.current,
      maxHearts: hearts?.max,
    }),
    [streakInfo.currentStreak, hearts?.current, hearts?.max],
  )
  const { message: komanekoMessage } = useDialogueWithPriority(
    HOME_DIALOGUE_CATEGORIES,
    dialogueContext,
  )

  const heartsText = heartsLoading
    ? '体力 …'
    : heartsError || !hearts
      ? '体力 -'
      : hearts.isFull
        ? `体力 ${hearts.current}/${hearts.max} ・ MAX`
        : `体力 ${hearts.current}/${hearts.max} ・ 回復まで${formatRecoveryTime(hearts.nextRecoveryMinutes)}`

  return (
    <View style={styles.screen}>
      <ScreenHeader
        right={
          <>
            <StatusBadge kind="streak" value={streakInfo.currentStreak} />
            <StatusBadge kind="hearts" value={hearts?.current ?? null} />
            <IconButton accessibilityLabel="設定" onPress={() => setIsSettingsVisible(true)}>
              <GearIcon />
            </IconButton>
          </>
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* 駒猫と吹き出し */}
        <View style={styles.characterRow}>
          <Image
            source={characterSitting}
            style={styles.character}
            resizeMode="contain"
            accessibilityLabel="駒猫"
          />
          <SpeechBubble style={styles.bubble}>{komanekoMessage}</SpeechBubble>
        </View>

        {/* 今日の1問（日本時間の0時に入れ替わる） */}
        <DailyCard state={dailyCard} onRetry={daily.reload} />

        {/* つづきから */}
        <ContinueCard state={continueLesson} />

        {/* 週間カード */}
        <Card style={styles.weekCard} contentStyle={styles.weekCardContent}>
          <View style={styles.weekHeader}>
            <Text style={styles.weekTitle}>
              {streakInfo.currentStreak}日連続
              <Text style={styles.weekTitleSub}> ・ 今週</Text>
            </Text>
            <Text style={styles.heartsText}>{heartsText}</Text>
          </View>
          <WeeklyStreakProgress
            weeklyProgress={streakInfo.weeklyProgress}
            todayIndex={streakInfo.todayIndex}
          />
        </Card>

        {/* 詰将棋への行（3手詰めのつぎの問題へ進む） */}
        <TsumeshogiRow summary={tsumeshogi} />

        {/* 駒猫と対局（CPU 対局） */}
        <VsCpuRow />
      </ScrollView>

      <SettingsModal visible={isSettingsVisible} onClose={() => setIsSettingsVisible(false)} />
    </View>
  )
}

/** 今日の1問のカード（タップで解く画面へ。解いたあとは「今日は解いた」） */
function DailyCard({ state, onRetry }: { state: DailyCardState; onRetry: () => void }) {
  const router = useRouter()

  if (state.status === 'loading') {
    return (
      <Card style={styles.dailyCard} contentStyle={[styles.dailyContent, styles.dailyLoading]}>
        <ActivityIndicator color={palette.orange} />
      </Card>
    )
  }

  const isDone = state.status === 'done'
  const title = state.status === 'error' ? '読み込めませんでした' : state.title
  const sub = state.status === 'error' ? 'タップしてもう一度' : state.sub

  return (
    <Card
      style={styles.dailyCard}
      contentStyle={[styles.dailyContent, isDone && styles.dailyContentDone]}
      onPress={state.status === 'error' ? onRetry : () => router.push('/daily')}
      accessibilityLabel={`今日の1問 ${title} ${sub}`}
    >
      <View style={[styles.dailyIconBox, isDone && styles.dailyIconBoxDone]}>
        {isDone ? (
          <Text style={styles.dailyCheck}>{state.isCorrect ? '○' : '✓'}</Text>
        ) : (
          <Image source={getPieceImage('ou')} style={styles.tsumeIcon} resizeMode="contain" />
        )}
      </View>
      <View style={styles.tsumeText}>
        <Text style={styles.dailyLabel}>今日の1問</Text>
        <Text style={styles.tsumeTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.tsumeSub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <ChevronIcon />
    </Card>
  )
}

/** 「つづきから」カード */
function ContinueCard({ state }: { state: ContinueLessonState }) {
  const router = useRouter()

  if (state.status === 'loading') {
    return (
      <Card
        raised
        style={styles.continueCard}
        contentStyle={[styles.continueContent, styles.continueLoading]}
      >
        <ActivityIndicator color={palette.orange} />
      </Card>
    )
  }

  if (state.status === 'error' || state.status === 'done') {
    const isDone = state.status === 'done'
    return (
      <Card raised style={styles.continueCard} contentStyle={styles.continueContent}>
        <Text style={styles.continueLabel}>{isDone ? 'ぜんぶクリア！' : 'つづきから'}</Text>
        <Text style={styles.continueTitleSmall}>
          {isDone ? 'いまあるレッスンは全部終えたにゃ' : 'レッスンを読み込めませんでした'}
        </Text>
        <PrimaryButton
          label="駒塾をひらく"
          showChevron
          style={styles.continueButton}
          onPress={() => router.navigate('/(tabs)/lesson')}
        />
      </Card>
    )
  }

  const { lesson } = state
  const pieceType = pieceTypeForLessonTitle(lesson.lessonTitle) ?? 'fu'
  const progress =
    lesson.sectionTotalLessons > 0 ? lesson.sectionCompletedLessons / lesson.sectionTotalLessons : 0

  return (
    <Card raised style={styles.continueCard} contentStyle={styles.continueContent}>
      <View style={styles.continueHeader}>
        <View style={styles.pieceBox}>
          <Image source={getPieceImage(pieceType)} style={styles.pieceImage} resizeMode="contain" />
        </View>
        <View style={styles.continueText}>
          <Text style={styles.continueLabel}>つづきから</Text>
          <Text style={styles.continueTitle} numberOfLines={1}>
            {lesson.lessonTitle}
          </Text>
          <Text style={styles.continueMeta} numberOfLines={1}>
            {lesson.courseTitle} ・ セクション{lesson.sectionNumber}
          </Text>
        </View>
      </View>
      {/* セクションの中で終えたレッスンの数 */}
      <View style={styles.progressRow}>
        <ProgressBar progress={progress} height={12} style={styles.progressBar} />
        <Text style={styles.progressText}>
          {lesson.sectionCompletedLessons} / {lesson.sectionTotalLessons}
        </Text>
      </View>
      <PrimaryButton
        label={
          lesson.sectionCompletedLessons === 0 && lesson.sectionNumber === 1
            ? 'はじめる'
            : 'つづきからはじめる'
        }
        showChevron
        style={styles.continueButton}
        onPress={() => router.push(`/lesson/${lesson.courseId}/${lesson.lessonId}`)}
      />
    </Card>
  )
}

/** 詰将棋への行カード */
function TsumeshogiRow({ summary }: { summary: ReturnType<typeof useTsumeshogiSummary> }) {
  const router = useRouter()
  const next = summary?.next ?? null

  const subText = summary
    ? next
      ? `つぎは 問題${next.problemNumber} ・ ${summary.solved}/${summary.total} 解いた`
      : `${summary.solved}/${summary.total} 解いた`
    : ' '

  const handlePress = () => {
    if (next) {
      router.push({ pathname: '/tsumeshogi/[id]', params: { id: next.id } })
    } else {
      router.navigate('/(tabs)/tsumeshogi')
    }
  }

  return (
    <Card
      style={styles.tsumeCard}
      contentStyle={styles.tsumeContent}
      onPress={handlePress}
      accessibilityLabel={`詰将棋 ${HOME_TSUMESHOGI_MOVE_COUNT}手詰め ${subText}`}
    >
      <View style={styles.tsumeIconBox}>
        <Image source={getPieceImage('ou')} style={styles.tsumeIcon} resizeMode="contain" />
      </View>
      <View style={styles.tsumeText}>
        <Text style={styles.tsumeTitle}>詰将棋 {HOME_TSUMESHOGI_MOVE_COUNT}手詰め</Text>
        <Text style={styles.tsumeSub}>{subText}</Text>
      </View>
      <ChevronIcon />
    </Card>
  )
}

/** 駒猫と対局への行カード */
function VsCpuRow() {
  const router = useRouter()
  return (
    <Card
      style={styles.tsumeCard}
      contentStyle={styles.tsumeContent}
      onPress={() => router.push('/vs-cpu')}
      accessibilityLabel="駒猫と対局"
    >
      <View style={styles.tsumeIconBox}>
        <Image source={characterSitting} style={styles.vsCpuIcon} resizeMode="contain" />
      </View>
      <View style={styles.tsumeText}>
        <Text style={styles.tsumeTitle}>駒猫と対局</Text>
        <Text style={styles.tsumeSub}>強さを選んで1局 ・ ハートは使わない</Text>
      </View>
      <ChevronIcon />
    </Card>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: palette.cream,
  },
  content: {
    paddingBottom: spacing.xxl,
  },
  // 駒猫と吹き出し
  characterRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    paddingHorizontal: 20,
    height: 128,
  },
  character: {
    width: 110,
    height: 128,
  },
  bubble: {
    flexShrink: 1,
    marginBottom: 44,
  },
  // 今日の1問
  dailyCard: {
    marginHorizontal: spacing.screen,
    marginBottom: 14,
  },
  dailyContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  dailyContentDone: {
    opacity: 0.85,
  },
  dailyLoading: {
    height: 74,
    justifyContent: 'center',
  },
  dailyIconBox: {
    width: 48,
    height: 48,
    borderRadius: radius.small,
    backgroundColor: palette.orangeTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dailyIconBoxDone: {
    backgroundColor: palette.greenTint,
  },
  dailyCheck: {
    fontSize: 24,
    fontWeight: '900',
    color: palette.green,
  },
  dailyLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.orangeInk,
  },
  // つづきから
  continueCard: {
    marginHorizontal: spacing.screen,
  },
  continueContent: {
    padding: 18,
  },
  continueLoading: {
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  pieceBox: {
    width: 60,
    height: 60,
    borderRadius: 16,
    backgroundColor: palette.orangeTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pieceImage: {
    width: 38,
    height: 40,
  },
  continueText: {
    flex: 1,
    minWidth: 0,
  },
  continueLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.orangeInk,
  },
  continueTitle: {
    ...typography.title,
    color: palette.ink,
  },
  continueTitleSmall: {
    ...typography.heading,
    marginTop: 4,
    color: palette.ink,
  },
  continueMeta: {
    fontSize: 13,
    fontWeight: '500',
    color: palette.inkSub,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  progressBar: {
    flex: 1,
  },
  progressText: {
    fontSize: 14,
    fontWeight: '900',
    color: palette.ink,
  },
  continueButton: {
    marginTop: 18,
  },
  // 週間カード
  weekCard: {
    marginTop: 18,
    marginHorizontal: spacing.screen,
  },
  weekCardContent: {
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 12,
  },
  weekHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  weekTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: palette.ink,
  },
  weekTitleSub: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.inkSub,
  },
  heartsText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '700',
    color: palette.inkSub,
    textAlign: 'right',
  },
  // 詰将棋の行
  tsumeCard: {
    marginTop: 14,
    marginHorizontal: spacing.screen,
  },
  tsumeContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  tsumeIconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.small,
    backgroundColor: palette.orangeTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tsumeIcon: {
    width: 28,
    height: 30,
  },
  vsCpuIcon: {
    width: 36,
    height: 40,
  },
  tsumeText: {
    flex: 1,
  },
  tsumeTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: palette.ink,
  },
  tsumeSub: {
    fontSize: 13,
    fontWeight: '500',
    color: palette.inkSub,
  },
})
