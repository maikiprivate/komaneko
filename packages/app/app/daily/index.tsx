/**
 * 今日の1問の画面
 *
 * - 詰将棋の画面と同じ部品（盤・駒台・成り選択・○×）で解く
 * - ハートは使わない。1日1回だけ。間違えたら正しい手順を見せて終わる
 * - 解き終わったら結果を記録し、ホームのカードを「今日は解いた」にする
 */

import { Stack, router } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { KomanekoComment } from '@/components/KomanekoComment'
import { FeedbackOverlay } from '@/components/shogi/FeedbackOverlay'
import { PieceStand } from '@/components/shogi/PieceStand'
import { PromotionDialog } from '@/components/shogi/PromotionDialog'
import { ShogiBoard } from '@/components/shogi/ShogiBoard'
import { PrimaryButton, SecondaryButton, Text } from '@/components/ui'
import { useTheme } from '@/components/useTheme'
import { useBoardLayout } from '@/hooks/useBoardLayout'
import { type TsumeshogiProblemForGame, useTsumeshogiGame } from '@/hooks/useTsumeshogiGame'
import { ApiError } from '@/lib/api/client'
import { type DailyProblem, getDailyProblem, recordDailyProblem } from '@/lib/api/daily'
import {
  getCachedDailyProblem,
  setCachedDailyProblem,
  setCachedDailyResult,
} from '@/lib/daily/dailyCache'
import { getPieceStandOrder } from '@/lib/shogi/perspective'
import { getTodayDateString, saveStreakFromApi } from '@/lib/streak/streakStorage'
import { findSolutionMoves, toSolutionStep } from '@/lib/tsumeshogi/solution'

/** 駒猫のセリフ（吹き出しは2行・約25文字まで） */
const MESSAGES = {
  start: (moveCount: number) => `今日の1問にゃ！\n${moveCount}手で詰ませてみるにゃ`,
  correct: 'お見事にゃ！\nまた明日もあそぼうにゃ',
  wrong: 'おしいにゃ…\n正しい手順を見せるにゃ',
  solutionDone: 'こう指すと詰むにゃ\n明日もちょうせんしてにゃ',
  noSolution: '今日の1問はおしまいにゃ\n明日もちょうせんしてにゃ',
  alreadyCorrect: '今日の1問はもう解いたにゃ！\nまた明日にゃ',
  alreadyWrong: '今日の1問はおしまいにゃ\n手順をおさらいするにゃ？',
}

/** 画面の段階: 解いている / 正しい手順を見せている / おしまい */
type Phase = 'playing' | 'solution' | 'finished'

