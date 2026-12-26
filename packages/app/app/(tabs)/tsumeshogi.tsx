import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, StyleSheet, TouchableOpacity, View } from 'react-native'

import { ChevronIcon } from '@/components/icons/AppIcons'
import {
  Card,
  Chip,
  PrimaryButton,
  ScreenHeader,
  Segment,
  StatusBadge,
  Text,
} from '@/components/ui'
import { useTheme } from '@/components/useTheme'
import { radius, spacing } from '@/constants/Theme'
import {
  type StatusFilter,
  type TsumeshogiProblem,
  type TsumeshogiStatus,
  getTsumeshogiList,
} from '@/lib/api/tsumeshogi'
import { useWeeklyStreak } from '@/lib/streak/useWeeklyStreak'
import { applyStatusUpdatesToCache } from '@/lib/tsumeshogi/cacheUpdater'
import { setProblemsListCache } from '@/lib/tsumeshogi/problemsCache'
import { consumeStatusUpdates } from '@/lib/tsumeshogi/statusCache'

/** 手数のオプション */
const MOVES_OPTIONS = [3, 5, 7] as const
type MovesOption = (typeof MOVES_OPTIONS)[number]

/** 手数の表示名 */
const MOVES_LABELS: Record<MovesOption, string> = {
  3: '3手詰め',
  5: '5手詰め',
  7: '7手詰め',
}

/** ステータスの表示名 */
const STATUS_LABELS: Record<TsumeshogiStatus, string> = {
  unsolved: '未解答',
  in_progress: '挑戦中',
  solved: '解答済み',
}

const STATUS_FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'unsolved', label: STATUS_LABELS.unsolved },
  { value: 'in_progress', label: STATUS_LABELS.in_progress },
  { value: 'solved', label: STATUS_LABELS.solved },
]

const MOVES_SEGMENT_OPTIONS = MOVES_OPTIONS.map((moves) => ({
  value: moves,
  label: MOVES_LABELS[moves],
}))

/** ステータスのラベルの色（解いた=緑、挑戦中=オレンジ、未解答=茶） */
function getStatusBadgeStyle(
  status: TsumeshogiStatus,
  palette: ReturnType<typeof useTheme>['palette'],
) {
  switch (status) {
    case 'solved':
      return { backgroundColor: palette.greenTint, color: palette.greenInk }
    case 'in_progress':
      return { backgroundColor: palette.orangeTint, color: palette.orangeText }
    default:
      return { backgroundColor: palette.track, color: palette.inkSub }
  }
}

/** キャッシュ構造（カーソルベースページネーション対応） */
interface ProblemsCache {
  problems: TsumeshogiProblem[]
  hasMore: boolean // まだ読み込めるデータがあるか
  /** 読み込んだ最後の問題番号。次回読み込み時のカーソル */
  lastProblemNumber: number
}

/** キャッシュキー: {moveCount}-{statusFilter} */
type CacheKey = `${MovesOption}-${StatusFilter}`
const getCacheKey = (moves: MovesOption, status: StatusFilter): CacheKey => `${moves}-${status}`

/** 無限スクロールの追加読み込みのデバウンス間隔（ミリ秒） */
const LOAD_MORE_DEBOUNCE_MS = 500

