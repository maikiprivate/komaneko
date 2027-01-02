/**
 * レッスンゲームフック
 *
 * レッスン画面のゲームロジックを管理する。
 * - 問題の進行管理
 * - 正解判定
 * - スコアリング
 * - 盤面状態管理
 *
 * 画面の移動（結果画面へ）は onShowResult で画面側が行う。フックは expo-router に頼らないので、
 * 管理画面の「駒塾を解いて確かめる」（packages/admin）からも同じフックを使う。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { MatchFinish } from '@/hooks/useMatchGame'
import { type MoveHighlight, useSolutionPlayback } from '@/hooks/useSolutionPlayback'
import { chooseRefutation } from '@/lib/lesson/refutation'
import {
  allPathIndices,
  getSolvedExplanation,
  getStepInstruction,
  isSequenceComplete,
  matchPlayerMove,
  pickOpponentStep,
} from '@/lib/lesson/sequence'
import { applyFor } from '@/lib/shogi/material'
import {
  getDropPositions,
  getPossibleMoves,
  getPromotionOptions,
  makeDrop,
  makeMove,
} from '@/lib/shogi/moveGenerator'
import { parseSfen } from '@/lib/shogi/sfen'
import type { BoardState, PieceType, Position } from '@/lib/shogi/types'
import {
  type LessonStepType,
  type MatchStepContent,
  type QuizStepContent,
  type SlideStepContent,
  parseDiagramSquare,
} from '@komaneko/shared'

import type {
  SequenceLesson,
  SequenceMove,
  SequenceProblem,
  SequenceStep,
} from '@/mocks/lessonData'

/** SFEN のマス（"5a"）を盤の位置にする。マスでなければ null */
function sfenSquareToPosition(square: string): Position | null {
  const p = parseDiagramSquare(square)
  return p ? { row: p.rank - 1, col: 9 - p.file } : null
}

/** 相手の応手までの遅延時間（ミリ秒） */
const OPPONENT_DELAY_MS = 800
/** 間違えた手をとがめる相手の手を見せてから、×を出すまでの時間（ミリ秒） */
export const REFUTATION_SHOW_MS = 900

/** フィードバック状態 */
export type FeedbackType = 'none' | 'correct' | 'incorrect'

/** 問題ごとの試行記録（内部用） */
export interface ProblemAttemptState {
  problemId: string
  problemIndex: number
  isCorrect: boolean // 初回正解 && ヒント未使用 && 解答未使用
  usedHint: boolean
  usedSolution: boolean
}

/** 完了データ（API送信用） */
export interface LessonCompletionData {
  correctCount: number // 初回正解数（結果画面表示用）
  totalCount: number // 指す問題の数（説明・クイズは数えない）
  problems: ProblemAttemptState[] // 問題ごとの詳細
  completionSeconds: number // 完了時間（秒）
  /** 対局のステップの数と、目的を果たした数（対局のないレッスンは 0）。正答数には入れない */
  matchTotal: number
  matchWon: number
}

/** 結果画面に渡す値（app/lesson/result.tsx の params。すべて文字列） */
export interface LessonResultParams {
  correct: string
  total: string
  courseId: string
  lessonId: string
  /** かかった時間（「m:ss」） */
  time: string
  /** 間違えた問題の ID（カンマ区切り） */
  incorrectIds: string
  /** 対局のステップで目的を果たした（'1'）。対局がない・果たせなかったときは書かない */
  matchWon?: string
}

/** フックの引数 */
interface UseLessonGameOptions {
  courseId: string
  lessonId: string
  lesson: SequenceLesson | undefined
  /** 何番目のステップから始めるか（0 始まり。既定 0。範囲の外は端に寄せる） */
  startIndex?: number
  /**
   * レッスン完了時のコールバック（ハート消費など）
   * 戻り値:
   * - true: 成功（結果画面へ遷移する）
   * - false: 失敗（遷移しない）
   * - 'streak': ストリーク画面へ遷移済み（結果画面への遷移は不要）
   */
  onComplete?: (data: LessonCompletionData) => Promise<boolean | 'streak'>
  /**
   * 結果画面へ移る（onComplete が false・'streak' のときは呼ばない）。
   * アプリは router.replace で /lesson/result へ。渡さなければ何もしない
   */
  onShowResult?: (params: LessonResultParams) => void
}

/** フックの戻り値 */
interface UseLessonGameReturn {
  /** レッスンが有効かどうか */
  isReady: boolean

  /** 問題の状態 */
  problem: {
    current: SequenceProblem | null
    index: number
    total: number
    progressPercent: number
  }

  /** 相手の思考中フラグ */
  isOpponentThinking: boolean

  /**
   * 間違えた手をとがめる相手の手を見せたときの一言（「歩で取り返されちゃったにゃ」など）。
   * ×が消えて間違えた手の直前に戻るまで出す。見せていないときは null
   */
  refutationMessage: string | null

