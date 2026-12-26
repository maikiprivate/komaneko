/**
 * セクション一覧画面
 * - セクションごとにグループ化
 * - タイムライン風のレッスンリスト
 * - スティッキーセクションヘッダー
 */

import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  SectionList,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { CheckIcon, ChevronIcon, LockIcon } from '@/components/icons/AppIcons'
import { PrimaryButton, Text } from '@/components/ui'
import { useTheme } from '@/components/useTheme'
import { borderWidth, radius } from '@/constants/Theme'
import { getCourse, type CourseData, type LessonSummary } from '@/lib/api/lesson'

/** レッスンの状態 */
type LessonStatus = 'available' | 'completed' | 'locked'

/**
 * レッスンの状態を判定
 *
 * @param lessonId - 判定対象のレッスンID
 * @param completedSet - 完了済みレッスンIDのSet
 * @param previousLessonId - 前のレッスンのID（最初のレッスンはnull）
 */
const getLessonStatus = (
  lessonId: string,
  completedSet: Set<string>,
  previousLessonId: string | null
): LessonStatus => {
  // 完了済みなら completed
  if (completedSet.has(lessonId)) {
    return 'completed'
  }

  // 最初のレッスン or 前のレッスンが完了 → available
  const isFirstLesson = previousLessonId === null
  const isPreviousCompleted = previousLessonId !== null && completedSet.has(previousLessonId)
  if (isFirstLesson || isPreviousCompleted) {
    return 'available'
  }

  // それ以外は locked
  return 'locked'
}

