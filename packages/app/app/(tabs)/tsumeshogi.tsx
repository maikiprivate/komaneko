import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, StyleSheet, TouchableOpacity, View } from 'react-native'
import { Text } from '@/components/ui/Text'
import { SafeAreaView } from 'react-native-safe-area-context'

import { useTheme } from '@/components/useTheme'
import {
  type StatusFilter,
  type TsumeshogiProblem,
  type TsumeshogiStatus,
  getTsumeshogiList,
} from '@/lib/api/tsumeshogi'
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
  { value: 'unsolved', label: STATUS_LABELS.unsolved },
  { value: 'in_progress', label: STATUS_LABELS.in_progress },
  { value: 'solved', label: STATUS_LABELS.solved },
  { value: 'all', label: 'すべて' },
]

/** ステータスに応じた背景色を取得 */
function getStatusBackgroundColor(
  status: TsumeshogiStatus,
  colors: ReturnType<typeof useTheme>['colors'],
) {
  switch (status) {
    case 'solved':
      return colors.gamification.success
    case 'in_progress':
      return colors.gamification.streak
    default:
      return colors.border // グレー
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
  const { colors } = useTheme()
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
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background.secondary }]}
      edges={[]}
    >
      {/* 手数タブ */}
      <View style={[styles.tabContainer, { borderBottomColor: colors.border }]}>
        {MOVES_OPTIONS.map((moves) => (
          <TouchableOpacity
            key={moves}
            style={[
              styles.tab,
              selectedMoves === moves && [
                styles.tabSelected,
                { borderBottomColor: colors.button.primary },
              ],
            ]}
            onPress={() => setSelectedMoves(moves)}
          >
            <Text
              style={[
                styles.tabText,
                { color: selectedMoves === moves ? colors.button.primary : colors.text.secondary },
              ]}
            >
              {MOVES_LABELS[moves]}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* ステータスフィルタボタン */}
      <View style={styles.statusFilterContainer}>
        {STATUS_FILTER_OPTIONS.map((option) => (
          <TouchableOpacity
            key={option.value}
            style={[
              styles.statusButton,
              selectedStatus === option.value
                ? { backgroundColor: colors.button.primary, borderColor: colors.button.primary }
                : { backgroundColor: colors.card.background, borderColor: colors.border },
            ]}
            onPress={() => setSelectedStatus(option.value)}
          >
            <Text
              style={[
                styles.statusButtonText,
                { color: selectedStatus === option.value ? '#FFFFFF' : colors.text.secondary },
              ]}
            >
              {option.label}
            </Text>
          </TouchableOpacity>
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
          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: colors.button.primary }]}
            onPress={handleRetry}
          >
            <Text style={[styles.retryButtonText, { color: '#FFFFFF' }]}>再試行</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          key={cacheKey}
          data={problems}
          keyExtractor={(item) => item.id}
          renderItem={({ item: problem }) => (
            <TouchableOpacity
              style={[styles.card, { backgroundColor: colors.card.background }]}
              onPress={() => handleProblemPress(problem)}
              activeOpacity={0.7}
            >
              <Text style={[styles.cardTitle, { color: colors.text.primary }]}>
                問題 {problem.problemNumber}
              </Text>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: getStatusBackgroundColor(problem.status, colors) },
                ]}
              >
                <Text style={[styles.statusBadgeText, { color: colors.text.inverse }]}>
                  {STATUS_LABELS[problem.status]}
                </Text>
              </View>
            </TouchableOpacity>
          )}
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
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  tabContainer: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  tabSelected: {
    borderBottomWidth: 2,
  },
  tabText: {
    fontSize: 16,
    fontWeight: '600',
  },
  statusFilterContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 8,
  },
  statusButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
  },
  statusButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 12,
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
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  retryButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  emptyText: {
    textAlign: 'center',
    marginTop: 24,
  },
  card: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: {
    fontSize: 13,
    fontWeight: '600',
  },
})
