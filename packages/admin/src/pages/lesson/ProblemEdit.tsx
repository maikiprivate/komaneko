/**
 * 問題編集ページ（3パネルレイアウト）
 *
 * - 左パネル: ステップ（問題）リスト。指す問題・説明・クイズを足す・並べ替える
 * - 中央パネル: 盤面エディタ（駒パレット + 将棋盤）と文（指示文・解説 / タイトル・本文 / 問い・選択肢）
 * - 右パネル: 指す問題は手順ツリー、説明・クイズは盤の図の設定（範囲・強調・矢印）
 *
 * 説明・クイズ: docs/designs/lesson-lecture-steps.md
 * 対局: docs/designs/lesson-match.md（盤で局面を作り、下で目的・駒猫のしぼり、右で自動の確かめ）
 */

import {
  LESSON_STEP_LIMITS,
  type LessonStepType,
  matchSideToPlayerTurn,
  normalizeLessonStepType,
  validateLessonStepContent,
} from '@komaneko/shared'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { checkMatch } from '../../../../app/lib/lesson/match/check'
import {
  type ApiCourse,
  type ApiProblem,
  createProblem as apiCreateProblem,
  deleteProblem as apiDeleteProblem,
  reorderProblems as apiReorderProblems,
  updateProblem as apiUpdateProblem,
  getCourses,
} from '../../api/lesson'
import type { DiagramOverlay } from '../../components/shogi/ShogiBoard'
import { ShogiBoardWithStands } from '../../components/shogi/ShogiBoardWithStands'
import {
  type LectureDraft,
  type LectureStepType,
  buildLectureContent,
  createEmptyDraft,
  positionToSquare,
  squareToPosition,
  toLectureDraft,
  toggleArrow,
  toggleHighlight,
} from '../../lib/lesson/lectureStep'
import {
  type MatchDraft,
  buildMatchContent,
  createEmptyMatchDraft,
  toMatchDraft,
  withTurn,
} from '../../lib/lesson/matchDraft'
import {
  EMPTY_MOVE_HINT_DRAFT,
  type MoveHintDraft,
  buildMoveStepContent,
  toMoveHintDraft,
} from '../../lib/lesson/moveHintDraft'
import {
  PASS_MOVE,
  addMoveAtPath,
  createDefaultPath,
  createEmptyMoveTree,
  deserializeMoveTree,
  dropToSfenMove,
  positionToSfenMove,
  replayMoveTreeWithPath,
  serializeMoveTree,
  setExplanationAtPath,
  setInstructionAtPath,
  switchBranchAtPath,
  truncatePathToIndex,
} from '../../lib/lesson/moveTreeUtils'
import { lessonPlayPath, previewStepNumber } from '../../lib/lesson/player'
import type { BranchPath, EditorMode, MoveTree } from '../../lib/lesson/types'
import {
  canPromote,
  getDropPositions,
  getPossibleMoves,
  makeDrop,
  makeMove,
  mustPromote,
} from '../../lib/shogi/moveGenerator'
import { EMPTY_BOARD_SFEN, INITIAL_SFEN, boardStateToSfen, parseSfen } from '../../lib/shogi/sfen'
import { createEmptyBoardState } from '../../lib/shogi/sfen'
import type { Piece, PieceType, Player, Position } from '../../lib/shogi/types'
import { HAND_PIECE_TYPES } from '../../lib/shogi/types'

// =============================================================================
// UI用の型定義
// =============================================================================

/** UI用の問題型 */
interface UiProblem {
  id: string
  order: number
  sfen: string
  playerTurn: 'black' | 'white'
  instruction: string
  explanation: string
  moveTree?: MoveTree
  /** ステップの種類 */
  type: LessonStepType
  /** 説明・クイズの下書き（指す問題はなし） */
  lecture?: LectureDraft
  /** 対局の下書き（対局だけ） */
  match?: MatchDraft
  /** 指す問題のヒント（content.hint）の下書き。空ならヒントなし（アプリは答えの駒を光らせる） */
  moveHint?: MoveHintDraft
  /** 新規作成の問題かどうか（APIに未保存） */
  isNew?: boolean
}

function isLectureType(type: LessonStepType): type is LectureStepType {
  return type === 'slide' || type === 'quiz'
}

/** 一覧に出す文 */
function summaryOf(problem: UiProblem): string {
  if (problem.type === 'slide') return problem.lecture?.title ?? ''
  if (problem.type === 'quiz') return problem.lecture?.question ?? ''
  if (problem.type === 'match') return problem.match?.title ?? ''
  return problem.instruction
}

/** レッスンデータ（API取得結果を変換） */
interface LessonData {
  courseTitle: string
  sectionTitle: string
  lessonId: string
  lessonTitle: string
}

/** API問題をUI問題に変換 */
function toUiProblem(apiProblem: ApiProblem): UiProblem {
  const moveTree =
    apiProblem.moveTree && apiProblem.moveTree.length > 0
      ? deserializeMoveTree(apiProblem.moveTree, apiProblem.sfen)
      : undefined
  const type = normalizeLessonStepType(apiProblem.type)
  if (type === 'match') {
    return {
      id: apiProblem.id,
      order: apiProblem.order,
      sfen: apiProblem.sfen,
      playerTurn: apiProblem.playerTurn,
      instruction: '',
      explanation: '',
      type,
      match: toMatchDraft(apiProblem.content),
    }
  }
  if (isLectureType(type)) {
    const content = apiProblem.content as { diagram?: { sfen?: string } } | null
    return {
      id: apiProblem.id,
      order: apiProblem.order,
      // 盤の図の局面を盤の編集に出す（図がなければ問題の sfen）
      sfen: content?.diagram?.sfen ?? apiProblem.sfen,
      playerTurn: apiProblem.playerTurn,
      instruction: '',
      explanation: '',
      type,
      lecture: toLectureDraft(type, apiProblem.content),
    }
  }
  return {
    id: apiProblem.id,
    order: apiProblem.order,
    sfen: apiProblem.sfen,
    playerTurn: apiProblem.playerTurn,
    instruction: apiProblem.instruction ?? '',
    explanation: apiProblem.explanation ?? '',
    moveTree,
    type,
    moveHint: toMoveHintDraft(apiProblem.content),
  }
}

