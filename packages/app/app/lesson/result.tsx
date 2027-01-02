/**
 * レッスン結果画面
 *
 * レッスン完了後に正答率と次のアクションを表示
 *
 * 注: ストリーク更新はレッスン画面（[lessonId].tsx）のAPI呼び出しで処理されるため、
 * この画面ではストリーク関連の処理は行わない。
 */

import { Stack, router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Animated, Image, StyleSheet, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import { RegisterPromptModal } from '@/components/auth/RegisterPromptModal'
import { LessonFeedbackCard } from '@/components/feedback/LessonFeedbackCard'
import { CheckIcon, ClockIcon, HeartIcon } from '@/components/icons/AppIcons'
import { SkipSuggestSheet } from '@/components/lesson/SkipSuggestSheet'
import { PrimaryButton, ProgressBar, SecondaryButton, Text, TextButton } from '@/components/ui'
import { useTheme } from '@/components/useTheme'
import Colors from '@/constants/Colors'
import { type CourseDetailData, type LessonSummary, getCourse, getCourses } from '@/lib/api/lesson'
import { type SkipTestCourses, getSkipTestCourses } from '@/lib/api/skipTest'
import { getJstDateString } from '@/lib/daily/dailyState'
import { useHearts } from '@/lib/hearts/useHearts'
import { NEXT_COURSE_COMING_SOON, isLastChapter } from '@/lib/lesson/comingSoon'
import { findNextLesson } from '@/lib/lesson/nextLesson'
import {
  type PerfectRun,
  dismissSkipSuggest,
  readPerfectRun,
  readSkipSuggestDismissed,
  skipSuggestion,
} from '@/lib/skipTest/suggest'

/** 結果を見せてから、飛び級テストを勧めるまで（紙吹雪と数字を先に見せる） */
const SUGGEST_DELAY_MS = 900

const confettiBackground = require('@/assets/images/background/confetti.png')

/** 紙吹雪を見出しの少し上で消す（文字に重ならないように）。消えはじめてから消えきるまでの高さ */
const CONFETTI_FADE = 56
/** 見出しの上に空けるすきま */
const CONFETTI_GAP = 4
/** この高さより低い画面（SE など）では、駒猫の丸を小さくする */
const COMPACT_HEIGHT = 720
const characterImage = require('@/assets/images/character/sitting.png')

export default function LessonResultScreen() {
  const { colors, palette } = useTheme()
  const { width: screenWidth, height: screenHeight } = useWindowDimensions()
  const compact = screenHeight < COMPACT_HEIGHT
  // 見出し（レッスン完了！）の上の位置。紙吹雪はここで消えきるようにする（測るまでは出さない）
  const [messageTop, setMessageTop] = useState<number | null>(null)
  const scrollY = useRef(new Animated.Value(0)).current
  const confettiShift = useRef(Animated.multiply(scrollY, -1)).current
  const insets = useSafeAreaInsets()
  const { hearts } = useHearts()
  const params = useLocalSearchParams<{
    correct: string
    total: string
    courseId: string
    lessonId: string
    time: string
    incorrectIds?: string
    /** 対局のステップで目的を果たした（'1'） */
    matchWon?: string
  }>()

  // 次のレッスン（同じコースの並びで次。ユニットをまたぐ。最後のレッスンなら null）。
  // 読めなかったときも null にして「終了する」だけ出す
  const [nextLesson, setNextLesson] = useState<LessonSummary | null>(null)
  const [course, setCourse] = useState<CourseDetailData | null>(null)
  // 最後の章の最後のレッスンなら「次のコースは準備中」と出す（読めなければ出さない）
  const [isFinalLesson, setIsFinalLesson] = useState(false)
  useEffect(() => {
    if (!params.courseId || !params.lessonId) return
    let cancelled = false
    const courseId = params.courseId
    const lessonId = params.lessonId
    getCourse(courseId)
      .then(async (course) => {
        if (cancelled) return
        setCourse(course)
        const next = findNextLesson(course, lessonId)
        setNextLesson(next)
        if (next) return
        const courses = await getCourses().catch(() => null)
        if (!cancelled && courses) setIsFinalLesson(isLastChapter(courses, courseId))
      })
      .catch((err) => {
        console.warn('[LessonResult] 次のレッスンを読めませんでした:', err)
      })
    return () => {
      cancelled = true
    }
  }, [params.courseId, params.lessonId])

  // 連続で正解した人に飛び級テストを勧める（lib/skipTest/suggest.ts）。
  // 読めないとき（古いサーバー・通信できない）は勧めない
  const [suggestData, setSuggestData] = useState<{
    skip: SkipTestCourses | null
    run: PerfectRun | null
    dismissedDate: string | null
  } | null>(null)
  useEffect(() => {
    if (!params.courseId) return
    let cancelled = false
    Promise.all([
      getSkipTestCourses().catch(() => null),
      readPerfectRun(),
      readSkipSuggestDismissed(params.courseId),
    ]).then(([skip, run, dismissedDate]) => {
      if (!cancelled) setSuggestData({ skip, run, dismissedDate })
    })
    return () => {
      cancelled = true
    }
  }, [params.courseId])

  const skipCourse = suggestData?.skip?.courses.find((c) => c.courseId === params.courseId) ?? null
  // 一度決めたら、ハートが回復しても「受ける」に変わるだけで、出す・出さないは変えない
  const [suggestion, setSuggestion] = useState<'ready' | 'no_hearts' | null | undefined>(undefined)
  const [suggestOpen, setSuggestOpen] = useState(false)
  // ゲストに登録を勧めるモーダルが出たら、重ねて出さない
  const registerShownRef = useRef(false)
  const heartsCurrent = hearts?.current ?? null
  useEffect(() => {
    if (suggestion !== undefined || !suggestData || !course || heartsCurrent === null) return
    if (!params.courseId || !params.lessonId) return
    setSuggestion(
      skipSuggestion({
        courseId: params.courseId,
        lessonId: params.lessonId,
        run: suggestData.run,
        skipCourse,
        rules: suggestData.skip?.rules ?? null,
        course,
        hearts: heartsCurrent,
        dismissedDate: suggestData.dismissedDate,
        today: getJstDateString(),
      }),
    )
  }, [suggestion, suggestData, course, heartsCurrent, skipCourse, params.courseId, params.lessonId])
  useEffect(() => {
    if (!suggestion) return
    const timer = setTimeout(() => {
      if (!registerShownRef.current) setSuggestOpen(true)
    }, SUGGEST_DELAY_MS)
    return () => clearTimeout(timer)
  }, [suggestion])

  // 必須パラメータの検証
  if (!params.courseId || !params.lessonId) {
    return (
      <View style={[styles.background, { backgroundColor: palette.cream }]}>
        <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <Text style={[styles.title, { color: colors.text.primary }]}>
            パラメータが不足しています
          </Text>
          <PrimaryButton label="ホームに戻る" onPress={() => router.dismissAll()} />
        </View>
      </View>
    )
  }

  const correctCount = Number(params.correct) || 0
  const totalCount = Number(params.total) || 0
  const percentage = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0
  const isPerfect = correctCount === totalCount
  const timeString = params.time || '0:00'
  // 指す問題のない「座学」のレッスン（正答率は出さない）
  const isLecture = totalCount === 0

  // 対局のステップで目的を果たした（「駒猫に勝った！」を出す）
  const matchWon = params.matchWon === '1'

  // 正答率に応じたメッセージ
  const getMessage = () => {
    if (isLecture && matchWon) return '駒猫に勝ったにゃ！習ったことが使えたにゃ〜'
    if (isLecture) return '最後まで読めたにゃ！えらいにゃ〜'
    if (percentage === 100) return 'パーフェクトにゃ！すごいにゃ〜！'
    if (percentage >= 80) return 'よくできたにゃ！その調子にゃ〜'
    if (percentage >= 60) return 'まあまあにゃ！もう少し頑張るにゃ'
    return '復習するにゃ！何度もやれば覚えるにゃ〜'
  }

  // ホームに戻る
  const handleGoHome = () => {
    router.dismissAll()
  }

  // 間違えた問題を復習
  // dismissAll + push: スタックを駒塾タブ（すごろくの道）まで戻してから新画面を開く
  // これにより「戻る」で駒塾タブに戻れる正しいスタック構造になる
  // isReview=true: 復習時はAPI記録しない（ハート消費なし）
  // incorrectIds: 復習対象の問題ID（カンマ区切り）
  const handleRetry = () => {
    router.dismissAll()
    const incorrectIds = params.incorrectIds || ''
    router.push(
      `/lesson/${params.courseId}/${params.lessonId}?isReview=true&incorrectIds=${incorrectIds}`,
    )
  }

  // 飛び級テストへ（決まりの画面で、もう一度「はじめる」を押してからハートを使う）
  // 押したらその日はこの章で勧めない（決まりの画面でやめても、またすぐには出さない）
  const handleStartSkip = () => {
    setSuggestOpen(false)
    dismissSkipSuggest(params.courseId, getJstDateString())
    router.dismissAll()
    router.push(`/skip-test/${params.courseId}`)
  }

  // あとで: その日はこの章で出さない
  const handleSkipLater = () => {
    setSuggestOpen(false)
    dismissSkipSuggest(params.courseId, getJstDateString())
  }

  // 次のレッスンへ
  const handleNextLesson = () => {
    if (nextLesson) {
      // dismissAll + push: スタックを駒塾タブまで戻してから次のレッスンを開く
      router.dismissAll()
      router.push(`/lesson/${params.courseId}/${nextLesson.id}`)
    }
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: false,
        }}
      />
      {/* ゲストには、何回か終えたあとに1回だけ登録を勧める */}
      <RegisterPromptModal
        onShown={() => {
          registerShownRef.current = true
        }}
      />
      {suggestion && suggestData?.skip && (
        <SkipSuggestSheet
          visible={suggestOpen}
          courseTitle={course?.title ?? ''}
          rules={suggestData.skip.rules}
          hearts={hearts}
          onStart={handleStartSkip}
          onLater={handleSkipLater}
        />
      )}
      <View style={[styles.background, { backgroundColor: palette.cream }]}>
        {/* 紙吹雪は駒猫のまわりだけ。見出しの少し上でクリーム色に溶かして、文字に重ねない。
            スクロールの外に置いて、スクロールに合わせて動かす。スクロールはステータスバーの下から
            （iOS のスクロールのふちのぼかしが、ステータスバーのところの紙吹雪にかからないように） */}
        {messageTop !== null && messageTop > CONFETTI_FADE && (
          <Animated.View
            style={[
              styles.confettiContainer,
              {
                height: insets.top + messageTop - CONFETTI_GAP,
                transform: [{ translateY: confettiShift }],
              },
            ]}
            pointerEvents="none"
          >
            <Image
              source={confettiBackground}
              style={{ width: screenWidth, height: screenWidth * 1.5 }}
              resizeMode="cover"
            />
            <View style={styles.confettiFade} pointerEvents="none">
              <Svg width={screenWidth} height={CONFETTI_FADE} pointerEvents="none">
                <Defs>
                  <LinearGradient id="confettiFade" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={palette.cream} stopOpacity="0" />
                    <Stop offset="1" stopColor={palette.cream} stopOpacity="1" />
                  </LinearGradient>
                </Defs>
                <Rect width={screenWidth} height={CONFETTI_FADE} fill="url(#confettiFade)" />
              </Svg>
            </View>
          </Animated.View>
        )}
        <Animated.ScrollView
          style={[styles.scroll, { marginTop: insets.top }]}
          contentContainerStyle={[
            styles.container,
            {
              paddingBottom: insets.bottom + 24,
            },
          ]}
          showsVerticalScrollIndicator={false}
          bounces={false}
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
            useNativeDriver: true,
          })}
        >
          <View style={styles.spacerTop} />

          {/* 駒猫キャラクター（丸フレーム付き） */}
          <View style={styles.characterSection}>
            <View
              style={[
                styles.characterFrame,
                compact && styles.characterFrameCompact,
                { backgroundColor: palette.greenSoft },
              ]}
            >
              <Image
                source={characterImage}
                style={[styles.characterImage, compact && styles.characterImageCompact]}
                resizeMode="contain"
              />
            </View>
          </View>

          {/* タイトルとメッセージ */}
          <View
            style={[styles.messageSection, compact && styles.messageSectionCompact]}
            onLayout={(e) => setMessageTop(e.nativeEvent.layout.y)}
          >
            <Text style={[styles.title, { color: palette.orange }]}>レッスン完了！</Text>
            <Text style={[styles.comment, { color: colors.text.secondary }]}>{getMessage()}</Text>
            {matchWon && (
              <View style={styles.matchBadge} testID="result-match-won">
                <Text style={styles.matchBadgeText}>駒猫に勝った！</Text>
              </View>
            )}
          </View>

          {/* 正答率プログレスバー（座学は出さない） */}
          {!isLecture && (
            <View style={styles.progressSection}>
              <View style={styles.progressBarContainer}>
                <ProgressBar progress={percentage / 100} height={16} style={styles.progressBarBg} />
                <Text style={[styles.progressPercent, { color: palette.orangeInk }]}>
                  {percentage}%
                </Text>
              </View>
            </View>
          )}

          {/* 統計情報カード */}
          <View style={styles.statsSection}>
            {!isLecture && (
              <View
                style={[
                  styles.statCard,
                  { backgroundColor: colors.card.background, borderColor: colors.card.border },
                ]}
              >
                <View style={[styles.statCheck, { backgroundColor: palette.green }]}>
                  <CheckIcon size={12} strokeWidth={3.5} />
                </View>
                <View style={styles.statValueRow}>
                  <Text style={[styles.statValueMain, { color: colors.text.primary }]}>
                    {correctCount}
                  </Text>
                  <Text style={[styles.statValueSub, { color: colors.text.secondary }]}>
                    /{totalCount}
                  </Text>
                </View>
                <Text style={[styles.statLabel, { color: colors.text.secondary }]}>正答数</Text>
              </View>
            )}
            <View
              style={[
                styles.statCard,
                { backgroundColor: colors.card.background, borderColor: colors.card.border },
              ]}
            >
              <ClockIcon size={20} color={palette.orange} />
              <View style={styles.statValueRow}>
                <Text style={[styles.statValueTime, { color: colors.text.primary }]}>
                  {timeString}
                </Text>
              </View>
              <Text style={[styles.statLabel, { color: colors.text.secondary }]}>完了時間</Text>
            </View>
            <View
              style={[
                styles.statCard,
                { backgroundColor: colors.card.background, borderColor: colors.card.border },
              ]}
            >
              <HeartIcon size={18} />
              <View style={styles.statValueRow}>
                <Text style={[styles.statValueMain, { color: colors.text.primary }]}>
                  {hearts?.current ?? '-'}
                </Text>
                <Text style={[styles.statValueSub, { color: colors.text.secondary }]}>
                  /{hearts?.max ?? 10}
                </Text>
              </View>
              <Text style={[styles.statLabel, { color: colors.text.secondary }]}>体力</Text>
            </View>
          </View>

          {/* どうだったにゃ？（送らずにそのまま下のボタンで進める） */}
          <View style={styles.feedbackSection}>
            <LessonFeedbackCard lessonId={params.lessonId} />
          </View>

          <View style={styles.spacerBottom} />

          {/* アクションボタン */}
          <View style={styles.actions}>
            {!isPerfect && <SecondaryButton label="間違えた問題を復習" onPress={handleRetry} />}
            {nextLesson ? (
              <>
                <PrimaryButton label="次のレッスンへ" showChevron onPress={handleNextLesson} />
                <TextButton label="終了する" onPress={handleGoHome} />
              </>
            ) : (
              // コースの最後のレッスン: 駒塾の一覧に戻る（章が終わっていれば「次の章へ」が出る）
              <>
                {isFinalLesson && (
                  <Text style={[styles.comingSoon, { color: palette.orangeInk }]}>
                    {NEXT_COURSE_COMING_SOON}
                  </Text>
                )}
                <PrimaryButton label="終了する" onPress={handleGoHome} />
              </>
            )}
          </View>
        </Animated.ScrollView>
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  statCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  background: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  confettiContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  confettiFade: {
    position: 'absolute',
    left: 0,
    bottom: 0,
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: 24,
  },
  spacerTop: {
    flex: 0.8,
  },
  characterSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  characterFrame: {
    width: 160,
    height: 160,
    borderRadius: 80,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  characterImage: {
    width: 200,
    height: 200,
    marginTop: 30,
  },
  characterFrameCompact: {
    width: 120,
    height: 120,
    borderRadius: 60,
  },
  characterImageCompact: {
    width: 150,
    height: 150,
    marginTop: 22,
  },
  messageSection: {
    alignItems: 'center',
    marginBottom: 32,
  },
  messageSectionCompact: {
    marginBottom: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: 8,
  },
  comment: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  matchBadge: {
    marginTop: 10,
    alignSelf: 'center',
    backgroundColor: Colors.palette.orangeSoft,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  matchBadgeText: {
    fontSize: 14,
    fontWeight: '900',
    color: Colors.palette.orangeText,
  },
  progressSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  progressBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: 12,
  },
  progressBarBg: {
    flex: 1,
  },
  progressPercent: {
    fontSize: 24,
    fontWeight: '800',
    minWidth: 60,
    textAlign: 'right',
  },
  statsSection: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
  },
  statCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 18,
    borderWidth: 1.5,
    gap: 4,
  },
  statValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    height: 34,
    gap: 2,
  },
  statValueMain: {
    fontSize: 28,
    fontWeight: '900',
  },
  statValueSub: {
    fontSize: 18,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  statValueTime: {
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 34,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  feedbackSection: {
    marginTop: 16,
  },
  spacerBottom: {
    flex: 1,
  },
  actions: {
    gap: 12,
    // 感想のカードとのあいだ（下の余白が縮んで0になっても、カードの上と同じだけ空ける）
    marginTop: 16,
  },
  comingSoon: {
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
  },
})
