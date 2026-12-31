/**
 * 飛び級テストの画面
 *
 * 段階: はじめに（決まりと、受けられるか）→ テスト中（10問）→ 結果（合格・不合格）
 *
 * - ハート・1日1回・合否・レッスンを開くことは、すべてサーバーが決める。
 *   この画面は指した手をサーバーに送り、正解・不正解・相手の応手を受け取って見せるだけ
 * - ヒント・解説・やり直しはない。1問につき1回（間違えたら次の問題へ）
 * - 途中でやめたら不合格（ハートは戻らない）
 * 詳細: docs/designs/lesson-skip.md
 */

import { Stack, router, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { KomanekoComment } from '@/components/KomanekoComment'
import { CheckIcon, CloseIcon, HeartIcon } from '@/components/icons/AppIcons'
import { FeedbackOverlay } from '@/components/shogi/FeedbackOverlay'
import { PieceStand } from '@/components/shogi/PieceStand'
import { PromotionDialog } from '@/components/shogi/PromotionDialog'
import { ShogiBoard } from '@/components/shogi/ShogiBoard'
import { Card, PrimaryButton, SecondaryButton, SegmentedProgress, Text } from '@/components/ui'
import { useTheme } from '@/components/useTheme'
import Colors from '@/constants/Colors'
import { useBoardLayout } from '@/hooks/useBoardLayout'
import { useSkipTestBoard } from '@/hooks/useSkipTestBoard'
import { ApiError } from '@/lib/api/client'
import { getStreak } from '@/lib/api/learning'
import {
  type SkipTestCourse,
  type SkipTestOutcome,
  type SkipTestRules,
  type StartedSkipTest,
  abandonSkipTest,
  answerSkipTest,
  getSkipTestCourses,
  startSkipTest,
} from '@/lib/api/skipTest'
import { useHearts } from '@/lib/hearts/useHearts'
import { getPieceStandOrder } from '@/lib/shogi/perspective'
import type { BoardState } from '@/lib/shogi/types'
import {
  applyReply,
  outcomeMessage,
  questionLabel,
  skipEntryState,
  skipEntryText,
  toSfenMove,
} from '@/lib/skipTest/skipTest'
import { saveStreakData } from '@/lib/streak/streakStorage'
import type { SequenceMove } from '@/mocks/lessonData'

const confettiBackground = require('@/assets/images/background/confetti.png')
const characterImage = require('@/assets/images/character/sitting.png')

/** 相手の応手を見せるまでの時間（レッスンと同じ） */
const OPPONENT_DELAY_MS = 800

type Phase = 'intro' | 'playing' | 'result'

export default function SkipTestScreen() {
  // start=1: 駒塾の案内（SkipTestSheet）でもう「はじめる」を押したので、決まりの画面をとばしてすぐ始める
  const { courseId, start } = useLocalSearchParams<{ courseId: string; start?: string }>()
  const { palette } = useTheme()
  const insets = useSafeAreaInsets()
  const { hearts, updateFromConsumeResponse, refetch: refetchHearts } = useHearts()

  const [phase, setPhase] = useState<Phase>('intro')
  const [course, setCourse] = useState<SkipTestCourse | null>(null)
  const [rules, setRules] = useState<SkipTestRules | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [test, setTest] = useState<StartedSkipTest | null>(null)
  const [outcome, setOutcome] = useState<SkipTestOutcome | null>(null)

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const data = await getSkipTestCourses()
      setRules(data.rules)
      const found = data.courses.find((c) => c.courseId === courseId) ?? null
      setCourse(found)
      if (!found) setLoadError('この章の飛び級テストはありません')
    } catch (err) {
      setLoadError(err instanceof Error && err.message ? err.message : 'データの取得に失敗しました')
    }
  }, [courseId])

  useEffect(() => {
    load()
  }, [load])

  const handleStart = useCallback(async () => {
    if (!course) return
    setStarting(true)
    try {
      const started = await startSkipTest(course.courseId)
      updateFromConsumeResponse(started.hearts)
      setTest(started)
      setPhase('playing')
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NO_HEARTS_LEFT') {
        await refetchHearts()
      } else if (err instanceof ApiError && err.code !== 'NETWORK_ERROR') {
        Alert.alert('飛び級テスト', err.message)
      } else {
        Alert.alert('通信エラー', '通信に失敗しました。もう一度お試しください。')
      }
      await load()
    } finally {
      setStarting(false)
    }
  }, [course, updateFromConsumeResponse, refetchHearts, load])

  // 案内から来たときは1回だけ自動で始める（受けられないときは、はじめにの画面で理由を見せる）
  const autoStartedRef = useRef(false)
  useEffect(() => {
    if (start !== '1' || autoStartedRef.current || !course || !rules || hearts === null) return
    autoStartedRef.current = true
    if (skipEntryState(course, hearts.current, rules) === 'ready') handleStart()
  }, [start, course, rules, hearts, handleStart])

  const handleFinished = useCallback(async (result: SkipTestOutcome) => {
    setOutcome(result)
    setPhase('result')
    // 合格した日は連続記録に数える（サーバーが記録済み）。端末の記録をサーバーに合わせる
    if (result.streak) {
      try {
        const streak = await getStreak()
        await saveStreakData({
          currentCount: streak.currentCount,
          longestCount: streak.longestCount,
          lastActiveDate: streak.lastActiveDate,
          completedDates: streak.completedDates,
        })
      } catch {
        // 次にアプリを開いたときに合わせる
      }
    }
  }, [])

  if (phase === 'playing' && test && rules) {
    return <SkipTestPlay test={test} rules={rules} onFinished={handleFinished} />
  }

  if (phase === 'result' && outcome && rules) {
    return (
      <SkipTestResult
        outcome={outcome}
        rules={rules}
        courseTitle={course?.title ?? test?.courseTitle ?? ''}
        courseId={courseId}
      />
    )
  }

  // はじめに
  const heartCount = hearts?.current ?? null
  const state = course && rules ? skipEntryState(course, heartCount, rules) : null

  return (
    <>
      <Stack.Screen options={{ title: '飛び級テスト' }} />
      <ScrollView
        style={{ backgroundColor: palette.cream }}
        contentContainerStyle={[styles.introContent, { paddingBottom: insets.bottom + 24 }]}
      >
        {loadError ? (
          <View style={styles.center}>
            <Text style={styles.introNote}>{loadError}</Text>
            <PrimaryButton label="再試行" size="small" onPress={load} style={styles.retry} />
          </View>
        ) : !course || !rules || !state ? (
          <ActivityIndicator style={styles.loader} color={palette.orange} />
        ) : (
          <>
            <KomanekoComment
              message={
                state === 'ready'
                  ? 'わかる章はとばして\n先に進めるにゃ！'
                  : state === 'no_hearts'
                    ? 'ハートが足りないにゃ…'
                    : state === 'taken_today'
                      ? '今日はもう受けたにゃ'
                      : state === 'unlocked'
                        ? 'この章はもう開いているにゃ'
                        : '準備中にゃ'
              }
            />
            <Card raised style={styles.introCard} contentStyle={styles.introCardContent}>
              <Text style={styles.introEyebrow}>飛び級テスト</Text>
              <Text style={styles.introTitle}>「{course.title}」</Text>
              <Text style={styles.introLead}>
                合格すると、この章までのレッスンが「飛び級」で開くにゃ
              </Text>
              <View style={styles.rules}>
                <RuleRow
                  text={`盤の問題 ${rules.questionCount}問。${rules.passCount}問以上で合格`}
                />
                <RuleRow text={`はじめるときにハートを${rules.heartCost}つ使う（戻らない）`} />
                <RuleRow text="同じ章は1日1回まで（0時に切り替わる）" />
                <RuleRow text="ヒントと解説はなし。途中でやめると不合格" />
                <RuleRow text="開いたレッスンは、あとからふつうに学べる" />
              </View>
            </Card>

            <View style={styles.heartRow}>
              <HeartIcon size={18} />
              <Text style={styles.heartText}>
                いまのハート {heartCount ?? '-'} / {hearts?.max ?? 10}
              </Text>
            </View>

            {state !== 'ready' && (
              <View
                style={[
                  styles.stateBox,
                  state === 'no_hearts' ? styles.stateBoxWarn : styles.stateBoxInfo,
                ]}
              >
                <Text style={styles.stateText}>{skipEntryText(state, rules)}</Text>
                {state === 'taken_today' && course.today && (
                  <Text style={styles.stateSub}>
                    今日の結果: {course.today.correctCount} / {rules.questionCount} 問正解
                    {course.today.status === 'passed' ? '（合格）' : '（不合格）'}
                  </Text>
                )}
              </View>
            )}

            <View style={styles.actions}>
              {state === 'ready' ? (
                <PrimaryButton
                  label={`ハートを${rules.heartCost}つ使ってはじめる`}
                  onPress={handleStart}
                  loading={starting}
                />
              ) : state === 'unlocked' ? (
                <PrimaryButton
                  label="駒塾へ"
                  onPress={() => router.replace(`/(tabs)/lesson?courseId=${course.courseId}`)}
                />
              ) : null}
              <SecondaryButton label="もどる" onPress={() => router.back()} />
            </View>
          </>
        )}
      </ScrollView>
    </>
  )
}

