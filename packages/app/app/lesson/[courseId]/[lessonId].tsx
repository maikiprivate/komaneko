/**
 * レッスン画面
 *
 * ステップを順番に進めるレッスン形式の学習画面。ステップは3種類:
 * - 指す問題（盤で正しい手を指す）
 * - 説明（駒猫のせりふと盤の図。「次へ」で進む）
 * - 選択クイズ（選ぶと正誤と解説）
 * 指す問題を含まないレッスン（座学）はハートを使わない。詳細: docs/designs/lesson-lecture-steps.md
 */

import { normalizeLessonKind, normalizeLessonStepType } from '@komaneko/shared'

import { BookIcon, CloseIcon, HeartIcon, ReviewIcon } from '@/components/icons/AppIcons'
import { SegmentedProgress, Text } from '@/components/ui'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, StyleSheet, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ExplanationOverlay } from '@/components/ExplanationOverlay'
import { KomanekoComment } from '@/components/KomanekoComment'
import { KomanekoCutIn } from '@/components/KomanekoCutIn'
import { HeartsInfoSheet } from '@/components/hearts/HeartsInfoSheet'
import { HeartsShortage } from '@/components/hearts/HeartsShortage'
import { LectureQuizStep } from '@/components/lesson/LectureQuizStep'
import { LectureSlideStep } from '@/components/lesson/LectureSlideStep'
import { MatchStep } from '@/components/lesson/MatchStep'
import { FeedbackOverlay } from '@/components/shogi/FeedbackOverlay'
import { GameFooter } from '@/components/shogi/GameFooter'
import { PieceStand } from '@/components/shogi/PieceStand'
import { PromotionDialog } from '@/components/shogi/PromotionDialog'
import { ShogiBoard } from '@/components/shogi/ShogiBoard'
import { useTheme } from '@/components/useTheme'
import Colors from '@/constants/Colors'
import { useBoardLayout } from '@/hooks/useBoardLayout'
import {
  type LessonCompletionData,
  type LessonResultParams,
  useLessonGame,
} from '@/hooks/useLessonGame'
import { type LessonData, getLesson, recordLesson } from '@/lib/api/lesson'
import { getDialogueMessage } from '@/lib/dialogue'
import { hasEnoughHearts } from '@/lib/hearts/checkHeartsAvailable'
import { useHearts } from '@/lib/hearts/useHearts'
import { convertApiProblemToSequenceProblem } from '@/lib/lesson/convertProblem'
import { lessonDataHeartCost } from '@/lib/lesson/heartCost'
import {
  LESSON_GONE_MESSAGE,
  LESSON_GONE_TITLE,
  isLessonGoneError,
  lessonListPath,
} from '@/lib/lesson/lessonGone'
import { getPieceStandOrder } from '@/lib/shogi/perspective'
import type { Perspective } from '@/lib/shogi/types'
import { recordLessonOutcome } from '@/lib/skipTest/suggest'
import { getTodayDateString, saveStreakFromApi } from '@/lib/streak/streakStorage'
import type { SequenceLesson, SequenceProblem } from '@/mocks/lessonData'

/**
 * API の LessonData を useLessonGame が期待する SequenceLesson 形式に変換
 */
function convertApiLessonToSequenceLesson(lessonData: LessonData): SequenceLesson | null {
  const problems = lessonData.problems
    .map(convertApiProblemToSequenceProblem)
    .filter((p): p is SequenceProblem => p !== null)

  if (problems.length === 0) return null

  return {
    id: lessonData.id,
    title: lessonData.title,
    status: 'available',
    problems,
  }
}