export default function DailyProblemScreen() {
  const { colors, palette } = useTheme()
  const boardLayout = useBoardLayout({ reservedHeight: PROGRESS_AREA_HEIGHT })
  const insets = useSafeAreaInsets()

  const [daily, setDaily] = useState<DailyProblem | null>(() => getCachedDailyProblem())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)

  // ホームから来たときはキャッシュがある。なければ（日付が変わった等）取り直す
  // biome-ignore lint/correctness/useExhaustiveDependencies: retryCount は再試行のきっかけ
  useEffect(() => {
    if (daily) return
    let cancelled = false
    setLoadError(null)
    getDailyProblem()
      .then((data) => {
        setCachedDailyProblem(data)
        if (!cancelled) setDaily(data)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err?.message || 'データの取得に失敗しました')
      })
    return () => {
      cancelled = true
    }
  }, [retryCount])

  const tsumeshogi = daily?.tsumeshogi ?? null
  const moveCount = tsumeshogi?.moveCount ?? 0

  // 正しい手順（間違えたとき・おさらいで見せる）。1手・3手詰めなら一瞬で読める
  const solutionMoves = useMemo(() => {
    if (!tsumeshogi) return undefined
    const moves = findSolutionMoves(tsumeshogi.sfen, tsumeshogi.moveCount)
    return moves ? moves.map(toSolutionStep) : undefined
  }, [tsumeshogi])

  const problemForGame: TsumeshogiProblemForGame | undefined = useMemo(
    () =>
      tsumeshogi
        ? { sfen: tsumeshogi.sfen, moves: tsumeshogi.moveCount, solutionMoves }
        : undefined,
    [tsumeshogi, solutionMoves],
  )

  // 解答済みで開いたときは、はじめから「おしまい」
  const [phase, setPhase] = useState<Phase>(() => (daily?.result ? 'finished' : 'playing'))
  const [outcome, setOutcome] = useState<boolean | null>(() => daily?.result?.isCorrect ?? null)
  const [feedback, setFeedback] = useState<'none' | 'correct' | 'incorrect'>('none')
  const [message, setMessage] = useState('')
  const initializedFor = useRef<string | null>(null)

  // 問題が届いたら段階とセリフを決める（あとから取得した場合も）
  useEffect(() => {
    if (!daily || initializedFor.current === daily.id) return
    initializedFor.current = daily.id
    if (daily.result) {
      setPhase('finished')
      setOutcome(daily.result.isCorrect)
      setMessage(daily.result.isCorrect ? MESSAGES.alreadyCorrect : MESSAGES.alreadyWrong)
    } else {
      setPhase('playing')
      setMessage(MESSAGES.start(daily.tsumeshogi?.moveCount ?? 3))
    }
  }, [daily])

  /** 結果を記録する（ハートは使わない）。記録できたら true */
  const record = useCallback(
    async (isCorrect: boolean): Promise<boolean> => {
      if (!daily) return false
      try {
        const result = await recordDailyProblem({ dailyProblemId: daily.id, isCorrect })
        // 2回目以降の送信（ほかの端末で解いた等）は、最初の結果に合わせる
        setCachedDailyResult(daily.id, result.result)
        await saveStreakFromApi(result.streak, result.completedDates, getTodayDateString())
        if (result.streak.updated) {
          router.push(`/streak-update?count=${result.streak.currentCount}`)
        }
        return true
      } catch (error) {
        console.error('[Daily] recordDailyProblem failed:', error)
        if (error instanceof ApiError && error.code !== 'NETWORK_ERROR') {
          Alert.alert('エラー', error.message)
        } else {
          Alert.alert('通信エラー', '通信に失敗しました。もう一度お試しください。')
        }
        return false
      }
    },
    [daily],
  )

  const handleCorrect = useCallback(async (): Promise<boolean> => {
    setFeedback('correct')
    setMessage(MESSAGES.correct)
    const ok = await record(true)
    if (!ok) {
      // 記録できなければ、もう一度指せるように戻す
      setFeedback('none')
      setMessage(MESSAGES.start(moveCount))
      return false
    }
    setOutcome(true)
    setPhase('finished')
    return true
  }, [record, moveCount])

  const handleIncorrect = useCallback(() => {
    setFeedback('incorrect')
    setMessage(MESSAGES.wrong)
    setOutcome(false)
    // 結果は待たない（手順を見せるのを先にする）。失敗したらアラートが出る
    record(false)
  }, [record])

  const game = useTsumeshogiGame(problemForGame, {
    onCorrect: handleCorrect,
    onIncorrect: handleIncorrect,
    onNotCheck: () =>
      Alert.alert('王手ではありません', '詰将棋では王手の連続で詰ませる必要があります'),
    onDropPawnMate: () => Alert.alert('打ち歩詰めです', '歩を打って詰ませるのは反則です'),
  })

  /** 正しい手順を再生する（なければおしまいにする） */
  const playSolution = useCallback(() => {
    if (!solutionMoves || solutionMoves.length === 0) {
      setPhase('finished')
      setMessage(MESSAGES.noSolution)
      return
    }
    setPhase('solution')
    game.playSolution()
  }, [solutionMoves, game])

  // ×の表示が終わったら、正しい手順を見せる
  const handleFeedbackComplete = useCallback(() => {
    const wasIncorrect = feedback === 'incorrect'
    setFeedback('none')
    if (wasIncorrect) playSolution()
  }, [feedback, playSolution])

  // 手順を見せ終わったら、おしまい
  const sawSolutionMode = useRef(false)
  useEffect(() => {
    if (phase !== 'solution') {
      sawSolutionMode.current = false
      return
    }
    if (game.isSolutionMode) {
      sawSolutionMode.current = true
    } else if (sawSolutionMode.current && game.isFinished) {
      setPhase('finished')
      setMessage(MESSAGES.solutionDone)
    }
  }, [phase, game.isSolutionMode, game.isFinished])

  if (loadError) {
    return (
      <View style={[styles.container, styles.centerContent, { backgroundColor: palette.cream }]}>
        <Text style={[styles.errorText, { color: colors.text.primary }]}>{loadError}</Text>
        <View style={styles.errorButtons}>
          <PrimaryButton
            label="再試行"
            size="small"
            onPress={() => setRetryCount((c) => c + 1)}
            style={styles.errorButton}
          />
          <SecondaryButton label="戻る" onPress={() => router.back()} style={styles.errorButton} />
        </View>
      </View>
    )
  }

  if (!daily || !tsumeshogi || !game.isReady) {
    return (
      <View style={[styles.container, styles.centerContent, { backgroundColor: palette.cream }]}>
        <Text style={[styles.loadingText, { color: colors.text.secondary }]}>読み込み中...</Text>
      </View>
    )
  }

  const perspective = game.playerSide
  const { cellSize, boardWidth } = boardLayout
  const { top: topStand, bottom: bottomStand } = getPieceStandOrder(
    game.boardState.capturedPieces.sente,
    game.boardState.capturedPieces.gote,
    perspective,
  )
  const isPlaying = phase === 'playing'
  const noop = () => {}

  const progressText =
    phase === 'finished' && outcome !== null
      ? outcome
        ? `正解 ・ ${moveCount}手詰め`
        : `正しい手順 ・ ${moveCount}手詰め`
      : phase === 'solution'
        ? `正しい手順 ${game.currentMoveCount}手目 / ${moveCount}手詰め`
        : `${game.currentMoveCount}手目 / ${moveCount}手詰め`

  return (
    <>
      <Stack.Screen options={{ title: '今日の1問' }} />
      <View style={[styles.container, { backgroundColor: palette.cream }]}>
        <View style={styles.commentArea}>
          <KomanekoComment message={message} />
        </View>
        <View style={styles.boardArea} onLayout={boardLayout.onAreaLayout}>
          <View style={[styles.boardSection, !boardLayout.isReady && styles.hidden]}>
            <View style={styles.content}>
              <PieceStand
                pieces={topStand.pieces}
                isOpponent={topStand.isOpponent}
                label={topStand.label}
                width={boardWidth}
              />
              <ShogiBoard
                board={game.boardState.board}
                perspective={perspective}
                cellSize={cellSize}
                onCellPress={isPlaying ? game.handleCellPress : noop}
                selectedPosition={game.selectedPosition}
                possibleMoves={game.possibleMoves}
                lastMove={game.lastMove}
                hintHighlight={game.hintHighlight}
              />
              <PieceStand
                pieces={bottomStand.pieces}
                isOpponent={bottomStand.isOpponent}
                label="あなた"
                width={boardWidth}
                onPiecePress={isPlaying ? game.handleCapturedPress : undefined}
                selectedPiece={game.selectedCaptured}
              />
            </View>
            <FeedbackOverlay type={feedback} onComplete={handleFeedbackComplete} />
            <PromotionDialog
              visible={!!game.pendingPromotion}
              onSelect={game.handlePromotionSelect}
            />
          </View>
          <View style={styles.progressArea}>
            <Text style={[styles.progressText, { color: colors.text.secondary }]}>
              {progressText}
            </Text>
          </View>
        </View>
        <View style={styles.footerArea}>
          {phase === 'finished' ? (
            <View style={styles.footerButtons}>
              {solutionMoves && solutionMoves.length > 0 && (
                <SecondaryButton label="正しい手順を見る" onPress={playSolution} />
              )}
              <PrimaryButton label="ホームへもどる" onPress={() => router.back()} />
            </View>
          ) : (
            <Text style={[styles.footerNote, { color: colors.text.secondary }]}>
              {phase === 'solution'
                ? '正しい手順を再生しています'
                : 'ハートは使わないにゃ ・ 1日1回のちょうせん'}
            </Text>
          )}
        </View>
        <View style={{ height: insets.bottom }} />
      </View>
    </>
  )
}

/** 盤の下の「1手目 / 3手詰め」の行の高さ */
const PROGRESS_AREA_HEIGHT = 48

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  commentArea: {
    paddingVertical: 12,
  },
  boardSection: {
    position: 'relative',
  },
  content: {
    alignItems: 'center',
    gap: 4,
  },
  progressArea: {
    height: PROGRESS_AREA_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressText: {
    fontSize: 14,
    fontWeight: '700',
  },
  boardArea: {
    flex: 1,
  },
  hidden: {
    opacity: 0,
  },
  footerArea: {
    paddingHorizontal: 16,
    paddingBottom: 26,
  },
  footerButtons: {
    gap: 10,
  },
  footerNote: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    paddingVertical: 16,
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 16,
  },
  errorText: {
    fontSize: 16,
    marginBottom: 16,
  },
  errorButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  errorButton: {
    minWidth: 140,
  },
})