function RuleRow({ text }: { text: string }) {
  return (
    <View style={styles.ruleRow}>
      <View style={styles.ruleCheck}>
        <CheckIcon size={11} strokeWidth={3.5} />
      </View>
      <Text style={styles.ruleText}>{text}</Text>
    </View>
  )
}

// =============================================================================
// テスト中
// =============================================================================

function SkipTestPlay({
  test,
  rules,
  onFinished,
}: {
  test: StartedSkipTest
  rules: SkipTestRules
  onFinished: (outcome: SkipTestOutcome) => void
}) {
  const { palette } = useTheme()
  const insets = useSafeAreaInsets()
  const boardLayout = useBoardLayout()

  const [index, setIndex] = useState(0)
  /** この問題で自分が指した手（古い順） */
  const movesRef = useRef<string[]>([])
  const [waiting, setWaiting] = useState(false)
  const [feedback, setFeedback] = useState<'none' | 'correct' | 'incorrect'>('none')
  const [instruction, setInstruction] = useState(test.problems[0]?.instruction ?? '')
  const [correctCount, setCorrectCount] = useState(0)
  const pendingOutcome = useRef<SkipTestOutcome | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const finishedRef = useRef(false)

  const question = test.problems[index] ?? null

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const setBoardRef = useRef<ReturnType<typeof useSkipTestBoard>['setBoard'] | null>(null)

  const handleMove = useCallback(
    async (move: SequenceMove, after: BoardState, before: BoardState) => {
      const usi = toSfenMove(move)
      if (!usi) return
      const moves = [...movesRef.current, usi]
      movesRef.current = moves
      setWaiting(true)
      try {
        const res = await answerSkipTest(test.attemptId, index, moves)
        if (res.result === 'continue' && res.reply) {
          const reply = res.reply
          timers.current.push(
            setTimeout(() => {
              const next = applyReply(after, reply)
              if (next) setBoardRef.current?.(next, reply === 'pass' ? null : lastMoveOf(reply))
              if (res.instruction) setInstruction(res.instruction)
              setWaiting(false)
            }, OPPONENT_DELAY_MS),
          )
          return
        }
        setCorrectCount(res.correctCount)
        pendingOutcome.current = res.outcome
        setFeedback(res.result === 'correct' ? 'correct' : 'incorrect')
      } catch (err) {
        setWaiting(false)
        if (err instanceof ApiError && err.code === 'SKIP_TEST_ATTEMPT_EXPIRED') {
          finishedRef.current = true
          Alert.alert('飛び級テスト', err.message, [
            {
              text: 'OK',
              onPress: () =>
                onFinished({
                  status: 'failed',
                  passed: false,
                  correctCount,
                  answeredCount: index,
                  unlockedCourseIds: [],
                  streak: null,
                }),
            },
          ])
          return
        }
        // 届かなかった手は取り消して、指す前の局面に戻す（もう一度指せる）
        movesRef.current = moves.slice(0, -1)
        setBoardRef.current?.(before, null)
        Alert.alert('通信エラー', '通信に失敗しました。もう一度指してください。')
      }
    },
    [test.attemptId, index, onFinished, correctCount],
  )

  const board = useSkipTestBoard({
    sfen: question?.sfen ?? null,
    locked: waiting || feedback !== 'none',
    onMove: handleMove,
  })
  setBoardRef.current = board.setBoard

  const handleFeedbackComplete = useCallback(() => {
    setFeedback('none')
    setWaiting(false)
    const done = pendingOutcome.current
    if (done) {
      finishedRef.current = true
      onFinished(done)
      return
    }
    movesRef.current = []
    const next = index + 1
    setIndex(next)
    setInstruction(test.problems[next]?.instruction ?? '')
  }, [index, onFinished, test.problems])

  /** やめる（不合格になる） */
  const handleQuit = useCallback(() => {
    Alert.alert(
      'テストをやめる？',
      `やめると不合格になるにゃ。使ったハート${rules.heartCost}つは戻らないにゃ`,
      [
        { text: 'つづける', style: 'cancel' },
        {
          text: 'やめる',
          style: 'destructive',
          onPress: async () => {
            finishedRef.current = true
            try {
              const result = await abandonSkipTest(test.attemptId)
              onFinished(result)
            } catch {
              onFinished({
                status: 'failed',
                passed: false,
                correctCount,
                answeredCount: index,
                unlockedCourseIds: [],
                streak: null,
              })
            }
          },
        },
      ],
    )
    return true
  }, [rules.heartCost, test.attemptId, onFinished, correctCount, index])

  // Android の戻るボタンもやめる確認にする
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handleQuit)
    return () => sub.remove()
  }, [handleQuit])

  if (!question || !board.boardState) {
    return (
      <View style={[styles.container, styles.center, { backgroundColor: palette.cream }]}>
        <ActivityIndicator color={palette.orange} />
      </View>
    )
  }

  const perspective = 'sente'
  const { top: topStand, bottom: bottomStand } = getPieceStandOrder(
    board.boardState.capturedPieces.sente,
    board.boardState.capturedPieces.gote,
    perspective,
  )

  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <View style={[styles.container, { backgroundColor: palette.cream }]}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity
            style={styles.closeButton}
            onPress={handleQuit}
            accessibilityRole="button"
            accessibilityLabel="テストをやめる"
          >
            <CloseIcon />
          </TouchableOpacity>
          <SegmentedProgress
            total={rules.questionCount}
            completed={index}
            style={styles.progressBar}
          />
          <View style={styles.testChip} accessible accessibilityLabel="飛び級テスト">
            <Text style={styles.testChipText}>飛び級</Text>
          </View>
        </View>

        <View style={styles.commentArea}>
          <KomanekoComment
            variant="peek"
            label={`${test.courseTitle} ・ ${questionLabel(index, rules.questionCount)}`}
            message={waiting && feedback === 'none' ? '……' : instruction}
          />
        </View>

        <View style={styles.boardArea} onLayout={boardLayout.onAreaLayout}>
          <View style={[styles.boardSection, !boardLayout.isReady && styles.hidden]}>
            <View style={styles.boardContent}>
              <PieceStand
                pieces={topStand.pieces}
                isOpponent={topStand.isOpponent}
                label={topStand.label}
                width={boardLayout.boardWidth}
              />
              <ShogiBoard
                board={board.boardState.board}
                perspective={perspective}
                cellSize={boardLayout.cellSize}
                onCellPress={board.handleCellPress}
                selectedPosition={board.selectedPosition}
                possibleMoves={board.possibleMoves}
                lastMove={board.lastMove}
              />
              <PieceStand
                pieces={bottomStand.pieces}
                isOpponent={bottomStand.isOpponent}
                label="あなた"
                width={boardLayout.boardWidth}
                onPiecePress={board.handleCapturedPress}
                selectedPiece={board.selectedCaptured}
              />
            </View>
            <FeedbackOverlay type={feedback} onComplete={handleFeedbackComplete} />
            <PromotionDialog
              visible={!!board.pendingPromotion}
              onSelect={board.handlePromotionSelect}
            />
          </View>
        </View>

        <View style={styles.playFooter}>
          <Text style={styles.playFooterText}>
            正解 {correctCount} 問 ・ {rules.passCount}問で合格 ・ ヒントなし
          </Text>
        </View>
        <View style={{ height: insets.bottom }} />
      </View>
    </>
  )
}