export default function LessonPlayScreen() {
  const { colors, palette } = useTheme()
  const router = useRouter()
  const boardLayout = useBoardLayout()
  const insets = useSafeAreaInsets()
  const { courseId, lessonId, isReview, incorrectIds } = useLocalSearchParams<{
    courseId: string
    lessonId: string
    isReview?: string
    incorrectIds?: string
  }>()

  // 復習モードかどうか
  const isReviewMode = isReview === 'true'

  // 復習対象の問題IDセット
  const reviewProblemIds = useMemo(() => {
    if (!incorrectIds) return null
    const ids = incorrectIds.split(',').filter((id) => id.length > 0)
    return ids.length > 0 ? new Set(ids) : null
  }, [incorrectIds])

  // ハート管理
  const {
    hearts,
    isLoading: heartsLoading,
    error: heartsError,
    updateFromConsumeResponse,
  } = useHearts()

  // レッスンデータの状態
  const [lessonData, setLessonData] = useState<LessonData | null>(null)
  const [isLoadingLesson, setIsLoadingLesson] = useState(true)
  const [lessonError, setLessonError] = useState<string | null>(null)
  // レッスンがなくなった（開くとき・記録のときに 404）。止まって見せずに案内して一覧に戻す
  const [lessonGone, setLessonGone] = useState(false)
  const cancelledRef = useRef(false)

  /** 駒塾の一覧に戻る */
  const goToLessonList = useCallback(() => {
    router.replace(lessonListPath(courseId) as never)
  }, [router, courseId])

  /** 「このレッスンはなくなりました」を出す（OK で一覧へ） */
  const showLessonGone = useCallback(() => {
    setLessonGone(true)
    Alert.alert(LESSON_GONE_TITLE, LESSON_GONE_MESSAGE, [
      { text: '一覧にもどる', onPress: goToLessonList },
    ])
  }, [goToLessonList])

  // 初回チェック済みフラグ
  const hasCheckedRef = useRef(false)
  // はじめるときにハートが足りなかった（回復までの時間を見せる）
  const [hasInsufficientHearts, setHasInsufficientHearts] = useState(false)
  // ハートのシート（上のハートを押したとき）
  const [isHeartsSheetVisible, setIsHeartsSheetVisible] = useState(false)

  // レッスンデータをAPIから取得
  useEffect(() => {
    if (!lessonId) {
      setLessonError('レッスンIDが指定されていません')
      setIsLoadingLesson(false)
      return
    }

    cancelledRef.current = false
    setIsLoadingLesson(true)
    setLessonError(null)

    getLesson(lessonId)
      .then((data) => {
        if (cancelledRef.current) return
        setLessonData(data)
      })
      .catch((err) => {
        if (cancelledRef.current) return
        if (isLessonGoneError(err)) {
          showLessonGone()
          return
        }
        setLessonError(err.message || 'データの取得に失敗しました')
      })
      .finally(() => {
        if (!cancelledRef.current) setIsLoadingLesson(false)
      })

    return () => {
      cancelledRef.current = true
    }
  }, [lessonId, showLessonGone])

  // APIデータをuseLessonGameが期待する形式に変換（メモ化）
  // 復習モードの場合は復習対象の問題のみにフィルタリング
  const { lesson, hasNoReviewProblems } = useMemo(() => {
    if (!lessonData) return { lesson: undefined, hasNoReviewProblems: false }
    const converted = convertApiLessonToSequenceLesson(lessonData)
    if (!converted) return { lesson: undefined, hasNoReviewProblems: false }

    // 復習モードで復習対象IDがある場合はフィルタリング
    if (isReviewMode && reviewProblemIds) {
      const filteredProblems = converted.problems.filter((p) => reviewProblemIds.has(p.id))
      if (filteredProblems.length === 0) {
        return { lesson: undefined, hasNoReviewProblems: true }
      }
      return { lesson: { ...converted, problems: filteredProblems }, hasNoReviewProblems: false }
    }

    return { lesson: converted, hasNoReviewProblems: false }
  }, [lessonData, isReviewMode, reviewProblemIds])

  // クイズの正誤（ステップの ID ごと。最初の答えだけ）。飛び級の勧めの「連続正解」に使う（サーバーには送らない）
  const quizResultsRef = useRef(new Map<string, boolean>())
  const handleQuizAnswer = useCallback((stepId: string | undefined, correct: boolean) => {
    if (!stepId || quizResultsRef.current.has(stepId)) return
    quizResultsRef.current.set(stepId, correct)
  }, [])

  // ローディング状態の統合
  const isLoading = heartsLoading || isLoadingLesson
  const error = heartsError || lessonError

  // おさらいのレッスン（前に習ったユニットの復習。ハートを使わない）
  const isReviewLesson = normalizeLessonKind(lessonData?.kind) === 'review'
  // 使うハートの数（レッスンごとに管理画面で決める。0 ならハートを見ない。完了時もサーバーが同じ数を使う）
  const heartCost = lessonData ? lessonDataHeartCost(lessonData) : 1
  const usesHearts = heartCost > 0
  // 指す問題があるか（ハートを使わないときの印を「座学」と「ハートなし」で分ける）
  const hasMoveSteps = lessonData
    ? lessonData.problems.some((p) => {
        const type = normalizeLessonStepType(p.type)
        return type === 'move' || type === 'match'
      })
    : false

  // 初回ロード完了時にハートチェック（復習モード・座学ではスキップ）
  useEffect(() => {
    if (isLoading || hasCheckedRef.current || isReviewMode) return
    hasCheckedRef.current = true

    // エラー時・座学はチェックしない
    if (error || !usesHearts) return

    // ハートが足りない場合は、回復までの時間を出す画面にする
    if (!hasEnoughHearts(hearts, heartCost)) {
      setHasInsufficientHearts(true)
    }
  }, [isLoading, error, hearts, isReviewMode, usesHearts, heartCost])

  /**
   * レッスン完了時のコールバック
   *
   * API: POST /api/lesson/record
   * - 学習記録作成（問題ごとの詳細含む）
   * - ハート消費
   * - ストリーク更新
   *
   * 復習モードではAPIを呼ばない（ハート消費なし、記録なし）
   *
   * 戻り値:
   * - true: 成功（結果画面へ遷移する）
   * - false: 失敗
   * - 'streak': ストリーク画面へ遷移済み（結果画面への遷移は不要）
   */
  const handleComplete = useCallback(
    async (data: LessonCompletionData): Promise<boolean | 'streak'> => {
      if (!lessonId || !courseId) return false

      // 復習モードではAPI呼び出しをスキップ
      if (isReviewMode) {
        return true
      }

      try {
        const result = await recordLesson({
          lessonId,
          problems: data.problems.map((p) => ({
            problemId: p.problemId,
            problemIndex: p.problemIndex,
            isCorrect: p.isCorrect,
            usedHint: p.usedHint,
            usedSolution: p.usedSolution,
          })),
          completionSeconds: data.completionSeconds,
        })

        // 続けて全問正解したかを端末に残す（結果画面で飛び級テストを勧めるか決める）
        const quizTotal =
          lessonData?.problems.filter((p) => normalizeLessonStepType(p.type) === 'quiz').length ?? 0
        const quizCorrect = [...quizResultsRef.current.values()].filter(Boolean).length
        await recordLessonOutcome({
          courseId,
          lessonId,
          correctCount: data.correctCount,
          totalCount: data.totalCount,
          quizCorrectCount: quizCorrect,
          quizTotalCount: quizTotal,
        })

        // ハート状態を更新
        if (result.hearts) {
          updateFromConsumeResponse(result.hearts)
        }

        // ストリークをAsyncStorageに保存
        const today = getTodayDateString()
        await saveStreakFromApi(result.streak, result.completedDates, today)

        // ストリーク更新画面への遷移（結果画面パラメータを含む）
        if (result.streak.updated) {
          // 完了時間を計算（data.completionSecondsから）
          const totalSeconds = data.completionSeconds
          const minutes = Math.floor(totalSeconds / 60)
          const seconds = totalSeconds % 60
          const timeString = `${minutes}:${seconds.toString().padStart(2, '0')}`

          // 間違えた問題IDを抽出
          const incorrectIds = data.problems
            .filter((p) => !p.isCorrect)
            .map((p) => p.problemId)
            .join(',')

          router.push({
            pathname: '/streak-update',
            params: {
              count: String(result.streak.currentCount),
              isNewRecord: String(result.streak.isNewRecord),
              // 結果画面パラメータ（ストリーク画面から遷移するため）
              lessonResult: 'true',
              correct: String(data.correctCount),
              total: String(data.totalCount),
              courseId,
              lessonId,
              time: timeString,
              incorrectIds,
              ...(data.matchWon > 0 && { matchWon: '1' }),
            },
          })
          return 'streak'
        }

        return true
      } catch (err) {
        // 遊んでいるあいだにレッスンが消された（管理画面・取り込み直し）。想定内なのでエラーにしない
        if (isLessonGoneError(err)) {
          showLessonGone()
          return false
        }
        console.error('Failed to record lesson completion:', err)
        return false
      }
    },
    [lessonId, courseId, isReviewMode, lessonData, updateFromConsumeResponse, showLessonGone],
  )

  /** 結果画面へ（ストリーク画面を経由しない場合） */
  const showResult = useCallback(
    (params: LessonResultParams) => {
      router.replace({ pathname: '/lesson/result', params: { ...params } })
    },
    [router],
  )

  /**
   * ゲームロジックフック（条件分岐の前に呼び出す - Rules of Hooks）
   */
  const game = useLessonGame({
    courseId: courseId ?? '',
    lessonId: lessonId ?? '',
    lesson,
    onComplete: handleComplete,
    onShowResult: showResult,
  })

  // ローディング中
  if (isLoading) {
    return (
      <View style={[styles.container, styles.centerContent, { backgroundColor: palette.cream }]}>
        <Text style={[styles.loadingText, { color: colors.text.secondary }]}>読み込み中...</Text>
      </View>
    )
  }

  // レッスンがなくなった（開くとき・遊んでいる最中に消された）
  if (lessonGone) {
    return (
      <View style={[styles.container, { backgroundColor: palette.cream }]}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity style={styles.closeButton} onPress={goToLessonList}>
            <CloseIcon />
          </TouchableOpacity>
        </View>
        <View style={styles.errorContainer} testID="lesson-gone">
          <Text style={[styles.goneTitle, { color: colors.text.primary }]}>
            {LESSON_GONE_TITLE}
          </Text>
          <Text style={[styles.goneMessage, { color: colors.text.secondary }]}>
            {LESSON_GONE_MESSAGE}
          </Text>
          <TouchableOpacity style={styles.goneButton} onPress={goToLessonList}>
            <Text style={styles.goneButtonText}>レッスンの一覧にもどる</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  }

  // ハートが足りない（回復を待つ。足りたら、はじめから開き直す＝かかった時間に待ち時間を入れない）
  if (hasInsufficientHearts) {
    return (
      <View style={[styles.container, { backgroundColor: palette.cream }]}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity style={styles.closeButton} onPress={() => router.back()}>
            <CloseIcon />
          </TouchableOpacity>
        </View>
        <HeartsShortage
          hearts={hearts}
          required={heartCost}
          onStart={() => router.replace(`/lesson/${courseId}/${lessonId}` as never)}
          onBack={() => router.back()}
        />
      </View>
    )
  }

  // エラー発生時
  if (error) {
    return (
      <View style={[styles.container, { backgroundColor: palette.cream }]}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity style={styles.closeButton} onPress={() => router.back()}>
            <CloseIcon />
          </TouchableOpacity>
        </View>
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: colors.text.primary }]}>
            データの取得に失敗しました
          </Text>
        </View>
      </View>
    )
  }

  // レッスンが見つからない場合
  if (!game.isReady) {
    // 復習モードで対象問題が0件の場合は専用メッセージ
    const notFoundMessage = hasNoReviewProblems
      ? '復習する問題がありません'
      : 'レッスンが見つかりません'

    return (
      <View style={[styles.container, { backgroundColor: palette.cream }]}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity style={styles.closeButton} onPress={() => router.back()}>
            <CloseIcon />
          </TouchableOpacity>
        </View>
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: colors.text.primary }]}>{notFoundMessage}</Text>
        </View>
      </View>
    )
  }

  // 視点（レッスンは常に先手視点）
  const perspective: Perspective = 'sente'

  // ヒントの文を駒猫が言っているか（とがめる手の一言・相手の手番の文が出ているときは出さない）
  const showsHintText = !!game.hint.message && !game.refutationMessage && !game.isOpponentThinking
  // 説明・クイズの見出しの上の文字（「美濃囲いの形と特徴 · 2 / 6」）
  const stepLabel = `${lessonData?.title ?? ''} · ${game.problem.index + 1} / ${game.problem.total}`

  // 盤の大きさ（画面の幅と、下のボタンまでの高さから）
  const { cellSize, boardWidth } = boardLayout

  // 視点に応じた駒台の順序
  const { top: topStand, bottom: bottomStand } = getPieceStandOrder(
    game.board.state.capturedPieces.sente,
    game.board.state.capturedPieces.gote,
    perspective,
  )

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: false,
        }}
      />
      <View style={[styles.container, { backgroundColor: palette.cream }]}>
        {/* ヘッダー */}
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity style={styles.closeButton} onPress={() => router.back()}>
            <CloseIcon />
          </TouchableOpacity>
          <View style={styles.progressContainer}>
            <SegmentedProgress
              total={game.problem.total}
              completed={game.problem.index}
              style={styles.progressBar}
            />
            {usesHearts ? (
              <TouchableOpacity
                style={styles.hearts}
                onPress={() => setIsHeartsSheetVisible(true)}
                accessibilityRole="button"
                accessibilityLabel={`ハート ${hearts?.current ?? '-'}`}
                hitSlop={8}
              >
                <HeartIcon size={20} />
                <Text style={styles.heartsText}>{hearts?.current ?? '-'}</Text>
              </TouchableOpacity>
            ) : isReviewLesson ? (
              <View
                style={styles.lectureChip}
                accessible
                accessibilityLabel="おさらいのレッスン（ハートを使いません）"
              >
                <ReviewIcon size={14} color={palette.orangeText} strokeWidth={2.6} />
                <Text style={styles.lectureChipText}>おさらい</Text>
              </View>
            ) : hasMoveSteps ? (
              // 指す問題はあるが、管理画面でハートを0にしたレッスン
              <View
                style={styles.lectureChip}
                accessible
                accessibilityLabel="ハートを使わないレッスン"
              >
                <Text style={styles.lectureChipText}>ハートなし</Text>
              </View>
            ) : (
              <View
                style={styles.lectureChip}
                accessible
                accessibilityLabel="座学のレッスン（ハートを使いません）"
              >
                <BookIcon size={14} color={palette.orangeText} strokeWidth={2.4} />
                <Text style={styles.lectureChipText}>座学</Text>
              </View>
            )}
          </View>
        </View>

        {game.step.kind === 'slide' && game.step.slide ? (
          <LectureSlideStep
            key={game.problem.current?.id}
            content={game.step.slide}
            label={stepLabel}
            isLast={game.step.isLast}
            onNext={game.step.onNext}
          />
        ) : game.step.kind === 'match' && game.step.match ? (
          <MatchStep
            key={game.problem.current?.id}
            sfen={game.step.match.sfen}
            content={game.step.match.content}
            label={`駒猫と対局 · ${game.problem.index + 1} / ${game.problem.total}`}
            onFinish={game.step.onMatchFinish}
          />
        ) : game.step.kind === 'quiz' && game.step.quiz ? (
          <LectureQuizStep
            key={game.problem.current?.id}
            content={game.step.quiz}
            label={stepLabel}
            isLast={game.step.isLast}
            onNext={game.step.onNext}
            onAnswer={(correct) => handleQuizAnswer(game.problem.current?.id, correct)}
          />
        ) : (
          <>
            {/* 駒猫の指示 */}
            <View style={styles.commentArea}>
              <KomanekoComment
                variant="peek"
                label={`問題 ${game.problem.index + 1} / ${game.problem.total}${showsHintText ? '・ヒント' : ''}`}
                message={
                  game.refutationMessage ??
                  (game.isOpponentThinking
                    ? getDialogueMessage('lesson_opponent')
                    : (game.hint.message ?? game.instruction))
                }
              />
            </View>

            {/* 盤面（下のボタンまでの領域に収まる大きさ） */}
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
                    board={game.board.state.board}
                    perspective={perspective}
                    cellSize={cellSize}
                    onCellPress={game.board.onCellPress}
                    selectedPosition={game.board.selectedPosition}
                    possibleMoves={game.board.possibleMoves}
                    hintHighlight={game.hint.highlight}
                    lastMove={game.board.lastMove ?? game.solutionPlayback.lastMove}
                  />
                  <PieceStand
                    pieces={bottomStand.pieces}
                    isOpponent={bottomStand.isOpponent}
                    label="あなた"
                    width={boardWidth}
                    onPiecePress={game.board.onCapturedPress}
                    selectedPiece={game.board.selectedCaptured}
                    hintPiece={game.hint.highlight?.piece}
                  />
                </View>

                {/* フィードバックオーバーレイ */}
                <FeedbackOverlay type={game.feedback.type} onComplete={game.feedback.onComplete} />

                {/* 成り選択ダイアログ */}
                <PromotionDialog
                  visible={!!game.promotion.pending}
                  onSelect={game.promotion.onSelect}
                />
              </View>
            </View>

            {/* 解答再生カットイン（画面全体をカバー） */}
            <KomanekoCutIn
              message={game.solutionPlayback.cutInMessage}
              visible={game.solutionPlayback.isCutInVisible}
            />

            {/* 解説オーバーレイ */}
            <ExplanationOverlay
              visible={game.explanation.visible}
              explanation={game.explanation.text}
              onNext={game.explanation.onDismiss}
              isLastProblem={game.explanation.isLastProblem}
              progress={{ current: game.problem.index + 1, total: game.problem.total }}
              pieceType={game.explanation.pieceType}
            />

            {/* フッター */}
            <GameFooter
              onReset={game.footer.onReset}
              onHint={game.footer.onHint}
              onSolution={game.footer.onSolution}
              disabled={game.footer.disabled}
            />
          </>
        )}
        <View style={{ height: insets.bottom }} />
      </View>
      <HeartsInfoSheet
        visible={isHeartsSheetVisible}
        hearts={hearts}
        onClose={() => setIsHeartsSheetVisible(false)}
      />
    </>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 12,
    gap: 8,
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressBar: {
    flex: 1,
  },
  hearts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 40,
    justifyContent: 'flex-end',
    paddingRight: 4,
  },
  heartsText: {
    fontSize: 16,
    fontWeight: '900',
  },
  lectureChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Colors.palette.orangeSoft,
  },
  lectureChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.palette.orangeText,
  },
  commentArea: {
    paddingTop: 18,
    paddingBottom: 8,
  },
  boardSection: {
    position: 'relative',
  },
  content: {
    alignItems: 'center',
    gap: 4,
  },
  boardArea: {
    flex: 1,
  },
  hidden: {
    opacity: 0,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontSize: 16,
  },
  goneTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
  },
  goneMessage: {
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 32,
    marginBottom: 24,
  },
  goneButton: {
    backgroundColor: Colors.palette.orange,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
  },
  goneButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 16,
  },
})