  /** いまの手番で駒猫が出す指示文（手ごとの指示文があれば切り替わる） */
  instruction: string

  /** スコア */
  score: {
    correctCount: number
  }

  /** 盤面 */
  board: {
    state: BoardState
    selectedPosition: Position | null
    selectedCaptured: PieceType | null
    possibleMoves: Position[]
    /** 最後に指した手（自分・相手とも。正解のシートの下で動いた先が見えるように） */
    lastMove: MoveHighlight | null
    onCellPress: (row: number, col: number) => void
    onCapturedPress: (pieceType: PieceType) => void
  }

  /** 成り選択 */
  promotion: {
    pending: { from: Position; to: Position } | null
    onSelect: (promote: boolean) => void
  }

  /** フィードバック */
  feedback: {
    type: FeedbackType
    onComplete: () => void
  }

  /** 解説 */
  explanation: {
    /** 解説表示中かどうか */
    visible: boolean
    /** 解説文（空の場合は表示しない） */
    text: string
    /** 最後の問題かどうか */
    isLastProblem: boolean
    /** 問題を解いた最後の手で動かした駒（ワンポイントの図に使う） */
    pieceType: PieceType | null
    /** 次へ押下時のコールバック */
    onDismiss: () => void
  }

  /** ヒント */
  hint: {
    highlight: MoveHighlight | null
    /** 問題にヒントの文があるとき、ヒントのボタンのあとに駒猫が言う文（なければ null） */
    message: string | null
  }

  /** フッター */
  footer: {
    onReset: () => void
    onHint: () => void
    onSolution: () => void
    disabled: boolean
  }

  /** 解答再生 */
  solutionPlayback: ReturnType<typeof useSolutionPlayback>

  /**
   * いまのステップの種類と、説明・クイズの「次へ」
   *
   * 説明・クイズは盤を指さない。記録（problems）にも入れず、ハートにも関わらない。
   */
  step: {
    kind: LessonStepType
    slide: SlideStepContent | null
    quiz: QuizStepContent | null
    /** 対局の中身と局面（kind = match） */
    match: { content: MatchStepContent; sfen: string } | null
    /** 対局のステップを終えた（記録に入れて次へ。最後ならレッスン完了） */
    onMatchFinish: (result: MatchFinish) => void
    /** 最後のステップか（ボタンを「完了」にする） */
    isLast: boolean
    /** 説明・クイズを終えて次へ（最後ならレッスン完了） */
    onNext: () => void
  }
}

/** 空の盤面状態 */
const EMPTY_BOARD_STATE: BoardState = {
  board: Array(9)
    .fill(null)
    .map(() => Array(9).fill(null)),
  capturedPieces: {
    sente: {},
    gote: {},
  },
  turn: 'sente',
}

/**
 * レッスンゲームフック
 */