export default function TsumeshogiScreen() {
  const { colors, palette } = useTheme()
  const streakInfo = useWeeklyStreak()
  const router = useRouter()
  const [selectedMoves, setSelectedMoves] = useState<MovesOption>(3)
  const [selectedStatus, setSelectedStatus] = useState<StatusFilter>('all')

  // {moveCount}-{status}ごとのキャッシュ
  const [cache, setCache] = useState<Partial<Record<CacheKey, ProblemsCache>>>({})
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [loadMoreError, setLoadMoreError] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lastLoadMoreTimeRef = useRef<number>(0)

  // 選択中のキャッシュキー
  const cacheKey = getCacheKey(selectedMoves, selectedStatus)
  const currentCache = cache[cacheKey]
  const problems = currentCache?.problems ?? []

  useEffect(() => {
    // キャッシュがあれば再取得しない
    if (currentCache) return

    let cancelled = false
    setIsLoading(true)
    setError(null)

    getTsumeshogiList({ moveCount: selectedMoves, statusFilter: selectedStatus })
      .then((response) => {
        if (cancelled) return
        const lastNum =
          response.problems.length > 0
            ? response.problems[response.problems.length - 1].problemNumber
            : 0
        setCache((prev) => ({
          ...prev,
          [cacheKey]: {
            problems: response.problems,
            hasMore: response.pagination.hasMore,
            lastProblemNumber: lastNum,
          },
        }))
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'データの取得に失敗しました')
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [cacheKey, currentCache, selectedMoves, selectedStatus])

  // 画面フォーカス時にステータス更新をキャッシュに反映
  useFocusEffect(
    useCallback(() => {
      const applyStatusUpdates = async () => {
        const updates = await consumeStatusUpdates()
        if (updates.length === 0) return

        // ステータス更新をキャッシュに反映（スクロール位置を維持）
        setCache((prev) => applyStatusUpdatesToCache(prev, updates))
      }
      applyStatusUpdates()
    }, []),
  )

  // 追加読み込み（無限スクロール）
  const loadMore = useCallback(() => {
    // 読み込み中、データなし、追加データなしの場合はスキップ
    if (!currentCache?.hasMore || isLoading || isLoadingMore) return

    // デバウンス: 連続呼び出しを防ぐ
    const now = Date.now()
    if (now - lastLoadMoreTimeRef.current < LOAD_MORE_DEBOUNCE_MS) return
    lastLoadMoreTimeRef.current = now

    // 開始時のキャッシュキーを保持（クロージャ問題対策）
    const targetCacheKey = cacheKey
    const targetMoves = selectedMoves
    const targetStatus = selectedStatus
    const targetAfterNumber = currentCache.lastProblemNumber

    setIsLoadingMore(true)
    setLoadMoreError(false)

    getTsumeshogiList({
      moveCount: targetMoves,
      statusFilter: targetStatus,
      afterNumber: targetAfterNumber,
    })
      .then((response) => {
        setCache((prev) => {
          const existing = prev[targetCacheKey]
          if (!existing) return prev
          const newLastNum =
            response.problems.length > 0
              ? response.problems[response.problems.length - 1].problemNumber
              : existing.lastProblemNumber
          return {
            ...prev,
            [targetCacheKey]: {
              problems: [...existing.problems, ...response.problems],
              hasMore: response.pagination.hasMore,
              lastProblemNumber: newLastNum,
            },
          }
        })
      })
      .catch((err) => {
        console.error('[loadMore] Failed:', err.message)
        setLoadMoreError(true)
      })
      .finally(() => {
        setIsLoadingMore(false)
      })
  }, [cacheKey, currentCache, isLoading, isLoadingMore, selectedMoves, selectedStatus])

  // エラー時のリトライ
  const handleRetry = useCallback(() => {
    setError(null)
    // キャッシュをクリアして再取得
    setCache((prev) => {
      const newCache = { ...prev }
      delete newCache[cacheKey]
      return newCache
    })
  }, [cacheKey])

  const handleProblemPress = (problem: TsumeshogiProblem) => {
    // 問題リストをグローバルキャッシュに保存（URLパラメータ経由のJSON受け渡しを回避）
    const problemsData = currentCache?.problems ?? []
    if (problemsData.length > 0) {
      setProblemsListCache(problem.moveCount, problemsData)
    }

    // IDのみをパラメータとして渡す
    router.push({
      pathname: '/tsumeshogi/[id]',
      params: { id: problem.id },
    })
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background.primary }]}>
      <ScreenHeader
        title="詰将棋"
        right={<StatusBadge kind="streak" value={streakInfo.currentStreak} />}
      />

      {/* 手数 */}
      <Segment
        options={MOVES_SEGMENT_OPTIONS}
        value={selectedMoves}
        onChange={setSelectedMoves}
        style={styles.segment}
      />

      {/* ステータスフィルタ */}
      <View style={styles.statusFilterContainer}>
        {STATUS_FILTER_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            selected={selectedStatus === option.value}
            onPress={() => setSelectedStatus(option.value)}
          />
        ))}
      </View>

      {/* 問題リスト */}
      {isLoading && !currentCache ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.button.primary} />
        </View>
      ) : error && !currentCache ? (
        <View style={styles.centerContainer}>
          <Text style={[styles.errorText, { color: colors.text.secondary }]}>{error}</Text>
          <PrimaryButton
            label="再試行"
            size="small"
            onPress={handleRetry}
            style={styles.retryButton}
          />
        </View>
      ) : (
        <FlatList
          key={cacheKey}
          data={problems}
          keyExtractor={(item) => item.id}
          renderItem={({ item: problem }) => {
            const badge = getStatusBadgeStyle(problem.status, palette)
            return (
              <Card
                onPress={() => handleProblemPress(problem)}
                contentStyle={styles.card}
                accessibilityLabel={`問題 ${problem.problemNumber} ${STATUS_LABELS[problem.status]}`}
              >
                <Text style={[styles.cardTitle, { color: colors.text.primary }]}>
                  問題 {problem.problemNumber}
                </Text>
                <View style={[styles.statusBadge, { backgroundColor: badge.backgroundColor }]}>
                  <Text style={[styles.statusBadgeText, { color: badge.color }]}>
                    {STATUS_LABELS[problem.status]}
                  </Text>
                </View>
                <ChevronIcon size={18} />
              </Card>
            )
          }}
          contentContainerStyle={styles.listContent}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: colors.text.secondary }]}>
              該当する問題がありません
            </Text>
          }
          ListFooterComponent={
            isLoadingMore ? (
              <ActivityIndicator
                style={styles.loadingMore}
                size="small"
                color={colors.button.primary}
              />
            ) : loadMoreError ? (
              <TouchableOpacity style={styles.loadMoreRetry} onPress={loadMore}>
                <Text style={[styles.loadMoreRetryText, { color: colors.text.secondary }]}>
                  読み込みに失敗しました。タップして再試行
                </Text>
              </TouchableOpacity>
            ) : undefined
          }
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  segment: {
    marginHorizontal: spacing.screen,
    marginTop: 4,
  },
  statusFilterContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.screen,
    paddingTop: 18,
    paddingBottom: 14,
    gap: 8,
  },
  listContent: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.lg,
    gap: 10,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingMore: {
    paddingVertical: 16,
  },
  loadMoreRetry: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  loadMoreRetryText: {
    fontSize: 14,
    textAlign: 'center',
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  cardTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '900',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
})