/** 全コースからレッスンを検索 */
function findLessonFromCourses(
  courses: ApiCourse[],
  lessonId: string,
): { lessonData: LessonData; problems: UiProblem[] } | undefined {
  for (const course of courses) {
    for (const section of course.sections) {
      const lesson = section.lessons.find((l) => l.id === lessonId)
      if (lesson) {
        return {
          lessonData: {
            courseTitle: course.title,
            sectionTitle: section.title,
            lessonId: lesson.id,
            lessonTitle: lesson.title,
          },
          problems: lesson.problems.map(toUiProblem),
        }
      }
    }
  }
  return undefined
}
import {
  type DiagramTool,
  EditorHeader,
  EditorPanel,
  LectureDiagramPanel,
  LectureFieldsPanel,
  MatchCheckPanel,
  MatchFieldsPanel,
  MoveTreePanel,
  ProblemListPanel,
  PromotionDialog,
  type SaveStatus,
} from '../../components/lesson'

// =============================================================================
// メインコンポーネント
// =============================================================================

export function ProblemEdit() {
  const { lessonId } = useParams<{ lessonId: string }>()
  // ?step=3 で3番目のステップを開く（「駒塾の中身」ページから）
  const [searchParams] = useSearchParams()
  const initialStepRef = useRef(Number(searchParams.get('step')))

  // データ取得状態
  const [lessonData, setLessonData] = useState<LessonData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // 状態
  const [mode, setMode] = useState<EditorMode>('setup')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [problems, setProblems] = useState<UiProblem[]>([])
  const [deletedProblemIds, setDeletedProblemIds] = useState<string[]>([])
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')
  // 対局を保存のあとで変えたか（「解いて確かめる」は保存したものを指す）
  const [matchEdited, setMatchEdited] = useState(false)

  // 初回データ取得
  useEffect(() => {
    if (!lessonId) {
      setLoading(false)
      return
    }

    const fetchData = async () => {
      try {
        setLoading(true)
        setError(null)
        const courses = await getCourses()
        const result = findLessonFromCourses(courses, lessonId)
        if (result) {
          setLessonData(result.lessonData)
          setProblems(result.problems)
          const initialStep = initialStepRef.current
          if (Number.isInteger(initialStep) && initialStep >= 1 && result.problems.length > 0) {
            setSelectedIndex(Math.min(initialStep, result.problems.length) - 1)
          }
        } else {
          setError('レッスンが見つかりません')
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'データの取得に失敗しました')
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [lessonId])

  // 駒パレット状態（初期配置モード用）
  const [selectedPalettePiece, setSelectedPalettePiece] = useState<PieceType | null>(null)
  const [selectedOwner, setSelectedOwner] = useState<Player>('sente')
  // 初期配置モードで選択中の駒の位置（移動元）
  const [selectedSetupPosition, setSelectedSetupPosition] = useState<Position | null>(null)

  // 手順設定モード用状態
  const [selectedPosition, setSelectedPosition] = useState<Position | null>(null)
  const [selectedHandPiece, setSelectedHandPiece] = useState<PieceType | null>(null)
  const [selectedHandPieceOwner, setSelectedHandPieceOwner] = useState<Player>('sente')
  const [possibleMoves, setPossibleMoves] = useState<Position[]>([])
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Position
    to: Position
    pieceType: PieceType
  } | null>(null)
  // 分岐対応: ツリー全体とパスで状態管理
  const [fullMoveTree, setFullMoveTree] = useState<MoveTree | null>(null)
  const [currentPath, setCurrentPath] = useState<BranchPath[]>([])
  const [currentTurn, setCurrentTurn] = useState<Player>('sente')
  const [selectedNodeIndex, setSelectedNodeIndex] = useState(-1) // -1 = 初期局面

  // 現在選択中の問題
  const selectedProblem = problems[selectedIndex]
  const previewStep = previewStepNumber(problems, selectedIndex)
  const selectedLecture =
    selectedProblem && isLectureType(selectedProblem.type) ? selectedProblem.lecture : undefined

  // 説明・クイズの盤の図: 盤のクリックで何をするか、矢印の始まりに選んだマス
  const [diagramTool, setDiagramTool] = useState<DiagramTool>('pieces')
  const [pendingArrowFrom, setPendingArrowFrom] = useState<Position | null>(null)

  // 初期盤面状態（問題のSFENから）
  // 依存配列を明確にするため、sfenを先に取得
  const selectedSfen = selectedProblem?.sfen
  const initialBoardState = useMemo(() => {
    if (!selectedSfen) return createEmptyBoardState()
    return parseSfen(selectedSfen)
  }, [selectedSfen])

  // 現在のパス上のノード（盤面状態付き）を導出
  const currentPathNodes = useMemo(() => {
    if (!fullMoveTree || currentPath.length === 0) {
      return []
    }
    return replayMoveTreeWithPath(fullMoveTree, currentPath)
  }, [fullMoveTree, currentPath])

  // 手順設定モード用の現在盤面
  const [moveModeBoardState, setMoveModeBoardState] = useState(initialBoardState)

  // モードに応じて使用する盤面を選択
  const boardState = mode === 'moves' ? moveModeBoardState : initialBoardState

  // モード切り替え時は選択状態のみリセット（手順は保持）
  useEffect(() => {
    setSelectedPosition(null)
    setSelectedHandPiece(null)
    setPossibleMoves([])
    setSelectedSetupPosition(null)
  }, [mode])

  // 説明・クイズは手を指さないので、いつも初期配置モード。切り替えたら盤の図の操作も戻す
  const selectedType = selectedProblem?.type
  // biome-ignore lint/correctness/useExhaustiveDependencies: 問題を切り替えたときだけ戻す
  useEffect(() => {
    if (selectedType && selectedType !== 'move') setMode('setup')
    setDiagramTool('pieces')
    setPendingArrowFrom(null)
  }, [selectedIndex, selectedType])

  // 対局の下書きを変える
  const handleMatchChange = useCallback(
    (draft: MatchDraft) => {
      if (!selectedProblem || selectedProblem.type !== 'match') return
      const newProblems = [...problems]
      newProblems[selectedIndex] = { ...selectedProblem, match: draft }
      setProblems(newProblems)
      setMatchEdited(true)
    },
    [selectedProblem, problems, selectedIndex],
  )

  // 対局の確かめに出す中身（局面の手番はあなたの側にそろえる）
  const selectedMatch = useMemo(() => {
    if (selectedProblem?.type !== 'match' || !selectedProblem.match) return null
    const content = buildMatchContent(selectedProblem.match)
    return { content, sfen: withTurn(selectedProblem.sfen, content.playerSide) }
  }, [selectedProblem])

  // 説明・クイズの下書きを変える
  const handleLectureChange = useCallback(
    (draft: LectureDraft) => {
      if (!selectedProblem || !isLectureType(selectedProblem.type)) return
      const newProblems = [...problems]
      newProblems[selectedIndex] = { ...selectedProblem, lecture: draft }
      setProblems(newProblems)
    },
    [problems, selectedIndex, selectedProblem],
  )

  // 盤の図のクリック（強調・矢印）
  const handleDiagramCellClick = useCallback(
    (row: number, col: number) => {
      if (!selectedLecture) return
      const square = positionToSquare({ row, col })
      if (diagramTool === 'strong' || diagramTool === 'soft') {
        handleLectureChange({
          ...selectedLecture,
          highlights: toggleHighlight(selectedLecture.highlights, square, diagramTool),
        })
        return
      }
      if (diagramTool === 'arrow') {
        if (!pendingArrowFrom) {
          setPendingArrowFrom({ row, col })
          return
        }
        const from = positionToSquare(pendingArrowFrom)
        setPendingArrowFrom(null)
        handleLectureChange({
          ...selectedLecture,
          arrows: toggleArrow(selectedLecture.arrows, from, square),
        })
      }
    },
    [selectedLecture, diagramTool, pendingArrowFrom, handleLectureChange],
  )

  // 盤に重ねる図（強調・矢印・範囲）
  const diagramOverlay = useMemo((): DiagramOverlay | null => {
    if (!selectedLecture?.hasDiagram) return null
    const toPos = (square: string) => squareToPosition(square)
    return {
      range: selectedLecture.range,
      highlights: selectedLecture.highlights.flatMap((h) => {
        const pos = toPos(h.square)
        return pos ? [{ pos, tone: h.tone }] : []
      }),
      arrows: selectedLecture.arrows.flatMap((a) => {
        const from = toPos(a.from)
        const to = toPos(a.to)
        return from && to ? [{ from, to }] : []
      }),
      pendingArrowFrom,
    }
  }, [selectedLecture, pendingArrowFrom])

  // 問題切り替え時に盤面と手順を復元
  useEffect(() => {
    // 盤面をリセット
    setMoveModeBoardState(initialBoardState)
    setCurrentTurn('sente')
    setSelectedPosition(null)
    setSelectedHandPiece(null)
    setPossibleMoves([])
    setSelectedNodeIndex(-1)
    setSelectedSetupPosition(null)

    // MoveTreeがあれば復元
    if (selectedProblem?.moveTree && selectedProblem.moveTree.branches.length > 0) {
      setFullMoveTree(selectedProblem.moveTree)
      const defaultPath = createDefaultPath(selectedProblem.moveTree)
      setCurrentPath(defaultPath)

      // パスに沿って手順を再生し、最後の局面を復元
      const restoredNodes = replayMoveTreeWithPath(selectedProblem.moveTree, defaultPath)
      if (restoredNodes.length > 0) {
        const lastNode = restoredNodes[restoredNodes.length - 1]
        setMoveModeBoardState(lastNode.boardState)
        setCurrentTurn(lastNode.isPlayerMove ? 'gote' : 'sente')
        setSelectedNodeIndex(restoredNodes.length - 1)
      }
    } else {
      // 空のツリーを初期化
      const emptyTree = selectedSfen ? createEmptyMoveTree(selectedSfen) : null
      setFullMoveTree(emptyTree)
      setCurrentPath([])
    }
  }, [initialBoardState, selectedProblem?.moveTree, selectedSfen])

  // 指示文変更
  const handleInstructionChange = useCallback(
    (value: string) => {
      if (!selectedProblem) return
      const newProblems = [...problems]
      newProblems[selectedIndex] = { ...selectedProblem, instruction: value }
      setProblems(newProblems)
    },
    [problems, selectedIndex, selectedProblem],
  )

  // ヒント変更
  const handleMoveHintChange = useCallback(
    (patch: Partial<MoveHintDraft>) => {
      if (!selectedProblem) return
      const newProblems = [...problems]
      newProblems[selectedIndex] = {
        ...selectedProblem,
        moveHint: { ...(selectedProblem.moveHint ?? EMPTY_MOVE_HINT_DRAFT), ...patch },
      }
      setProblems(newProblems)
    },
    [problems, selectedIndex, selectedProblem],
  )

  // 解説文変更
  const handleExplanationChange = useCallback(
    (value: string) => {
      if (!selectedProblem) return
      const newProblems = [...problems]
      newProblems[selectedIndex] = { ...selectedProblem, explanation: value }
      setProblems(newProblems)
    },
    [problems, selectedIndex, selectedProblem],
  )

  // 問題選択（選択前に現在のmoveTreeを保存）
  const handleProblemSelect = useCallback(
    (newIndex: number) => {
      if (newIndex === selectedIndex) return

      // 現在の問題にMoveTreeを保存（指す問題だけ）
      if (
        problems[selectedIndex]?.type === 'move' &&
        fullMoveTree &&
        fullMoveTree.branches.length > 0
      ) {
        const newProblems = [...problems]
        newProblems[selectedIndex] = { ...problems[selectedIndex], moveTree: fullMoveTree }
        setProblems(newProblems)
      }

      setSelectedIndex(newIndex)
    },
    [selectedIndex, fullMoveTree, problems],
  )

  // 問題（ステップ）追加
  const handleAddProblem = useCallback(
    (type: LessonStepType = 'move') => {
      // 選択中の問題の手順を保存してから足す
      const current = problems.map((p, i) =>
        i === selectedIndex && p.type === 'move' && fullMoveTree && fullMoveTree.branches.length > 0
          ? { ...p, moveTree: fullMoveTree }
          : p,
      )
      const newProblem: UiProblem = {
        id: `new-${Date.now()}`,
        order: problems.length + 1,
        sfen: EMPTY_BOARD_SFEN,
        playerTurn: 'black',
        instruction: '',
        explanation: '',
        type,
        ...(isLectureType(type) && { lecture: createEmptyDraft(type) }),
        ...(type === 'match' && { match: createEmptyMatchDraft() }),
        isNew: true,
      }
      setProblems([...current, newProblem])
      setSelectedIndex(problems.length)
    },
    [problems, selectedIndex, fullMoveTree],
  )

  // 問題削除
  const handleDeleteProblem = useCallback(
    (index: number) => {
      if (problems.length <= 1) return
      const problemToDelete = problems[index]
      // 新規作成でない問題は削除対象として追跡
      if (!problemToDelete.isNew) {
        setDeletedProblemIds((prev) => [...prev, problemToDelete.id])
      }
      const newProblems = problems.filter((_, i) => i !== index)
      setProblems(newProblems)
      if (selectedIndex >= newProblems.length) {
        setSelectedIndex(newProblems.length - 1)
      }
    },
    [problems, selectedIndex],
  )

  // 問題並び替え
  const handleMoveUp = useCallback(
    (index: number) => {
      if (index <= 0) return
      const newProblems = [...problems]
      ;[newProblems[index - 1], newProblems[index]] = [newProblems[index], newProblems[index - 1]]
      setProblems(newProblems)
      setSelectedIndex(index - 1)
    },
    [problems],
  )

  const handleMoveDown = useCallback(
    (index: number) => {
      if (index >= problems.length - 1) return
      const newProblems = [...problems]
      ;[newProblems[index], newProblems[index + 1]] = [newProblems[index + 1], newProblems[index]]
      setProblems(newProblems)
      setSelectedIndex(index + 1)
    },
    [problems],
  )

  // 保存
  const handleSave = useCallback(async () => {
    if (!lessonId) return

    setSaveStatus('saving')
    try {
      // 現在の問題にMoveTreeを反映（指す問題だけ）
      const updatedProblems = problems.map((p, i) => {
        if (i === selectedIndex && p.type === 'move' && fullMoveTree) {
          return { ...p, moveTree: fullMoveTree }
        }
        return p
      })

      // 送る中身を作り、説明・クイズは先に検査する（1つでも正しくなければ何も保存しない）
      const payloads = updatedProblems.map((problem) => {
        if (problem.type === 'match') {
          // 対局: 局面の手番をあなたの側にそろえ、形の検査のあとで局面とお手本を確かめる
          const content = buildMatchContent(problem.match ?? createEmptyMatchDraft())
          const sfen = withTurn(problem.sfen, content.playerSide)
          const shapeErrors = validateLessonStepContent('match', content)
          const ruleErrors =
            shapeErrors.length === 0
              ? checkMatch(sfen, content)
                  .filter((item) => item.level === 'error')
                  .map((item) => `${item.label}: ${item.detail}`)
              : []
          return {
            problem,
            data: {
              sfen,
              playerTurn: matchSideToPlayerTurn(content.playerSide),
              // 古いアプリは知らない種類を「指す」として読み、手順がないのでとばす
              moveTree: [],
              instruction: '',
              explanation: '',
              type: 'match' as const,
              content,
            },
            errors: [...shapeErrors, ...ruleErrors],
          }
        }
        if (isLectureType(problem.type)) {
          const content = buildLectureContent(
            problem.type,
            problem.lecture ?? createEmptyDraft(problem.type),
            problem.sfen,
          )
          return {
            problem,
            data: {
              sfen: problem.sfen,
              playerTurn: problem.playerTurn,
              moveTree: [],
              instruction: '',
              explanation: '',
              type: problem.type,
              content,
            },
            errors: validateLessonStepContent(problem.type, content),
          }
        }
        // ヒント（文と見る場所）。どちらも空なら null
        const content = buildMoveStepContent(problem.moveHint ?? EMPTY_MOVE_HINT_DRAFT)
        return {
          problem,
          data: {
            sfen: problem.sfen,
            playerTurn: problem.playerTurn,
            moveTree: problem.moveTree ? serializeMoveTree(problem.moveTree) : [],
            instruction: problem.instruction,
            explanation: problem.explanation,
            type: 'move' as const,
            content,
          },
          errors: validateLessonStepContent('move', content),
        }
      })
      const invalid = payloads.flatMap(({ errors }, i) =>
        errors.map((e) => `ステップ${i + 1}: ${e}`),
      )
      if (invalid.length > 0) {
        setSaveStatus('error')
        alert(`保存できません:\n${invalid.join('\n')}`)
        setTimeout(() => setSaveStatus('idle'), 3000)
        return
      }

      // 削除対象の問題をAPI経由で削除
      for (const id of deletedProblemIds) {
        await apiDeleteProblem(id)
      }

      // 各問題をAPIで保存
      const savedProblems: UiProblem[] = []
      for (const { problem, data } of payloads) {
        if (problem.isNew) {
          // 新規作成
          const created = await apiCreateProblem({ ...data, lessonId })
          savedProblems.push(toUiProblem(created))
        } else {
          // 更新
          const updated = await apiUpdateProblem(problem.id, data)
          savedProblems.push(toUiProblem(updated))
        }
      }

      // 並び順を更新
      const orderedIds = savedProblems.map((p) => p.id)
      await apiReorderProblems(lessonId, orderedIds)

      // 保存結果を反映
      setProblems(savedProblems)
      setDeletedProblemIds([]) // 削除リストをクリア
      setMatchEdited(false)

      setSaveStatus('saved')
      setTimeout(() => setSaveStatus('idle'), 3000)
    } catch (err) {
      console.error('Failed to save problems:', err)
      setSaveStatus('error')
      alert(`保存に失敗しました: ${err instanceof Error ? err.message : '不明なエラー'}`)
      setTimeout(() => setSaveStatus('idle'), 3000)
    }
  }, [lessonId, problems, selectedIndex, fullMoveTree, deletedProblemIds])

  // 駒パレット選択
  const handlePaletteSelect = useCallback((piece: PieceType | null, owner: Player) => {
    setSelectedPalettePiece(piece)
    setSelectedOwner(owner)
    // パレットから駒を選択したら、盤上の選択をクリア
    setSelectedSetupPosition(null)
  }, [])

  // 盤面のSFENを更新するヘルパー
  const updateBoardSfen = useCallback(
    (newBoard: (Piece | null)[][]) => {
      if (!selectedProblem) return
      const currentBoard = parseSfen(selectedProblem.sfen)
      const newBoardState = { ...currentBoard, board: newBoard }
      const newSfen = boardStateToSfen(newBoardState)
      const newProblems = [...problems]
      newProblems[selectedIndex] = { ...selectedProblem, sfen: newSfen }
      setProblems(newProblems)
    },
    [selectedProblem, problems, selectedIndex],
  )

  // 盤面セルクリック（初期配置モード）
  const handleSetupCellClick = useCallback(
    (row: number, col: number) => {
      if (!selectedProblem) {
        handleAddProblem()
        return
      }

      const currentBoard = parseSfen(selectedProblem.sfen)
      const newBoard = currentBoard.board.map((r) => [...r])
      const currentCell = newBoard[row][col]

      // Case 1: パレット駒選択中
      if (selectedPalettePiece) {
        if (currentCell) {
          // 既存駒クリック → パレット解除して盤上駒を選択
          setSelectedPalettePiece(null)
          setSelectedSetupPosition({ row, col })
        } else {
          // 空セルクリック → 駒を配置
          newBoard[row][col] = { type: selectedPalettePiece, owner: selectedOwner }
          setSelectedSetupPosition(null)
          updateBoardSfen(newBoard)
        }
        return
      }

      // Case 2: 盤上駒選択中
      if (selectedSetupPosition) {
        const isSamePos = selectedSetupPosition.row === row && selectedSetupPosition.col === col
        if (isSamePos) {
          // 同じ位置 → 駒を削除
          newBoard[row][col] = null
        } else {
          // 別の位置 → 駒を移動
          const piece = newBoard[selectedSetupPosition.row][selectedSetupPosition.col]
          if (piece) {
            newBoard[selectedSetupPosition.row][selectedSetupPosition.col] = null
            newBoard[row][col] = piece
          }
        }
        setSelectedSetupPosition(null)
        updateBoardSfen(newBoard)
        return
      }

      // Case 3: 何も選択されていない
      if (currentCell) {
        // 駒クリック → 選択
        setSelectedSetupPosition({ row, col })
      }
      // 空セルクリック → 何もしない
    },
    [
      selectedProblem,
      selectedPalettePiece,
      selectedOwner,
      selectedSetupPosition,
      handleAddProblem,
      updateBoardSfen,
    ],
  )

  // 手をツリーに追加する共通処理（分岐対応版）
  const addMoveToTreeNew = useCallback(
    (
      sfenMove: string,
      newBoardState: import('../../lib/shogi/types').BoardState,
      isPlayerMove: boolean,
    ) => {
      if (!fullMoveTree || !selectedSfen) return

      // 現在のパスを選択ノードまで切り詰める
      const truncatedPath =
        selectedNodeIndex >= 0 ? truncatePathToIndex(currentPath, selectedNodeIndex) : []

      // 新しい手を追加
      const { tree: newTree, path: newPath } = addMoveAtPath(
        fullMoveTree,
        truncatedPath,
        sfenMove,
        isPlayerMove,
      )

      // 状態を更新
      setFullMoveTree(newTree)
      setCurrentPath(newPath)
      setSelectedNodeIndex(newPath.length - 1)
      setMoveModeBoardState(newBoardState)
      setCurrentTurn((prev) => (prev === 'sente' ? 'gote' : 'sente'))
      setSelectedPosition(null)
      setSelectedHandPiece(null)
      setPossibleMoves([])
    },
    [fullMoveTree, currentPath, selectedNodeIndex, selectedSfen],
  )

  // 手を実行（盤上の移動）
  const executeMove = useCallback(
    (from: Position, to: Position, promote: boolean) => {
      const newBoardState = makeMove(moveModeBoardState, from, to, promote)
      if (!newBoardState) return

      const sfenMove = positionToSfenMove(from, to, promote)
      const isPlayerMove = currentTurn === 'sente'
      addMoveToTreeNew(sfenMove, newBoardState, isPlayerMove)
    },
    [currentTurn, moveModeBoardState, addMoveToTreeNew],
  )

  // 駒を打つ
  const executeDrop = useCallback(
    (pieceType: PieceType, to: Position) => {
      // 手番に基づいて駒を打つ（selectedHandPieceOwnerではなくcurrentTurnを使用）
      const newBoardState = makeDrop(moveModeBoardState, pieceType, to, currentTurn)
      if (!newBoardState) return

      const sfenMove = dropToSfenMove(pieceType, to)
      const isPlayerMove = currentTurn === 'sente'
      addMoveToTreeNew(sfenMove, newBoardState, isPlayerMove)
    },
    [currentTurn, moveModeBoardState, addMoveToTreeNew],
  )

  // 盤面セルクリック（手順設定モード）
  const handleMovesCellClick = useCallback(
    (row: number, col: number) => {
      const clickedPos = { row, col }
      const piece = boardState.board[row][col]

      // 持ち駒が選択されていて、打てる位置の場合
      if (selectedHandPiece && possibleMoves.some((m) => m.row === row && m.col === col)) {
        executeDrop(selectedHandPiece, clickedPos)
        return
      }

      // 移動先が選択されている場合
      if (selectedPosition && possibleMoves.some((m) => m.row === row && m.col === col)) {
        const fromPiece = boardState.board[selectedPosition.row][selectedPosition.col]
        if (!fromPiece) return

        // 成り判定
        if (canPromote(fromPiece.type, selectedPosition, clickedPos, currentTurn)) {
          if (mustPromote(fromPiece.type, clickedPos, currentTurn)) {
            // 強制成り
            executeMove(selectedPosition, clickedPos, true)
          } else {
            // 成り選択ダイアログ表示
            setPendingPromotion({
              from: selectedPosition,
              to: clickedPos,
              pieceType: fromPiece.type,
            })
          }
        } else {
          // 成れない
          executeMove(selectedPosition, clickedPos, false)
        }
        return
      }

      // 自分の駒をクリックした場合：選択して合法手を表示
      if (piece && piece.owner === currentTurn) {
        const moves = getPossibleMoves(boardState.board, clickedPos, piece)
        setSelectedPosition(clickedPos)
        setSelectedHandPiece(null)
        setPossibleMoves(moves)
        return
      }

      // それ以外：選択解除
      setSelectedPosition(null)
      setSelectedHandPiece(null)
      setPossibleMoves([])
    },
    [
      boardState,
      selectedPosition,
      selectedHandPiece,
      possibleMoves,
      currentTurn,
      executeMove,
      executeDrop,
    ],
  )

  // 成り選択
  const handlePromotionChoice = useCallback(
    (promote: boolean) => {
      if (!pendingPromotion) return
      executeMove(pendingPromotion.from, pendingPromotion.to, promote)
      setPendingPromotion(null)
    },
    [pendingPromotion, executeMove],
  )

  // 手順クリア
  const handleMoveTreeClear = useCallback(() => {
    setMoveModeBoardState(initialBoardState)
    // ツリーをリセット（空のツリーに戻す）
    if (selectedSfen) {
      setFullMoveTree(createEmptyMoveTree(selectedSfen))
    }
    setCurrentPath([])
    setCurrentTurn('sente')
    setSelectedPosition(null)
    setSelectedHandPiece(null)
    setPossibleMoves([])
    setSelectedNodeIndex(-1)
  }, [initialBoardState, selectedSfen])

  // ノードクリック（局面を復元）
  const handleNodeClick = useCallback(
    (index: number) => {
      if (index === -1) {
        // 初期局面に戻る
        setMoveModeBoardState(initialBoardState)
        setCurrentTurn('sente')
      } else {
        // 指定されたノードの局面を復元
        const node = currentPathNodes[index]
        if (node) {
          setMoveModeBoardState(node.boardState)
          // 次の手番はこの手を指したプレイヤーの相手
          setCurrentTurn(node.isPlayerMove ? 'gote' : 'sente')
        }
      }
      setSelectedNodeIndex(index)
      setSelectedPosition(null)
      setSelectedHandPiece(null)
      setPossibleMoves([])
    },
    [initialBoardState, currentPathNodes],
  )

  // 分岐切り替え
  const handleBranchSwitch = useCallback(
    (nodeIndex: number, newBranchIndex: number) => {
      if (!fullMoveTree) return

      // 新しいパスを生成
      const newPath = switchBranchAtPath(fullMoveTree, currentPath, nodeIndex, newBranchIndex)
      setCurrentPath(newPath)

      // パスに沿って手順を再生し、最後の局面を復元
      const newNodes = replayMoveTreeWithPath(fullMoveTree, newPath)
      if (newNodes.length > 0) {
        const lastNode = newNodes[newNodes.length - 1]
        setMoveModeBoardState(lastNode.boardState)
        setCurrentTurn(lastNode.isPlayerMove ? 'gote' : 'sente')
        setSelectedNodeIndex(newNodes.length - 1)
      } else {
        setMoveModeBoardState(initialBoardState)
        setCurrentTurn('sente')
        setSelectedNodeIndex(-1)
      }

      setSelectedPosition(null)
      setSelectedHandPiece(null)
      setPossibleMoves([])
    },
    [fullMoveTree, currentPath, initialBoardState],
  )

  // 相手はパス（自分が続けて指す）。相手の手番のときだけ使える
  const handleOpponentPass = useCallback(() => {
    if (currentTurn !== 'gote') return
    addMoveToTreeNew(PASS_MOVE, { ...moveModeBoardState, turn: 'sente' }, false)
  }, [currentTurn, moveModeBoardState, addMoveToTreeNew])

  // 手ごとの指示文（自分の手を選んでいるとき）
  const handleStepInstructionChange = useCallback(
    (nodeIndex: number, value: string) => {
      if (!fullMoveTree) return
      setFullMoveTree(setInstructionAtPath(fullMoveTree, currentPath, nodeIndex, value))
    },
    [fullMoveTree, currentPath],
  )

  // この正解だけの解説（自分の手を選んでいるとき）
  const handleStepExplanationChange = useCallback(
    (nodeIndex: number, value: string) => {
      if (!fullMoveTree) return
      setFullMoveTree(setExplanationAtPath(fullMoveTree, currentPath, nodeIndex, value))
    },
    [fullMoveTree, currentPath],
  )

  // 持ち駒クリック（手順設定モード：駒を打つために選択）
  const handleMovesHandPieceClick = useCallback(
    (pieceType: PieceType, owner: Player) => {
      // 手番のプレイヤーでなければ無視
      if (owner !== currentTurn) return

      // 既に選択中の駒を再クリックした場合は解除
      if (selectedHandPiece === pieceType && selectedHandPieceOwner === owner) {
        setSelectedHandPiece(null)
        setPossibleMoves([])
        return
      }

      // 持ち駒を持っているか確認
      const handPieces = boardState.capturedPieces[owner]
      if (!handPieces[pieceType] || handPieces[pieceType] === 0) return

      // 打てる場所を計算
      const dropPositions = getDropPositions(boardState.board, pieceType, owner)

      setSelectedPosition(null)
      setSelectedHandPiece(pieceType)
      setSelectedHandPieceOwner(owner)
      setPossibleMoves(dropPositions)
    },
    [selectedHandPiece, selectedHandPieceOwner, boardState, currentTurn],
  )

  // 先手持ち駒クリック
  const handleSenteHandPieceClick = useCallback(
    (pieceType: PieceType) => {
      handleMovesHandPieceClick(pieceType, 'sente')
    },
    [handleMovesHandPieceClick],
  )

  // 後手持ち駒クリック
  const handleGoteHandPieceClick = useCallback(
    (pieceType: PieceType) => {
      handleMovesHandPieceClick(pieceType, 'gote')
    },
    [handleMovesHandPieceClick],
  )

  // 統合クリックハンドラ
  const handleCellClick = useCallback(
    (row: number, col: number) => {
      if (selectedLecture?.hasDiagram && diagramTool !== 'pieces') {
        handleDiagramCellClick(row, col)
        return
      }
      if (mode === 'setup') {
        handleSetupCellClick(row, col)
      } else {
        handleMovesCellClick(row, col)
      }
    },
    [
      mode,
      handleSetupCellClick,
      handleMovesCellClick,
      selectedLecture,
      diagramTool,
      handleDiagramCellClick,
    ],
  )

  // 問題のSFENを更新して選択状態をクリアするヘルパー
  const updateProblemSfenAndClearSelection = useCallback(
    (newSfen: string) => {
      if (!selectedProblem) return
      const newProblems = [...problems]
      newProblems[selectedIndex] = { ...selectedProblem, sfen: newSfen }
      setProblems(newProblems)
      setSelectedPalettePiece(null)
      setSelectedSetupPosition(null)
    },
    [selectedProblem, problems, selectedIndex],
  )

  // 盤面リセット
  const handleBoardReset = useCallback(() => {
    updateProblemSfenAndClearSelection(EMPTY_BOARD_SFEN)
  }, [updateProblemSfenAndClearSelection])

  // 初期配置設定（平手）
  const handleSetInitialPosition = useCallback(() => {
    updateProblemSfenAndClearSelection(INITIAL_SFEN)
  }, [updateProblemSfenAndClearSelection])

  // 駒台クリック（持ち駒追加）
  const handleStandClick = useCallback(
    (player: Player) => {
      if (mode !== 'setup' || !selectedProblem || !selectedPalettePiece) return

      // 成駒は持ち駒にできない
      if (!HAND_PIECE_TYPES.includes(selectedPalettePiece)) return

      const currentBoard = parseSfen(selectedProblem.sfen)
      const newCapturedPieces = {
        sente: { ...currentBoard.capturedPieces.sente },
        gote: { ...currentBoard.capturedPieces.gote },
      }

      // 持ち駒を追加
      const currentCount = newCapturedPieces[player][selectedPalettePiece] ?? 0
      newCapturedPieces[player][selectedPalettePiece] = currentCount + 1

      const newBoardState = {
        ...currentBoard,
        capturedPieces: newCapturedPieces,
      }
      const newSfen = boardStateToSfen(newBoardState)

      const newProblems = [...problems]
      newProblems[selectedIndex] = { ...selectedProblem, sfen: newSfen }
      setProblems(newProblems)
    },
    [mode, selectedProblem, selectedPalettePiece, problems, selectedIndex],
  )

  const handleSenteStandClick = useCallback(() => handleStandClick('sente'), [handleStandClick])
  const handleGoteStandClick = useCallback(() => handleStandClick('gote'), [handleStandClick])

  // 持ち駒クリック（削除）
  const handleHandPieceClick = useCallback(
    (pieceType: PieceType) => {
      if (mode !== 'setup' || !selectedProblem) return

      const currentBoard = parseSfen(selectedProblem.sfen)
      const newCapturedPieces = {
        sente: { ...currentBoard.capturedPieces.sente },
        gote: { ...currentBoard.capturedPieces.gote },
      }

      // 先手の持ち駒から削除を試みる（先手駒台がクリック可能なので）
      const senteCount = newCapturedPieces.sente[pieceType] ?? 0
      if (senteCount > 0) {
        if (senteCount === 1) {
          delete newCapturedPieces.sente[pieceType]
        } else {
          newCapturedPieces.sente[pieceType] = senteCount - 1
        }

        const newBoardState = {
          ...currentBoard,
          capturedPieces: newCapturedPieces,
        }
        const newSfen = boardStateToSfen(newBoardState)

        const newProblems = [...problems]
        newProblems[selectedIndex] = { ...selectedProblem, sfen: newSfen }
        setProblems(newProblems)
      }
    },
    [mode, selectedProblem, problems, selectedIndex],
  )

  // ローディング中
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full mx-auto mb-4" />
          <p className="text-slate-500">読み込み中...</p>
        </div>
      </div>
    )
  }

  // エラーまたはレッスンが見つからない場合
  if (error || !lessonData) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <p className="text-slate-500 mb-4">{error || 'レッスンが見つかりません'}</p>
          <Link to="/lessons" className="text-primary hover:text-primary-dark">
            レッスン一覧に戻る
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col bg-slate-50">
      {/* ヘッダー */}
      <EditorHeader
        lessonTitle={lessonData.lessonTitle}
        breadcrumb={`${lessonData.courseTitle} / ${lessonData.sectionTitle}`}
        onSave={handleSave}
        saveStatus={saveStatus}
        previewPath={
          lessonId && previewStep !== null ? lessonPlayPath(lessonId, previewStep) : null
        }
      />

      {/* メインコンテンツ（3パネル） */}
      <div className="flex-1 flex overflow-hidden">
        {/* 左パネル: 問題リスト（狭め） */}
        <div className="w-[200px] flex-shrink-0 bg-white border-r border-slate-200">
          <ProblemListPanel
            problems={problems.map((p) => ({ id: p.id, type: p.type, summary: summaryOf(p) }))}
            selectedIndex={selectedIndex}
            onSelect={handleProblemSelect}
            onAdd={handleAddProblem}
            onDelete={handleDeleteProblem}
            onMoveUp={handleMoveUp}
            onMoveDown={handleMoveDown}
          />
        </div>

        {/* 中央パネル: 盤面エディタ（広め） */}
        <div className="flex-1 p-4 overflow-auto bg-slate-50">
          <div className="max-w-2xl mx-auto space-y-3">
            {/* 編集パネル（モード + 駒パレット統合） */}
            <EditorPanel
              mode={mode}
              onModeChange={setMode}
              selectedPiece={selectedPalettePiece}
              selectedOwner={selectedOwner}
              onPieceSelect={handlePaletteSelect}
              onReset={handleBoardReset}
              onSetInitialPosition={handleSetInitialPosition}
              hideMovesMode={!!selectedLecture || selectedProblem?.type === 'match'}
            />

            {/* 将棋盤 */}
            <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
              <div className="flex justify-center">
                <ShogiBoardWithStands
                  boardState={boardState}
                  perspective="sente"
                  cellSize={40}
                  onCellClick={handleCellClick}
                  onSenteStandClick={mode === 'setup' ? handleSenteStandClick : undefined}
                  onGoteStandClick={mode === 'setup' ? handleGoteStandClick : undefined}
                  onHandPieceClick={mode === 'setup' ? handleHandPieceClick : undefined}
                  onSenteHandPieceClick={mode === 'moves' ? handleSenteHandPieceClick : undefined}
                  onGoteHandPieceClick={mode === 'moves' ? handleGoteHandPieceClick : undefined}
                  selectedPosition={mode === 'moves' ? selectedPosition : selectedSetupPosition}
                  selectedHandPiece={
                    mode === 'moves' && selectedHandPieceOwner === 'sente'
                      ? selectedHandPiece
                      : undefined
                  }
                  selectedGoteHandPiece={
                    mode === 'moves' && selectedHandPieceOwner === 'gote'
                      ? selectedHandPiece
                      : undefined
                  }
                  possibleMoves={mode === 'moves' ? possibleMoves : undefined}
                  diagramOverlay={diagramOverlay}
                />
              </div>
            </div>

            {selectedProblem?.type === 'match' && selectedProblem.match ? (
              <MatchFieldsPanel draft={selectedProblem.match} onChange={handleMatchChange} />
            ) : selectedProblem && selectedLecture && isLectureType(selectedProblem.type) ? (
              <LectureFieldsPanel
                type={selectedProblem.type}
                draft={selectedLecture}
                onChange={handleLectureChange}
              />
            ) : (
              <>
                {/* 指示文 */}
                <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
                  <label className="block text-sm font-medium text-slate-700 mb-2">指示文</label>
                  <input
                    type="text"
                    value={selectedProblem?.instruction ?? ''}
                    onChange={(e) => handleInstructionChange(e.target.value)}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                    placeholder="歩を前に進めてにゃ！"
                  />
                </div>

                {/* ヒント（ヒントのボタンで駒猫が言う文と、光らせるマス） */}
                <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
                  <label
                    htmlFor="move-hint-text"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    ヒント（ヒントのボタンで駒猫が言う）
                  </label>
                  <p className="text-xs text-slate-400 mb-2">
                    書くと、ヒントのボタンで答えの駒は光らせず、この文と見る場所を出す（1手目だけ。2手目からは答えの駒を光らせる）。空欄なら答えの駒を光らせる
                  </p>
                  <textarea
                    id="move-hint-text"
                    value={selectedProblem?.moveHint?.text ?? ''}
                    onChange={(e) => handleMoveHintChange({ text: e.target.value })}
                    rows={2}
                    maxLength={LESSON_STEP_LIMITS.moveHintText}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors resize-y"
                    placeholder="答えは言わず、見る場所と考え方を言うにゃ（空欄なら答えの駒を光らせる）"
                  />
                  <div className="mt-1 text-right text-xs text-slate-400">
                    {(selectedProblem?.moveHint?.text ?? '').length} /{' '}
                    {LESSON_STEP_LIMITS.moveHintText}
                  </div>
                  <label
                    htmlFor="move-hint-squares"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    見る場所（光らせるマス。SFEN のマスを空白で区切る。例: 5a 4b）
                  </label>
                  <input
                    id="move-hint-squares"
                    type="text"
                    value={selectedProblem?.moveHint?.squares ?? ''}
                    onChange={(e) => handleMoveHintChange({ squares: e.target.value })}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                    placeholder="（なし）"
                  />
                </div>

                {/* 解説文（正解後に表示） */}
                <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    解説（正解後に表示）
                  </label>
                  <textarea
                    value={selectedProblem?.explanation ?? ''}
                    onChange={(e) => handleExplanationChange(e.target.value)}
                    rows={3}
                    maxLength={2000}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors resize-y"
                    placeholder="この問題のポイントを解説するにゃ！（空欄の場合は表示されません）"
                  />
                </div>
              </>
            )}

            {/* SFEN表示（折りたたみ可） */}
            <details className="text-xs bg-white rounded-lg p-3 border border-slate-200">
              <summary className="text-slate-500 cursor-pointer hover:text-slate-700">
                SFEN（デバッグ用）
              </summary>
              <code className="block mt-2 p-2 bg-slate-100 rounded text-slate-600 break-all">
                {selectedProblem?.sfen ?? '(なし)'}
              </code>
            </details>
          </div>
        </div>

        {/* 右パネル: 手順ツリー（説明・クイズは盤の図の設定） */}
        <div className="w-[260px] flex-shrink-0 bg-white border-l border-slate-200">
          {selectedMatch ? (
            <MatchCheckPanel
              sfen={selectedMatch.sfen}
              content={selectedMatch.content}
              playPath={
                lessonId && previewStep !== null && !selectedProblem?.isNew
                  ? lessonPlayPath(lessonId, previewStep)
                  : null
              }
              dirty={matchEdited}
            />
          ) : selectedLecture ? (
            <LectureDiagramPanel
              draft={selectedLecture}
              onChange={handleLectureChange}
              tool={diagramTool}
              onToolChange={(tool) => {
                setDiagramTool(tool)
                setPendingArrowFrom(null)
              }}
            />
          ) : (
            <MoveTreePanel
              nodes={currentPathNodes}
              currentTurn={currentTurn}
              selectedNodeIndex={selectedNodeIndex}
              onNodeClick={handleNodeClick}
              onClear={handleMoveTreeClear}
              fullMoveTree={fullMoveTree}
              currentPath={currentPath}
              onBranchSwitch={handleBranchSwitch}
              onOpponentPass={
                mode === 'moves' && currentTurn === 'gote' ? handleOpponentPass : undefined
              }
              onStepInstructionChange={handleStepInstructionChange}
              onStepExplanationChange={handleStepExplanationChange}
            />
          )}
        </div>
      </div>

      {/* 成り確認ダイアログ */}
      {pendingPromotion && (
        <PromotionDialog pieceType={pendingPromotion.pieceType} onChoice={handlePromotionChoice} />
      )}
    </div>
  )
}