export function useLessonGame({
  courseId,
  lessonId,
  lesson,
  startIndex = 0,
  onComplete,
  onShowResult,
}: UseLessonGameOptions): UseLessonGameReturn {
  const problems = lesson?.problems ?? []
  const isReady = lesson !== undefined && problems.length > 0

  // 問題の状態
  const [currentProblemIndex, setCurrentProblemIndex] = useState(() =>
    Math.max(0, Math.min(Math.floor(startIndex) || 0, problems.length - 1)),
  )
  const [correctCount, setCorrectCount] = useState(0)
  const totalProblems = problems.length
  const currentProblem = problems[currentProblemIndex]
  const currentKind: LessonStepType = currentProblem?.kind ?? 'move'
  // 結果画面の「正答数 / 問題数」は指す問題だけで数える
  const totalMoveProblems = useMemo(
    () => problems.filter((p) => (p.kind ?? 'move') === 'move').length,
    [problems],
  )
  // 対局のステップの数（正答数には入れない）と、目的を果たした数
  const totalMatches = useMemo(() => problems.filter((p) => p.kind === 'match').length, [problems])
  const [matchWon, setMatchWon] = useState(0)
  // 説明・クイズの「次へ」の二度押しで二重に進まないように
  const lectureAdvancingRef = useRef(false)

  // 開始時刻（完了時間計算用）
  const startTimeRef = useRef(Date.now())

  // 初期盤面をパース（メモ化）
  // biome-ignore lint/correctness/useExhaustiveDependencies: sfenのみで十分（他のプロパティ変更では再パースしない）
  const initialState = useMemo(
    () => (currentProblem ? parseSfen(currentProblem.sfen) : EMPTY_BOARD_STATE),
    [currentProblem?.sfen],
  )

  // 盤面の状態
  const [boardState, setBoardState] = useState<BoardState>(initialState)

  // 最後に指した手と、問題を解いた手で動かした駒
  const [lastMove, setLastMove] = useState<MoveHighlight | null>(null)
  const [solvedPiece, setSolvedPiece] = useState<PieceType | null>(null)

  // 問題が変わったら盤面をリセット（外部からのインデックス変更にも対応）
  useEffect(() => {
    setBoardState(initialState)
    setLastMove(null)
    setSolvedPiece(null)
  }, [initialState])

  const [selectedPosition, setSelectedPosition] = useState<Position | null>(null)
  const [selectedCaptured, setSelectedCaptured] = useState<PieceType | null>(null)
  const [possibleMoves, setPossibleMoves] = useState<Position[]>([])

  // 成り選択
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Position
    to: Position
  } | null>(null)

  // フィードバック
  const [feedback, setFeedback] = useState<FeedbackType>('none')
  // advance: 次の問題へ / retry: 間違えた手の直前の局面に戻す
  const [pendingAction, setPendingAction] = useState<'advance' | 'retry' | null>(null)
  // 間違えた手の直前の局面（盤面・最後の手の印・手順の位置・残っている正解の手順）
  const retryPointRef = useRef<{
    boardState: BoardState
    lastMove: MoveHighlight | null
    sequenceIndex: number
    activeVariationIndices: number[]
  } | null>(null)

  // ヒントのハイライト
  const [hintHighlight, setHintHighlight] = useState<MoveHighlight | null>(null)
  // ヒントの文（応用・実戦の問題。答えを言わず、見る場所と考え方だけ）
  const [hintMessage, setHintMessage] = useState<string | null>(null)

  // 現在の問題で間違えたかどうか（初回正解判定用）
  const [hasAttemptedWrong, setHasAttemptedWrong] = useState(false)

  // 現在の問題でヒント・解答を使用したか
  const [usedHint, setUsedHint] = useState(false)
  const [usedSolution, setUsedSolution] = useState(false)

  // 全問題の記録（API送信用）
  const [problemAttempts, setProblemAttempts] = useState<ProblemAttemptState[]>([])

  // 解説表示状態
  const [showExplanation, setShowExplanation] = useState(false)

  // シーケンス管理（複数手順対応）
  // 現在のシーケンス内での位置（0 = 最初の手、1 = 相手の応手、2 = 次の自分の手...）
  const [sequenceIndex, setSequenceIndex] = useState(0)
  // アクティブな正解バリエーションのインデックス
  const [activeVariationIndices, setActiveVariationIndices] = useState<number[]>([])
  // 相手の思考中フラグ
  const [isOpponentThinking, setIsOpponentThinking] = useState(false)
  // 間違えた手をとがめる相手の手を見せている間（×が出るまで）
  const [isRefuting, setIsRefuting] = useState(false)
  const [refutationMessage, setRefutationMessage] = useState<string | null>(null)
  // 相手の応手タイマー
  const opponentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // タイマークリーンアップヘルパー
  const clearOpponentTimer = useCallback(() => {
    if (opponentTimerRef.current) {
      clearTimeout(opponentTimerRef.current)
      opponentTimerRef.current = null
    }
  }, [])

  // 問題が変わったらシーケンスをリセット
  useEffect(() => {
    if (currentProblem) {
      setSequenceIndex(0)
      // 全バリエーションをアクティブにする
      setActiveVariationIndices(allPathIndices(currentProblem))
    }
  }, [currentProblem])

  // いまの手番の指示文
  const instruction = useMemo(
    () =>
      currentProblem
        ? getStepInstruction(currentProblem, activeVariationIndices, sequenceIndex)
        : '',
    [currentProblem, activeVariationIndices, sequenceIndex],
  )

  // 正解したあとの解説（指した正解に解説があればそれ、なければ共通の解説）
  const explanationText = useMemo(
    () => (currentProblem ? getSolvedExplanation(currentProblem, activeVariationIndices) : ''),
    [currentProblem, activeVariationIndices],
  )

  // アンマウント時のクリーンアップ
  useEffect(() => {
    return () => {
      clearOpponentTimer()
    }
  }, [clearOpponentTimer])

  // 解答再生フック
  const solutionPlayback = useSolutionPlayback()

  // 盤の操作を受け付けない間（解答の再生中・相手の手番・間違えをとがめる手を見せている間・○×の表示中・解説の表示中）
  const isInputLocked =
    solutionPlayback.isPlaying ||
    isOpponentThinking ||
    isRefuting ||
    feedback !== 'none' ||
    showExplanation

  // プログレスバーの幅
  const progressPercent = ((currentProblemIndex + 1) / totalProblems) * 100

  // 選択をクリア
  const clearSelection = useCallback(() => {
    setSelectedPosition(null)
    setSelectedCaptured(null)
    setPossibleMoves([])
  }, [])

  // 次の問題へ進む
  const advanceToNextProblem = useCallback(() => {
    const nextIndex = currentProblemIndex + 1
    const nextProblem = problems[nextIndex]
    setCurrentProblemIndex(nextIndex)
    setBoardState(parseSfen(nextProblem.sfen))
    setLastMove(null)
    setSolvedPiece(null)
    clearSelection()
    // フラグリセット
    setHasAttemptedWrong(false)
    setUsedHint(false)
    setUsedSolution(false)
    setHintHighlight(null)
    setHintMessage(null)
    // シーケンスリセット
    setSequenceIndex(0)
    setActiveVariationIndices(allPathIndices(nextProblem))
  }, [currentProblemIndex, problems, clearSelection])

  // レッスン完了処理
  const handleLessonComplete = useCallback(
    async (
      finalCorrectCount: number,
      allAttempts: ProblemAttemptState[],
      finalMatchWon = matchWon,
    ): Promise<boolean> => {
      // 完了時間を計算
      const elapsedMs = Date.now() - startTimeRef.current
      const totalSeconds = Math.floor(elapsedMs / 1000)
      const minutes = Math.floor(totalSeconds / 60)
      const seconds = totalSeconds % 60
      const timeString = `${minutes}:${seconds.toString().padStart(2, '0')}`

      // onCompleteコールバック（ハート消費など）を呼び出し
      if (onComplete) {
        const result = await onComplete({
          correctCount: finalCorrectCount,
          totalCount: totalMoveProblems,
          problems: allAttempts,
          completionSeconds: totalSeconds,
          matchTotal: totalMatches,
          matchWon: finalMatchWon,
        })
        if (result === false) {
          // 失敗時は遷移しない
          return false
        }
        if (result === 'streak') {
          // ストリーク画面へ遷移済み（そこから結果画面へ遷移するため、ここでは何もしない）
          return true
        }
      }

      // 間違えた問題IDを抽出
      const incorrectProblemIds = allAttempts
        .filter((a) => !a.isCorrect)
        .map((a) => a.problemId)
        .join(',')

      // 結果画面へ遷移（ストリーク画面を経由しない場合）
      onShowResult?.({
        correct: String(finalCorrectCount),
        total: String(totalMoveProblems),
        courseId,
        lessonId,
        time: timeString,
        incorrectIds: incorrectProblemIds,
        ...(finalMatchWon > 0 && { matchWon: '1' }),
      })
      return true
    },
    [onComplete, onShowResult, totalMoveProblems, totalMatches, matchWon, courseId, lessonId],
  )

  // フィードバック完了時の処理
  const handleFeedbackComplete = useCallback(async () => {
    if (pendingAction === 'advance') {
      // 完全正解判定: 初回正解 && ヒント未使用 && 解答未使用
      const isPerfectCorrect = !hasAttemptedWrong && !usedHint && !usedSolution
      const newCorrectCount = isPerfectCorrect ? correctCount + 1 : correctCount
      if (isPerfectCorrect) {
        setCorrectCount(newCorrectCount)
      }

      // 問題の記録を追加
      const attempt: ProblemAttemptState = {
        problemId: currentProblem?.id ?? '',
        problemIndex: currentProblemIndex,
        isCorrect: isPerfectCorrect,
        usedHint,
        usedSolution,
      }
      const newAttempts = [...problemAttempts, attempt]
      setProblemAttempts(newAttempts)

      // 解説がある場合は解説表示に切り替え
      // 解説がない場合は次の問題へ or レッスン完了
      if (explanationText) {
        setShowExplanation(true)
        setPendingAction(null)
        setFeedback('none')
        return
      }

      // 次の問題へ or レッスン完了
      if (currentProblemIndex < totalProblems - 1) {
        advanceToNextProblem()
      } else {
        const success = await handleLessonComplete(newCorrectCount, newAttempts)
        if (!success) {
          // ハート消費失敗時は遷移しない
          setPendingAction(null)
          setFeedback('none')
          return
        }
        // 画面遷移前にフィードバックをクリア
        setPendingAction(null)
        setFeedback('none')
        return
      }
    } else if (pendingAction === 'retry') {
      // 間違えた手の直前の局面に戻す（盤面と手順の位置をそろえて戻す）
      const retryPoint = retryPointRef.current
      if (retryPoint) {
        setBoardState(retryPoint.boardState)
        setLastMove(retryPoint.lastMove)
        setSequenceIndex(retryPoint.sequenceIndex)
        setActiveVariationIndices(retryPoint.activeVariationIndices)
      }
      retryPointRef.current = null
      setRefutationMessage(null)
    }

    setPendingAction(null)
    setFeedback('none')
  }, [
    pendingAction,
    hasAttemptedWrong,
    usedHint,
    usedSolution,
    correctCount,
    currentProblemIndex,
    totalProblems,
    currentProblem,
    explanationText,
    problemAttempts,
    advanceToNextProblem,
    handleLessonComplete,
  ])

  /** 盤面とシーケンスを問題の最初に戻す */
  const resetToProblemStart = useCallback(() => {
    if (!currentProblem) return
    setBoardState(parseSfen(currentProblem.sfen))
    setLastMove(null)
    setSequenceIndex(0)
    setActiveVariationIndices(allPathIndices(currentProblem))
  }, [currentProblem])

  /** 問題を解き終えた（最後に自分が動かした駒をワンポイントの図に使う） */
  const finishProblem = useCallback((solvedPieceType: PieceType | null) => {
    setSolvedPiece(solvedPieceType)
    setFeedback('correct')
    setPendingAction('advance')
  }, [])

  /**
   * 相手の手番を進める
   *
   * - pass: 待たずに次の自分の手番へ（盤面はそのまま。手番だけ自分に戻す）
   * - 手: 少し待ってから指し、その手と同じパスだけを残す
   *
   * @param varIndices アクティブな正解バリエーションのインデックス配列
   * @param moveIndex 相手の手番のシーケンス内インデックス
   * @param updatedBoardState ユーザーの手適用後の盤面状態（Reactの非同期更新対策）
   * @param solvedPieceType 直前に自分が動かした駒（相手の手で手順が終わる場合に使う）
   */
  const runOpponentStep = useCallback(
    (
      varIndices: number[],
      moveIndex: number,
      updatedBoardState: BoardState,
      solvedPieceType: PieceType | null,
    ) => {
      if (!currentProblem) return

      const picked = pickOpponentStep(currentProblem, varIndices, moveIndex)
      if (!picked) {
        console.warn('[useLessonGame] Missing opponent step:', moveIndex)
        resetToProblemStart()
        return
      }

      const applyStep = (step: SequenceStep): BoardState | null => {
        if (step.type === 'pass') {
          return {
            ...updatedBoardState,
            turn: updatedBoardState.turn === 'sente' ? 'gote' : 'sente',
          }
        }
        // TODO: 現在は先手視点のみ対応。後手視点のレッスン追加時は
        // opponent の owner を動的に決定する必要がある（'gote' → perspective に応じて切り替え）
        if (step.type === 'drop' && step.piece) {
          return makeDrop(updatedBoardState, step.piece, step.to, 'gote')
        }
        if (step.type === 'move' && step.from) {
          return makeMove(updatedBoardState, step.from, step.to, step.promote ?? false)
        }
        return null
      }

      const finishStep = () => {
        const newState = applyStep(picked.step)
        if (!newState) {
          // 不正な手 - エラーログを出力して初期状態にリセット
          console.warn('[useLessonGame] Invalid opponent move:', picked.step)
          setIsOpponentThinking(false)
          resetToProblemStart()
          return
        }

        setBoardState(newState)
        if (picked.step.type !== 'pass') {
          setLastMove({ from: picked.step.from, to: picked.step.to })
        }
        setActiveVariationIndices(picked.activePathIndices)
        setSequenceIndex(moveIndex + 1)
        setIsOpponentThinking(false)

        // 相手の手で手順が終わるデータ（古い管理画面で作れた形）は、そこで正解にする
        if (isSequenceComplete(currentProblem, picked.activePathIndices, moveIndex + 1)) {
          finishProblem(solvedPieceType)
        }
      }

      if (picked.step.type === 'pass') {
        finishStep()
        return
      }

      setIsOpponentThinking(true)
      opponentTimerRef.current = setTimeout(finishStep, OPPONENT_DELAY_MS)
    },
    [currentProblem, resetToProblemStart, finishProblem],
  )

  /**
   * 正解判定（シーケンス対応版）
   *
   * ユーザーの手が現在のシーケンス位置の正解と一致するか判定。
   * 一致した場合:
   *   - 盤面を更新
   *   - シーケンスが続く場合は相手の応手を自動実行
   *   - シーケンス完了時は正解フィードバック
   */
  const checkAnswer = useCallback(
    (userMove: SequenceMove) => {
      if (!currentProblem) return
      // ○×の表示中などは手を受け付けない（間違えた手の直前の局面を上書きしないため）
      if (isInputLocked) {
        clearSelection()
        return
      }

      // ヒントをクリア
      setHintHighlight(null)

      setHintMessage(null)

      // 現在の位置での期待される手と比較
      const expectedMoveIndex = sequenceIndex

      // アクティブなバリエーションをフィルタリング
      const matchingVariations = matchPlayerMove(
        currentProblem,
        activeVariationIndices,
        expectedMoveIndex,
        userMove,
      )

      // まずユーザーの手を盤面に反映（正解/不正解どちらでも表示するため）
      let newState: BoardState
      if (userMove.type === 'drop' && userMove.piece) {
        newState = makeDrop(boardState, userMove.piece, userMove.to, 'sente')
      } else if (userMove.type === 'move' && userMove.from) {
        newState = makeMove(boardState, userMove.from, userMove.to, userMove.promote ?? false)
      } else {
        clearSelection()
        return
      }

      // 不正解のときに戻す局面（この手を指す直前）
      const retryPoint = {
        boardState,
        lastMove,
        sequenceIndex: expectedMoveIndex,
        activeVariationIndices,
      }

      setBoardState(newState)
      setLastMove({ from: userMove.from, to: userMove.to })
      clearSelection()

      if (matchingVariations.length === 0) {
        // 不正解 - 盤面は既に更新済み。フィードバック後にこの手の直前の局面に戻す
        retryPointRef.current = retryPoint
        setHasAttemptedWrong(true)
        const showIncorrect = () => {
          setFeedback('incorrect')
          setPendingAction('retry')
        }
        // 相手にとがめる手（取る・逃げる・王手を防ぐ…）があれば、指して見せてから×
        const correct = activeVariationIndices
          .map((i) => currentProblem.correctSequences[i]?.[expectedMoveIndex])
          .filter((step): step is SequenceMove => !!step && step.type !== 'pass')
        const refutation = chooseRefutation(boardState, userMove, { correct })
        if (!refutation) {
          showIncorrect()
          return
        }
        setIsRefuting(true)
        setIsOpponentThinking(true)
        opponentTimerRef.current = setTimeout(() => {
          const { move } = refutation
          setBoardState(applyFor(newState, move, 'gote'))
          setLastMove({ from: move.type === 'move' ? move.from : undefined, to: move.to })
          setRefutationMessage(refutation.message)
          setIsOpponentThinking(false)
          opponentTimerRef.current = setTimeout(() => {
            opponentTimerRef.current = null
            setIsRefuting(false)
            showIncorrect()
          }, REFUTATION_SHOW_MS)
        }, OPPONENT_DELAY_MS)
        return
      }

      // 正解
      setActiveVariationIndices(matchingVariations)

      const nextIndex = expectedMoveIndex + 1
      const movedPiece = newState.board[userMove.to.row][userMove.to.col]?.type ?? null

      if (isSequenceComplete(currentProblem, matchingVariations, nextIndex)) {
        // シーケンス完了 → 問題クリア
        finishProblem(movedPiece)
      } else {
        // 相手の手番（奇数インデックス）を進める。pass なら待たずに次の自分の手番へ
        setSequenceIndex(nextIndex)
        // ユーザーの手適用後の盤面状態を渡す（Reactの非同期更新対策）
        runOpponentStep(matchingVariations, nextIndex, newState, movedPiece)
      }
    },
    [
      currentProblem,
      boardState,
      lastMove,
      sequenceIndex,
      activeVariationIndices,
      isInputLocked,
      clearSelection,
      runOpponentStep,
      finishProblem,
    ],
  )

  // セルタップ処理
  const handleCellPress = useCallback(
    (row: number, col: number) => {
      if (isInputLocked) return

      const targetPos = { row, col }
      const piece = boardState.board[row][col]

      // 持ち駒選択中の場合
      if (selectedCaptured) {
        // 打てる位置をタップした場合 → 駒打ちで正解判定
        const canDrop = possibleMoves.some((p) => p.row === row && p.col === col)
        if (canDrop) {
          const dropMove: SequenceMove = {
            type: 'drop',
            to: targetPos,
            piece: selectedCaptured,
          }
          checkAnswer(dropMove)
          return
        }

        if (piece?.owner === 'sente') {
          // 自分の駒を選択し直す
          clearSelection()
          setSelectedPosition(targetPos)
          const moves = getPossibleMoves(boardState.board, targetPos, piece)
          setPossibleMoves(moves)
        } else {
          // 空きマスまたは相手の駒 → 選択解除
          clearSelection()
        }
        return
      }

      // 盤上の駒選択中の場合
      if (selectedPosition) {
        // 同じ位置をクリックで選択解除
        if (selectedPosition.row === row && selectedPosition.col === col) {
          clearSelection()
          return
        }

        // 移動可能なマスなら移動
        const canMove = possibleMoves.some((p) => p.row === row && p.col === col)

        if (canMove) {
          const selectedPiece = boardState.board[selectedPosition.row][selectedPosition.col]
          if (!selectedPiece) {
            clearSelection()
            return
          }

          // 成りの選択肢を確認
          const promotions = getPromotionOptions(
            selectedPiece.type,
            selectedPosition,
            targetPos,
            'sente',
          )

          if (promotions.length === 2) {
            // 成り/不成り選択が必要
            setPendingPromotion({ from: selectedPosition, to: targetPos })
            clearSelection()
          } else {
            // 強制成りまたは成れない → 正解判定
            const moveAction: SequenceMove = {
              type: 'move',
              from: selectedPosition,
              to: targetPos,
              ...(promotions[0] && { promote: true }),
            }
            checkAnswer(moveAction)
          }
        } else if (piece?.owner === 'sente') {
          // 別の自分の駒を選択
          setSelectedPosition(targetPos)
          const moves = getPossibleMoves(boardState.board, targetPos, piece)
          setPossibleMoves(moves)
        } else {
          clearSelection()
        }
        return
      }

      // 何も選択していない場合
      if (piece?.owner === 'sente') {
        setSelectedPosition(targetPos)
        const moves = getPossibleMoves(boardState.board, targetPos, piece)
        setPossibleMoves(moves)
      }
    },
    [
      boardState,
      selectedPosition,
      selectedCaptured,
      possibleMoves,
      clearSelection,
      checkAnswer,
      isInputLocked,
    ],
  )

  // 持ち駒タップ処理
  const handleCapturedPress = useCallback(
    (pieceType: PieceType) => {
      if (isInputLocked) return

      const hand = boardState.capturedPieces.sente
      if (!hand[pieceType]) return

      // 同じ駒を再タップで選択解除
      if (selectedCaptured === pieceType) {
        clearSelection()
        return
      }

      clearSelection()
      setSelectedCaptured(pieceType)

      // 打ち込み可能なマスを計算
      const drops = getDropPositions(boardState.board, pieceType, 'sente')
      setPossibleMoves(drops)
    },
    [boardState, selectedCaptured, clearSelection, isInputLocked],
  )

  // 成り選択処理
  const handlePromotionSelect = useCallback(
    (promote: boolean) => {
      if (pendingPromotion) {
        const moveAction: SequenceMove = {
          type: 'move',
          from: pendingPromotion.from,
          to: pendingPromotion.to,
          ...(promote && { promote: true }),
        }
        checkAnswer(moveAction)
        setPendingPromotion(null)
      }
    },
    [pendingPromotion, checkAnswer],
  )

  // 解説を閉じて次へ進む
  const handleExplanationDismiss = useCallback(async () => {
    setShowExplanation(false)

    // 次の問題へ or レッスン完了
    if (currentProblemIndex < totalProblems - 1) {
      advanceToNextProblem()
    } else {
      await handleLessonComplete(correctCount, problemAttempts)
    }
  }, [
    currentProblemIndex,
    totalProblems,
    correctCount,
    problemAttempts,
    advanceToNextProblem,
    handleLessonComplete,
  ])

  // 説明・クイズを終えて次へ（最後ならレッスン完了）
  const handleLectureNext = useCallback(async () => {
    if (currentKind === 'move' || currentKind === 'match' || lectureAdvancingRef.current) return
    lectureAdvancingRef.current = true
    try {
      if (currentProblemIndex < totalProblems - 1) {
        advanceToNextProblem()
      } else {
        await handleLessonComplete(correctCount, problemAttempts)
      }
    } finally {
      lectureAdvancingRef.current = false
    }
  }, [
    currentKind,
    currentProblemIndex,
    totalProblems,
    correctCount,
    problemAttempts,
    advanceToNextProblem,
    handleLessonComplete,
  ])

  // 対局のステップを終えた: 問題ごとの記録に入れて次へ（最後ならレッスン完了）。
  // 正答数（correctCount）には入れない（飛び級の勧めの「連続正解」にも数えない）
  const handleMatchFinish = useCallback(
    async (result: MatchFinish) => {
      if (currentKind !== 'match' || lectureAdvancingRef.current) return
      lectureAdvancingRef.current = true
      try {
        const attempt: ProblemAttemptState = {
          problemId: currentProblem?.id ?? '',
          problemIndex: currentProblemIndex,
          isCorrect: result.firstTry,
          usedHint: result.usedHint,
          usedSolution: result.usedSolution,
        }
        const newAttempts = [...problemAttempts, attempt]
        setProblemAttempts(newAttempts)
        const newMatchWon = result.cleared ? matchWon + 1 : matchWon
        setMatchWon(newMatchWon)
        if (currentProblemIndex < totalProblems - 1) {
          advanceToNextProblem()
        } else {
          await handleLessonComplete(correctCount, newAttempts, newMatchWon)
        }
      } finally {
        lectureAdvancingRef.current = false
      }
    },
    [
      currentKind,
      currentProblem,
      currentProblemIndex,
      totalProblems,
      correctCount,
      problemAttempts,
      matchWon,
      advanceToNextProblem,
      handleLessonComplete,
    ],
  )

  // やり直し
  const handleReset = useCallback(() => {
    if (!currentProblem) return

    // タイマーをキャンセル
    clearOpponentTimer()
    solutionPlayback.reset()

    retryPointRef.current = null
    setIsRefuting(false)
    setRefutationMessage(null)
    setBoardState(parseSfen(currentProblem.sfen))
    setLastMove(null)
    clearSelection()
    setHintHighlight(null)
    setHintMessage(null)
    // シーケンスをリセット
    setSequenceIndex(0)
    setActiveVariationIndices(allPathIndices(currentProblem))
    setIsOpponentThinking(false)
  }, [currentProblem, clearSelection, clearOpponentTimer, solutionPlayback])

  // ヒント表示
  const handleHint = useCallback(() => {
    if (!currentProblem) return
    if (activeVariationIndices.length === 0) return

    // ヒント使用を記録
    setUsedHint(true)

    // 現在のシーケンス位置でのヒントを表示（最初のアクティブなバリエーションを使用）
    const firstVariation = currentProblem.correctSequences[activeVariationIndices[0]]
    if (sequenceIndex >= firstVariation.length) return

    const expectedMove = firstVariation[sequenceIndex]

    // 問題にヒントがあるとき（応用・実戦）: 答えの駒は光らせず、見る場所を光らせて考え方を言う。
    // ヒントは1手目の考え方なので、何手も続く問題の2手目（自分の3手目）からは今までどおり駒を光らせる
    if (currentProblem.hint && sequenceIndex === 0) {
      const area = (currentProblem.hint.squares ?? []).flatMap((s) => {
        const pos = sfenSquareToPosition(s)
        return pos ? [pos] : []
      })
      setHintMessage(currentProblem.hint.text)
      setHintHighlight(area.length > 0 ? { to: area[0], area } : null)
      return
    }

    if (expectedMove.type === 'pass') {
      // 自分の手番に pass は来ない（検証で弾いている）
      return
    }
    if (expectedMove.type === 'drop') {
      // 駒打ちの場合はto位置と駒種をハイライト
      setHintHighlight({
        from: undefined,
        to: expectedMove.to,
        piece: expectedMove.piece,
      })
    } else if (expectedMove.from) {
      // 移動の場合はfrom/toをハイライト
      setHintHighlight({
        from: expectedMove.from,
        to: expectedMove.to,
      })
    }
  }, [currentProblem, sequenceIndex, activeVariationIndices])

  // 解答表示（駒打ち・複数手順対応版）
  const handleSolution = useCallback(() => {
    if (!currentProblem) return
    if (currentProblem.correctSequences.length === 0) return
    if (currentProblem.correctSequences[0].length === 0) return

    // 既に再生中なら何もしない
    if (solutionPlayback.isPlaying) {
      return
    }

    // 解答使用を記録（間違えとしてもカウント）
    setUsedSolution(true)
    setHasAttemptedWrong(true)

    // 最初のバリエーションの全手順を取得
    const sequence = currentProblem.correctSequences[0]
    const initialSfen = currentProblem.sfen

    // 盤面状態を保持（onMoveコールバック内で更新）
    let currentState = parseSfen(initialSfen)

    solutionPlayback.play(
      {
        moves: sequence,
        sfen: initialSfen,
      },
      {
        onPrepare: () => {
          clearSelection()
          setHintHighlight(null)
          setHintMessage(null)
          // 解答の再生中は再生側の手を光らせる
          setLastMove(null)
          // 盤面を初期状態にリセット（途中まで解いていた場合のため）
          setBoardState(parseSfen(initialSfen))
          currentState = parseSfen(initialSfen)
        },
        onMove: (move, moveIndex) => {
          const turn = moveIndex % 2 === 0 ? 'sente' : 'gote'

          // 手を実行（pass は再生側で飛ばすので来ないが、念のため盤を動かさない）
          if (move.type === 'pass') return
          if (move.type === 'drop' && move.piece) {
            currentState = makeDrop(currentState, move.piece, move.to, turn)
          } else if (move.type === 'move' && move.from) {
            currentState = makeMove(currentState, move.from, move.to, move.promote ?? false)
          }

          setBoardState(currentState)
        },
        onBoardReset: (sfen) => {
          // 盤面リセット
          setBoardState(parseSfen(sfen))
          // シーケンス状態もリセット（再挑戦できるようにする）
          setSequenceIndex(0)
          setActiveVariationIndices(allPathIndices(currentProblem))
        },
      },
    )
  }, [currentProblem, clearSelection, solutionPlayback])

  return {
    isReady,
    isOpponentThinking,
    refutationMessage,
    instruction,
    problem: {
      current: currentProblem ?? null,
      index: currentProblemIndex,
      total: totalProblems,
      progressPercent,
    },
    score: {
      correctCount,
    },
    board: {
      state: boardState,
      selectedPosition,
      selectedCaptured,
      possibleMoves,
      lastMove,
      onCellPress: handleCellPress,
      onCapturedPress: handleCapturedPress,
    },
    promotion: {
      pending: pendingPromotion,
      onSelect: handlePromotionSelect,
    },
    feedback: {
      type: feedback,
      onComplete: handleFeedbackComplete,
    },
    explanation: {
      visible: showExplanation,
      text: explanationText,
      isLastProblem: currentProblemIndex >= totalProblems - 1,
      pieceType: solvedPiece,
      onDismiss: handleExplanationDismiss,
    },
    hint: {
      highlight: hintHighlight,
      message: hintMessage,
    },
    footer: {
      onReset: handleReset,
      onHint: handleHint,
      onSolution: handleSolution,
      disabled: isInputLocked,
    },
    solutionPlayback,
    step: {
      kind: currentKind,
      slide: currentKind === 'slide' ? (currentProblem?.slide ?? null) : null,
      quiz: currentKind === 'quiz' ? (currentProblem?.quiz ?? null) : null,
      match:
        currentKind === 'match' && currentProblem?.match
          ? { content: currentProblem.match, sfen: currentProblem.sfen }
          : null,
      onMatchFinish: handleMatchFinish,
      isLast: currentProblemIndex >= totalProblems - 1,
      onNext: handleLectureNext,
    },
  }
}
