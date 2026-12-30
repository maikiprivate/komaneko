/**
 * 駒塾タブ（すごろくの道）
 *
 * 以前の「コース一覧 → コース詳細」の2段をこの画面1枚にまとめた。
 * コースはヘッダー下のボタンで切り替える（2つ以上あるとき）。
 * 画面に戻るたびに読み直して、終えたレッスンを道に反映する。
 */

import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'

import { CourseBanner } from '@/components/lesson/CourseBanner'
import { JukuPath } from '@/components/lesson/JukuPath'
import { SkipTestEntry, SkipTestGuide } from '@/components/lesson/SkipTestEntry'
import { PrimaryButton, ScreenHeader, StatusBadge, Text } from '@/components/ui'
import { useTheme } from '@/components/useTheme'
import { spacing } from '@/constants/Theme'
import {
  type CourseData,
  type CourseDetailData,
  type LessonSummary,
  getCourse,
  getCourses,
} from '@/lib/api/lesson'
import { type SkipTestCourses, getSkipTestCourses } from '@/lib/api/skipTest'
import { useHearts } from '@/lib/hearts/useHearts'
import { pickCourseToContinue } from '@/lib/lesson/continueLesson'
import { readSelectedCourseId, storeSelectedCourseId } from '@/lib/lesson/selectedCourse'
import { dismissSkipGuide, readExperience, readSkipGuideDismissed } from '@/lib/skipTest/experience'
import { useWeeklyStreak } from '@/lib/streak/useWeeklyStreak'
import { suggestsSkipTest } from '@komaneko/shared'

export default function JukuScreen() {
  const { colors } = useTheme()
  const router = useRouter()
  const { width } = useWindowDimensions()
  const params = useLocalSearchParams<{ courseId?: string }>()
  const streakInfo = useWeeklyStreak()
  const { hearts } = useHearts()

  const [courses, setCourses] = useState<CourseData[]>([])
  /** 選んでいるコースの詳細（completedLessonIds 付き。進捗は一覧の courses から取る） */
  const [course, setCourse] = useState<CourseDetailData | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(params.courseId ?? null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  /** 飛び級テストの対象の章と自分の状態（古いサーバーや通信できないときは null。入口を出さない） */
  const [skip, setSkip] = useState<SkipTestCourses | null>(null)
  /** 経験者への飛び級の案内を出すか */
  const [showSkipGuide, setShowSkipGuide] = useState(false)
  const requestRef = useRef(0)
  const selectedIdRef = useRef(selectedId)
  selectedIdRef.current = selectedId

  const load = useCallback(async (preferredId: string | null, showSpinner: boolean) => {
    const request = ++requestRef.current
    if (showSpinner) setIsLoading(true)
    setError(null)
    try {
      const [list, storedId, skipData, experience, guideDismissed] = await Promise.all([
        getCourses(),
        readSelectedCourseId(),
        getSkipTestCourses().catch(() => null),
        readExperience(),
        readSkipGuideDismissed(),
      ])
      if (request !== requestRef.current) return
      setCourses(list)
      setSkip(skipData)
      setShowSkipGuide(
        suggestsSkipTest(experience) &&
          !guideDismissed &&
          !!skipData &&
          !skipData.courses.some((c) => c.unlocked),
      )
      const target =
        list.find((c) => c.id === (preferredId ?? storedId)) ??
        pickCourseToContinue(list) ??
        list[0] ??
        null
      if (!target) {
        setCourse(null)
        return
      }
      const detail = await getCourse(target.id)
      if (request !== requestRef.current) return
      setSelectedId(target.id)
      setCourse(detail)
    } catch (err) {
      if (request !== requestRef.current) return
      setError(err instanceof Error && err.message ? err.message : 'データの取得に失敗しました')
    } finally {
      if (request === requestRef.current) setIsLoading(false)
    }
  }, [])

  // 画面に来るたびに読み直す（初回だけぐるぐるを出す）
  const loadedOnceRef = useRef(false)
  useFocusEffect(
    useCallback(() => {
      load(selectedIdRef.current, !loadedOnceRef.current)
      loadedOnceRef.current = true
      return () => {
        // 画面を離れたら、遅れて届いた結果は捨てる
        requestRef.current++
      }
    }, [load]),
  )

  // 別の画面から courseId 付きで開かれたら、そのコースにする
  useEffect(() => {
    if (!params.courseId || params.courseId === selectedIdRef.current) return
    setSelectedId(params.courseId)
    storeSelectedCourseId(params.courseId)
    if (loadedOnceRef.current) load(params.courseId, true)
  }, [params.courseId, load])

  const handleSelectCourse = useCallback(
    (id: string) => {
      if (id === selectedIdRef.current) return
      setSelectedId(id)
      storeSelectedCourseId(id)
      load(id, true)
    },
    [load],
  )

  const handleLessonPress = useCallback(
    (lesson: LessonSummary) => {
      if (!course) return
      router.push(`/lesson/${course.id}/${lesson.id}`)
    },
    [course, router],
  )

  const courseSummary = course ? courses.find((c) => c.id === course.id) : undefined
  const skipCourse = course ? skip?.courses.find((c) => c.courseId === course.id) : undefined

  const openSkipTest = useCallback(
    (courseId: string) => router.push(`/skip-test/${courseId}`),
    [router],
  )
  const handleDismissGuide = useCallback(() => {
    dismissSkipGuide()
    setShowSkipGuide(false)
  }, [])

  return (
    <View style={[styles.container, { backgroundColor: colors.background.primary }]}>
      <ScreenHeader
        title="駒塾"
        right={
          <>
            <StatusBadge kind="streak" value={streakInfo.currentStreak} />
            <StatusBadge kind="hearts" value={hearts?.current ?? null} />
          </>
        }
      />
      {isLoading ? (
        <ActivityIndicator style={styles.loader} color={colors.button.primary} />
      ) : error ? (
        <View style={styles.message}>
          <Text style={[styles.messageText, { color: colors.text.secondary }]}>{error}</Text>
          <PrimaryButton
            label="再試行"
            size="small"
            onPress={() => load(selectedIdRef.current, true)}
            style={styles.retryButton}
          />
        </View>
      ) : !course || !courseSummary ? (
        <Text style={[styles.messageText, styles.message, { color: colors.text.secondary }]}>
          コースがありません
        </Text>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {showSkipGuide && skip && (
            <SkipTestGuide
              courses={skip.courses}
              onSelect={openSkipTest}
              onDismiss={handleDismissGuide}
            />
          )}
          <CourseBanner course={courseSummary} courses={courses} onSelect={handleSelectCourse} />
          {skip && skipCourse && (
            <SkipTestEntry
              course={skipCourse}
              rules={skip.rules}
              hearts={hearts?.current ?? null}
              onPress={() => openSkipTest(skipCourse.courseId)}
            />
          )}
          <View style={styles.path}>
            {course.sections.length === 0 ? (
              <Text style={[styles.messageText, { color: colors.text.secondary }]}>準備中</Text>
            ) : (
              <JukuPath course={course} width={width} onLessonPress={handleLessonPress} />
            )}
          </View>
        </ScrollView>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingTop: 4,
    paddingBottom: spacing.xxl,
  },
  path: {
    marginTop: 14,
  },
  loader: {
    marginTop: 24,
  },
  message: {
    alignItems: 'center',
    marginTop: 24,
    gap: 16,
    paddingHorizontal: spacing.screen,
  },
  messageText: {
    textAlign: 'center',
  },
  retryButton: {
    minWidth: 160,
  },
})
