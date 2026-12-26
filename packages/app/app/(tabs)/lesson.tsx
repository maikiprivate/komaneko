/**
 * コース一覧画面（駒塾タブ）
 */

import { useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'

import { BookIcon, ChevronIcon } from '@/components/icons/AppIcons'
import {
  Card,
  PrimaryButton,
  ProgressBar,
  ScreenHeader,
  StatusBadge,
  Text,
} from '@/components/ui'
import { useTheme } from '@/components/useTheme'
import { radius, spacing } from '@/constants/Theme'
import { type CourseData, getCourses } from '@/lib/api/lesson'
import { useHearts } from '@/lib/hearts/useHearts'
import { useWeeklyStreak } from '@/lib/streak/useWeeklyStreak'

export default function LessonScreen() {
  const { colors, palette } = useTheme()
  const router = useRouter()
  const streakInfo = useWeeklyStreak()
  const { hearts } = useHearts()
  const [courses, setCourses] = useState<CourseData[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const cancelledRef = useRef(false)

  const fetchCourses = useCallback(() => {
    cancelledRef.current = false
    setIsLoading(true)
    setError(null)

    getCourses()
      .then((data) => {
        if (cancelledRef.current) return
        setCourses(data)
      })
      .catch((err) => {
        if (!cancelledRef.current) setError(err.message || 'データの取得に失敗しました')
      })
      .finally(() => {
        if (!cancelledRef.current) setIsLoading(false)
      })
  }, [])

  useEffect(() => {
    fetchCourses()
    return () => {
      cancelledRef.current = true
    }
  }, [fetchCourses])

  const handleRetry = useCallback(() => {
    fetchCourses()
  }, [fetchCourses])

  const handleCoursePress = (course: CourseData) => {
    router.push(`/lesson/${course.id}`)
  }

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
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {isLoading ? (
          <ActivityIndicator style={styles.loader} color={colors.button.primary} />
        ) : error ? (
          <View style={styles.errorContainer}>
            <Text style={[styles.errorText, { color: colors.text.secondary }]}>{error}</Text>
            <PrimaryButton label="再試行" size="small" onPress={handleRetry} style={styles.retryButton} />
          </View>
        ) : courses.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.text.secondary }]}>
            コースがありません
          </Text>
        ) : (
          courses.map((course) => (
            <Card
              key={course.id}
              radius={radius.tile}
              contentStyle={styles.courseCard}
              onPress={() => handleCoursePress(course)}
              accessibilityLabel={`${course.title} ${course.progress.completedLessons} / ${course.progress.totalLessons} レッスン`}
            >
              <View style={[styles.iconContainer, { backgroundColor: palette.orange }]}>
                <BookIcon color={palette.white} size={24} />
              </View>
              <View style={styles.cardBody}>
                <Text style={[styles.courseTitle, { color: colors.text.primary }]} numberOfLines={1}>
                  {course.title}
                </Text>
                {course.description ? (
                  <Text
                    style={[styles.courseDescription, { color: colors.text.secondary }]}
                    numberOfLines={2}
                  >
                    {course.description}
                  </Text>
                ) : null}
                {course.sections.length > 0 ? (
                  <View style={styles.progressRow}>
                    <ProgressBar
                      progress={course.progress.progressPercent / 100}
                      height={8}
                      style={styles.progressBar}
                    />
                    <Text style={[styles.progressText, { color: colors.text.secondary }]}>
                      {course.progress.completedLessons} / {course.progress.totalLessons} レッスン
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.progressText, { color: colors.text.secondary }]}>準備中</Text>
                )}
              </View>
              <ChevronIcon />
            </Card>
          ))
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.screen,
    paddingTop: 4,
    paddingBottom: spacing.xxl,
    gap: 14,
  },
  loader: {
    marginTop: 24,
  },
  errorContainer: {
    alignItems: 'center',
    marginTop: 24,
    gap: 16,
  },
  errorText: {
    textAlign: 'center',
  },
  retryButton: {
    minWidth: 160,
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 24,
  },
  courseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: radius.small,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 4,
  },
  courseTitle: {
    fontSize: 16,
    fontWeight: '900',
  },
  courseDescription: {
    fontSize: 13,
    fontWeight: '500',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  progressBar: {
    flex: 1,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '700',
  },
})