/** SFEN の手から、盤に印を付けるマス */
function lastMoveOf(usi: string) {
  const sq = (s: string) => ({ row: s.charCodeAt(1) - 97, col: 9 - Number(s[0]) })
  if (usi[1] === '*') return { to: sq(usi.slice(2, 4)) }
  return { from: sq(usi.slice(0, 2)), to: sq(usi.slice(2, 4)) }
}

// =============================================================================
// 結果
// =============================================================================

function SkipTestResult({
  outcome,
  rules,
  courseTitle,
  courseId,
}: {
  outcome: SkipTestOutcome
  rules: SkipTestRules
  courseTitle: string
  courseId: string
}) {
  const { palette } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const passed = outcome.passed

  const goJuku = () => {
    router.dismissAll()
    router.replace(`/(tabs)/lesson?courseId=${courseId}`)
  }
  const handleNext = () => {
    if (passed && outcome.streak?.updated) {
      router.dismissAll()
      router.replace(`/(tabs)/lesson?courseId=${courseId}`)
      router.push(`/streak-update?count=${outcome.streak.currentCount}`)
      return
    }
    goJuku()
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <View style={[styles.container, { backgroundColor: palette.cream }]}>
        {passed && (
          <View style={styles.confetti} pointerEvents="none">
            <Image
              source={confettiBackground}
              style={{ width, height: width * 1.5 }}
              resizeMode="cover"
            />
          </View>
        )}
        <View
          style={[
            styles.resultContent,
            { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
          ]}
        >
          <View style={styles.resultSpacer} />
          <View
            style={[
              styles.characterFrame,
              { backgroundColor: passed ? palette.greenSoft : palette.orangeSoft },
            ]}
          >
            <Image source={characterImage} style={styles.characterImage} resizeMode="contain" />
          </View>
          <Text style={[styles.resultTitle, { color: passed ? palette.orange : palette.inkSub }]}>
            {passed ? '飛び級 合格！' : '不合格'}
          </Text>
          <Text style={styles.resultMessage}>
            {outcomeMessage(passed, outcome.correctCount, rules, outcome.answeredCount)}
          </Text>

          <Card style={styles.scoreCard} contentStyle={styles.scoreCardContent}>
            <Text style={styles.scoreLabel}>「{courseTitle}」の飛び級テスト</Text>
            <View style={styles.scoreRow}>
              <Text style={styles.scoreMain}>{outcome.correctCount}</Text>
              <Text style={styles.scoreSub}>/ {rules.questionCount} 問正解</Text>
            </View>
            <Text style={styles.scoreNote}>
              {passed
                ? `${outcome.unlockedCourseIds.length > 1 ? `この章までの${outcome.unlockedCourseIds.length}つの章` : 'この章'}のレッスンが「飛び級」で開いたにゃ。完了の扱いではないので、あとからふつうに学べるにゃ`
                : outcome.answeredCount < rules.questionCount
                  ? `途中でやめたので不合格にゃ（${rules.passCount}問以上で合格）`
                  : `${rules.passCount}問以上で合格にゃ。ハートは戻らないにゃ`}
            </Text>
          </Card>

          <View style={styles.resultSpacer} />
          <View style={styles.actions}>
            <PrimaryButton
              label={passed ? '駒塾で見る' : '駒塾へもどる'}
              showChevron={passed}
              onPress={handleNext}
            />
          </View>
        </View>
      </View>
    </>
  )
}

const { palette } = Colors

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 },
  loader: { marginTop: 48 },
  retry: { minWidth: 160 },
  introContent: { paddingTop: 12, paddingHorizontal: 0, gap: 14 },
  introCard: { marginHorizontal: 20 },
  introCardContent: { padding: 20, gap: 6 },
  introEyebrow: { fontSize: 12, fontWeight: '900', color: palette.orangeInk, letterSpacing: 1 },
  introTitle: { fontSize: 22, fontWeight: '900', color: palette.ink },
  introLead: { fontSize: 14, fontWeight: '700', color: palette.inkSub, lineHeight: 21 },
  introNote: { fontSize: 15, color: palette.inkSub, textAlign: 'center' },
  rules: { marginTop: 10, gap: 9 },
  ruleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  ruleCheck: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: palette.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  ruleText: { flex: 1, fontSize: 14, fontWeight: '700', color: palette.ink, lineHeight: 20 },
  heartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heartText: { fontSize: 14, fontWeight: '900', color: palette.ink },
  stateBox: { marginHorizontal: 20, borderRadius: 16, padding: 14, gap: 4 },
  stateBoxWarn: { backgroundColor: palette.orangeSoft },
  stateBoxInfo: { backgroundColor: palette.orangeTint },
  stateText: { fontSize: 14, fontWeight: '900', color: palette.ink, textAlign: 'center' },
  stateSub: { fontSize: 13, fontWeight: '700', color: palette.inkSub, textAlign: 'center' },
  actions: { paddingHorizontal: 20, gap: 10, marginTop: 4 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 12,
    gap: 8,
  },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  progressBar: { flex: 1 },
  testChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: palette.orangeSoft,
  },
  testChipText: { fontSize: 12, fontWeight: '900', color: palette.orangeText },
  commentArea: { paddingTop: 18, paddingBottom: 8 },
  boardArea: { flex: 1 },
  boardSection: { position: 'relative' },
  boardContent: { alignItems: 'center', gap: 4 },
  hidden: { opacity: 0 },
  playFooter: { paddingVertical: 16, alignItems: 'center' },
  playFooterText: { fontSize: 13, fontWeight: '700', color: palette.inkSub },
  confetti: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  resultContent: { flex: 1, paddingHorizontal: 24, alignItems: 'center' },
  resultSpacer: { flex: 1 },
  characterFrame: {
    width: 150,
    height: 150,
    borderRadius: 75,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    marginBottom: 18,
  },
  characterImage: { width: 190, height: 190, marginTop: 28 },
  resultTitle: { fontSize: 32, fontWeight: '900', letterSpacing: 1, marginBottom: 8 },
  resultMessage: {
    fontSize: 15,
    fontWeight: '700',
    color: palette.inkSub,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 20,
  },
  scoreCard: { alignSelf: 'stretch' },
  scoreCardContent: { padding: 18, alignItems: 'center', gap: 6 },
  scoreLabel: { fontSize: 13, fontWeight: '900', color: palette.inkSub },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  scoreMain: { fontSize: 40, fontWeight: '900', color: palette.ink },
  scoreSub: { fontSize: 16, fontWeight: '700', color: palette.inkSub },
  scoreNote: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.inkSub,
    textAlign: 'center',
    lineHeight: 20,
  },
})
