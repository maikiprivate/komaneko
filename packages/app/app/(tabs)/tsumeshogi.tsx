import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native'

import { ProblemTile, tileStateOf } from '@/components/tsumeshogi/ProblemTile'
import {
  Card,
  Chip,
  PrimaryButton,
  ProgressBar,
  ScreenHeader,
  Segment,
  StatusBadge,
  Text,
} from '@/components/ui'
import { useTheme } from '@/components/useTheme'
import { spacing } from '@/constants/Theme'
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
import { type TsumeshogiSummary, useTsumeshogiSummary } from '@/lib/tsumeshogi/useTsumeshogiSummary'

const characterImage = require('@/assets/images/character/sitting.png')

/** タイルの列の数と間隔 */
const TILE_COLUMNS = 4
const TILE_GAP = 10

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
  const { width } = useWindowDimensions()
  const tileWidth = (width - spacing.screen * 2 - TILE_GAP * (TILE_COLUMNS - 1)) / TILE_COLUMNS
  const streakInfo = useWeeklyStreak()
  const router = useRouter()
  const [selectedMoves, setSelectedMoves] = useState<MovesOption>(3)
  const [selectedStatus, setSelectedStatus] = useState<StatusFilter>('all')
  const summary = useTsumeshogiSummary(selectedMoves)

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

  const header = (
    <>
      <ProgressCard
        moveLabel={MOVES_LABELS[selectedMoves]}
        summary={summary}
        onStart={(problem) => handleProblemPress(problem)}
      />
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
    </>
  )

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

      {/* 進み具合のカード・状態のチップ・問題のタイル */}
      <FlatList
        key={cacheKey}
        data={currentCache ? problems : []}
        keyExtractor={(item) => item.id}
        numColumns={TILE_COLUMNS}
        columnWrapperStyle={styles.tileRow}
        ListHeaderComponent={header}
        renderItem={({ item: problem }) => (
          <ProblemTile
            number={problem.problemNumber}
            state={tileStateOf(problem.status, problem.id === summary?.next?.id)}
            width={tileWidth}
            onPress={() => handleProblemPress(problem)}
          />
        )}
        contentContainerStyle={styles.listContent}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          isLoading && !currentCache ? (
            <ActivityIndicator
              style={styles.listMessage}
              size="large"
              color={colors.button.primary}
            />
          ) : error && !currentCache ? (
            <View style={[styles.listMessage, styles.errorContainer]}>
              <Text style={[styles.messageText, { color: colors.text.secondary }]}>{error}</Text>
              <PrimaryButton
                label="再試行"
                size="small"
                onPress={handleRetry}
                style={styles.retryButton}
              />
            </View>
          ) : (
            <Text
              style={[styles.listMessage, styles.messageText, { color: colors.text.secondary }]}
            >
              該当する問題がありません
            </Text>
          )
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
    </View>
  )
}

/** 進み具合のカード: 駒猫 ＋「3手詰め」「11 / 30 解いた」＋ 進捗バー ＋「問題13 にちょうせん」 */
function ProgressCard({
  moveLabel,
  summary,
  onStart,
}: {
  moveLabel: string
  summary: TsumeshogiSummary | null
  onStart: (problem: TsumeshogiProblem) => void
}) {
  const { colors } = useTheme()
  const next = summary?.next ?? null
  const allSolved = summary !== null && summary.total > 0 && summary.solved >= summary.total
  return (
    <Card raised style={styles.progressCard} contentStyle={styles.progressCardContent}>
      <Image source={characterImage} style={styles.progressCharacter} resizeMode="contain" />
      <View style={styles.progressBody}>
        <View style={styles.progressTitleRow}>
          <Text style={styles.progressTitle}>{moveLabel}</Text>
          <Text style={[styles.progressCount, { color: colors.text.secondary }]}>
            {summary ? `${summary.solved} / ${summary.total} 解いた` : ' '}
          </Text>
        </View>
        <ProgressBar
          progress={summary && summary.total > 0 ? summary.solved / summary.total : 0}
          height={10}
          style={styles.progressBar}
        />
        {next ? (
          <PrimaryButton
            label={`問題${next.problemNumber} にちょうせん`}
            size="small"
            onPress={() => onStart(next)}
            style={styles.progressButton}
          />
        ) : allSolved ? (
          <Text style={[styles.progressDone, { color: colors.text.secondary }]}>
            ぜんぶ解いたにゃ！
          </Text>
        ) : (
          <View style={styles.progressButtonPlaceholder} />
        )}
      </View>
    </Card>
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
  progressCard: {
    marginTop: 14,
  },
  progressCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  progressCharacter: {
    width: 72,
    height: 84,
  },
  progressBody: {
    flex: 1,
  },
  progressTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressTitle: {
    fontSize: 16,
    fontWeight: '900',
  },
  progressCount: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressBar: {
    marginTop: 10,
  },
  progressButton: {
    marginTop: 12,
  },
  progressButtonPlaceholder: {
    height: 46 + 12,
  },
  progressDone: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: '700',
  },
  statusFilterContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingTop: 18,
    // 下はリストの gap（10）と合わせて 14
    paddingBottom: 4,
    gap: 8,
  },
  listContent: {
    paddingHorizontal: spacing.screen,
    paddingBottom: spacing.lg,
    gap: TILE_GAP,
  },
  tileRow: {
    gap: TILE_GAP,
  },
  listMessage: {
    marginTop: 24,
  },
  errorContainer: {
    alignItems: 'center',
    gap: 16,
  },
  messageText: {
    textAlign: 'center',
  },
  retryButton: {
    minWidth: 160,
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
})