export default function SectionListScreen() {
  const { colors, palette } = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { courseId } = useLocalSearchParams<{ courseId: string }>()

  const [course, setCourse] = useState<CourseData | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const cancelledRef = useRef(false)

  const fetchCourse = useCallback(() => {
    if (!courseId) {
      setError('コースIDが指定されていません')
      setIsLoading(false)
      return
    }

    cancelledRef.current = false
    setIsLoading(true)
    setError(null)

    getCourse(courseId)
      .then((data) => {
        if (cancelledRef.current) return
        setCourse(data)
      })
      .catch((err) => {
        if (!cancelledRef.current) setError(err.message || 'データの取得に失敗しました')
      })
      .finally(() => {
        if (!cancelledRef.current) setIsLoading(false)
      })
  }, [courseId])

  useEffect(() => {
    fetchCourse()
    return () => {
      cancelledRef.current = true
    }
  }, [fetchCourse])

  // SectionList用のデータ形式に変換（メモ化）
  // Note: Hooksは早期リターンより前に配置する必要がある
  const sections = useMemo(() => {
    if (!course) return []

    const completedSet = new Set(course.completedLessonIds ?? [])
    // セクションをまたいで前のレッスン情報を追跡
    let previousLessonId: string | null = null
    let previousStatus: LessonStatus | null = null

    return course.sections.map((section, sectionIndex) => ({
      ...section,
      sectionNumber: sectionIndex + 1,
      data: section.lessons.map((lesson, lessonIndex) => {
        const status = getLessonStatus(lesson.id, completedSet, previousLessonId)

        const result = {
          ...lesson,
          lessonIndex,
          status,
          isFirst: lessonIndex === 0,
          isLast: lessonIndex === section.lessons.length - 1,
          prevStatus: previousStatus,
        }

        // 次のレッスンのために現在の情報を保存
        previousLessonId = lesson.id
        previousStatus = status
        return result
      }),
    }))
  }, [course])

  const handleRetry = useCallback(() => {
    fetchCourse()
  }, [fetchCourse])

  const handleLessonPress = useCallback(
    (lesson: LessonSummary, status: LessonStatus) => {
      if (!courseId) return
      // ロックされたレッスンは開けない
      if (status === 'locked') return
      router.push(`/lesson/${courseId}/${lesson.id}`)
    },
    [courseId, router]
  )

  // レッスンの状態に応じたスタイル
  const getLessonStyle = useCallback(
    (status: LessonStatus) => {
      switch (status) {
        case 'completed':
          return {
            nodeBg: palette.green,
            nodeColor: palette.white,
            textColor: colors.text.primary,
            lineColor: palette.green,
          }
        case 'available':
          return {
            nodeBg: palette.orange,
            nodeColor: palette.white,
            textColor: colors.text.primary,
            lineColor: palette.orange,
          }
        case 'locked':
          return {
            nodeBg: palette.lockFill,
            nodeColor: palette.inkFaint,
            textColor: colors.text.secondary,
            lineColor: colors.border,
          }
      }
    },
    [colors, palette]
  )

  // ローディング表示
  if (isLoading) {
    return (
      <>
        <Stack.Screen options={{ title: '読み込み中...' }} />
        <View style={[styles.container, styles.centerContent, { backgroundColor: palette.cream }]}>
          <ActivityIndicator color={colors.button.primary} />
        </View>
      </>
    )
  }

  // エラー表示
  if (error || !course) {
    return (
      <>
        <Stack.Screen options={{ title: 'エラー' }} />
        <View style={[styles.container, styles.centerContent, { backgroundColor: palette.cream }]}>
          <Text style={[styles.errorText, { color: colors.text.secondary }]}>
            {error || 'コースが見つかりません'}
          </Text>
          <PrimaryButton label="再試行" size="small" onPress={handleRetry} style={styles.retryButton} />
        </View>
      </>
    )
  }

  // セクションが空の場合
  if (sections.length === 0) {
    return (
      <>
        <Stack.Screen options={{ title: course.title }} />
        <View style={[styles.container, styles.centerContent, { backgroundColor: palette.cream }]}>
          <Text style={[styles.emptyText, { color: colors.text.secondary }]}>
            セクションがありません
          </Text>
        </View>
      </>
    )
  }

  return (
    <>
      <Stack.Screen options={{ title: course.title }} />
      <View style={[styles.container, { backgroundColor: palette.cream }]}>
        <SectionList
          sections={sections}
          stickySectionHeadersEnabled={true}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 24 },
          ]}
          renderSectionHeader={({ section }) => (
            <View style={[styles.sectionHeader, { backgroundColor: palette.orangeSoft }]}>
              <Text style={[styles.sectionTitle, { color: palette.orangeText }]} numberOfLines={1}>
                セクション{section.sectionNumber} ・ {section.title}
              </Text>
            </View>
          )}
          renderItem={({ item: lesson }) => {
            const style = getLessonStyle(lesson.status)
            const prevStyle = lesson.prevStatus ? getLessonStyle(lesson.prevStatus) : null

            return (
              <View
                style={[
                  styles.lessonItem,
                  { backgroundColor: colors.card.background, borderColor: colors.card.border },
                  lesson.isFirst && styles.lessonItemFirst,
                  lesson.isLast && styles.lessonItemLast,
                ]}
              >
                {/* タイムライン（左側の線とノード） */}
                <View style={styles.timeline}>
                  {/* 上部の線（1番目はスペーサーで高さを揃える） */}
                  <View
                    style={[
                      styles.lineTop,
                      {
                        backgroundColor: lesson.isFirst
                          ? 'transparent'
                          : (prevStyle?.lineColor ?? colors.border),
                      },
                    ]}
                  />

                  {/* ノード（丸） */}
                  <View style={[styles.node, { backgroundColor: style.nodeBg }]}>
                    {lesson.status === 'locked' ? (
                      <LockIcon size={13} color={style.nodeColor} />
                    ) : lesson.status === 'completed' ? (
                      <CheckIcon size={14} color={style.nodeColor} />
                    ) : (
                      <Text style={[styles.nodeNumber, { color: style.nodeColor }]}>
                        {lesson.lessonIndex + 1}
                      </Text>
                    )}
                  </View>

                  {/* 下部の線（最後はスペーサーで高さを揃える） */}
                  <View
                    style={[
                      styles.lineBottom,
                      {
                        backgroundColor: lesson.isLast
                          ? 'transparent'
                          : style.lineColor,
                      },
                    ]}
                  />
                </View>

                {/* レッスン情報（右側） */}
                <TouchableOpacity
                  style={[
                    styles.lessonContent,
                    lesson.status === 'available' && styles.lessonContentActive,
                    lesson.status === 'available' && {
                      borderColor: palette.orange,
                      backgroundColor: palette.orangeTint,
                    },
                  ]}
                  onPress={() => handleLessonPress(lesson, lesson.status)}
                  activeOpacity={lesson.status === 'locked' ? 1 : 0.7}
                >
                  <Text style={[styles.lessonTitle, { color: style.textColor }]}>
                    {lesson.title}
                  </Text>
                  {lesson.status === 'available' && <ChevronIcon color={palette.orange} />}
                </TouchableOpacity>
              </View>
            )
          }}
          showsVerticalScrollIndicator={false}
        />
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    textAlign: 'center',
    marginBottom: 16,
  },
  emptyText: {
    textAlign: 'center',
  },
  retryButton: {
    minWidth: 160,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  sectionHeader: {
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 14,
    marginTop: 14,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '900',
  },
  lessonItem: {
    flexDirection: 'row',
    minHeight: 56,
    paddingRight: 16,
    borderLeftWidth: borderWidth.card,
    borderRightWidth: borderWidth.card,
  },
  lessonItemFirst: {
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    borderTopWidth: borderWidth.card,
    paddingTop: 16,
  },
  lessonItemLast: {
    borderBottomLeftRadius: radius.card,
    borderBottomRightRadius: radius.card,
    borderBottomWidth: borderWidth.card,
    paddingBottom: 16,
  },
  timeline: {
    width: 56,
    alignItems: 'center',
  },
  lineTop: {
    width: 3,
    height: 12,
  },
  lineBottom: {
    width: 3,
    flex: 1,
    minHeight: 12,
  },
  node: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  nodeNumber: {
    fontSize: 13,
    fontWeight: '700',
  },
  lessonContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: radius.small,
    marginVertical: 4,
  },
  lessonContentActive: {
    borderWidth: 2,
  },
  lessonTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    marginRight: 8,
  },
})
