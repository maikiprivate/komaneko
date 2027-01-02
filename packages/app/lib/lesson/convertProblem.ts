/**
 * API の問題データを、レッスン画面（useLessonGame）の形に変換する
 *
 * moveTree の各手は SFEN の文字列か { move, instruction? }。相手の手番には "pass" も書ける。
 * 詳細: docs/designs/lesson-multimove.md
 *
 * 説明（slide）・クイズ（quiz）のステップは、中身（content）をそのまま渡す（盤は指さない）。
 * 詳細: docs/designs/lesson-lecture-steps.md
 *
 * 対局（match）のステップは、中身と局面（sfen）を渡す。中身が正しくなければ、ほかと同じく黙ってとばす。
 * 詳細: docs/designs/lesson-match.md
 */

import {
  type MatchStepContent,
  type QuizStepContent,
  type SlideStepContent,
  isPassMove,
  moveStepHint,
  normalizeLessonStepType,
  normalizeMoveTree,
  validateLessonStepContent,
} from '@komaneko/shared'

import type { SequenceMove, SequenceProblem, SequenceStep } from '../../mocks/lessonData'
import type { ProblemData } from '../api/lessonTypes'
import { SFEN_TO_PIECE } from '../shogi/types'

/** 開発中だけ警告を出す（テストでは __DEV__ がない） */
function warn(message: string): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn(message)
  }
}

/**
 * SFEN形式の手を SequenceMove に変換
 *
 * 移動の例:
 *   "5e5d" → { type: 'move', from: {row: 4, col: 4}, to: {row: 3, col: 4} }
 *   "5c5b+" → { type: 'move', from: {row: 2, col: 4}, to: {row: 1, col: 4}, promote: true }
 *
 * 駒打ちの例:
 *   "P*5e" → { type: 'drop', to: {row: 4, col: 4}, piece: 'fu' }
 *   "G*3c" → { type: 'drop', to: {row: 2, col: 6}, piece: 'kin' }
 */
export function parseSfenMove(move: string): SequenceMove | null {
  if (!move || move.length < 4) return null

  // 駒打ち判定: "X*YZ" 形式 (例: "P*5e")
  if (move[1] === '*') {
    const pieceChar = move[0].toUpperCase()
    const pieceType = SFEN_TO_PIECE[pieceChar]
    if (!pieceType) return null

    const toCol = 9 - Number.parseInt(move[2], 10)
    const toRow = move.charCodeAt(3) - 'a'.charCodeAt(0)

    // 範囲チェック
    if (toCol < 0 || toCol > 8 || toRow < 0 || toRow > 8 || Number.isNaN(toCol)) {
      return null
    }

    return { type: 'drop', to: { row: toRow, col: toCol }, piece: pieceType }
  }

  // 通常移動: "XaYb" または "XaYb+" 形式
  const promote = move.endsWith('+')
  const cleanMove = promote ? move.slice(0, -1) : move

  // SFEN列: 1-9 (9が左端、1が右端) → col: 0-8 (0が右端相当)
  // SFEN行: a-i (aが上端) → row: 0-8
  const fromCol = 9 - Number.parseInt(cleanMove[0], 10)
  const fromRow = cleanMove.charCodeAt(1) - 'a'.charCodeAt(0)
  const toCol = 9 - Number.parseInt(cleanMove[2], 10)
  const toRow = cleanMove.charCodeAt(3) - 'a'.charCodeAt(0)

  // 範囲チェック（列・行ともに0-8の範囲内）
  if (
    Number.isNaN(fromCol) ||
    Number.isNaN(toCol) ||
    fromCol < 0 ||
    fromCol > 8 ||
    toCol < 0 ||
    toCol > 8 ||
    fromRow < 0 ||
    fromRow > 8 ||
    toRow < 0 ||
    toRow > 8
  ) {
    return null
  }

  return {
    type: 'move',
    from: { row: fromRow, col: fromCol },
    to: { row: toRow, col: toCol },
    ...(promote && { promote: true }),
  }
}

/**
 * 1パスを SequenceStep[] に変換
 *
 * 読めない手・置けない場所の pass が1つでもあれば null（手番がずれるため、パスごと捨てる）。
 */
function convertPath(
  path: ReturnType<typeof normalizeMoveTree>[number],
  problemId: string,
  pathIndex: number,
): SequenceStep[] | null {
  const steps: SequenceStep[] = []
  for (let i = 0; i < path.length; i++) {
    const { move, instruction, explanation } = path[i]
    const isPlayer = i % 2 === 0

    if (isPassMove(move)) {
      if (isPlayer || i === path.length - 1) {
        warn(
          `[convertProblem] pass の位置が不正です: problem ${problemId}, path ${pathIndex}, move ${i}`,
        )
        return null
      }
      steps.push({ type: 'pass' })
      continue
    }

    const parsed = parseSfenMove(move)
    if (!parsed) {
      warn(
        `[convertProblem] 手を読めません "${move}": problem ${problemId}, path ${pathIndex}, move ${i}`,
      )
      return null
    }
    // 指示文・正解ごとの解説は自分の手番だけ
    steps.push(
      isPlayer
        ? {
            ...parsed,
            ...(instruction && { instruction }),
            ...(explanation && { explanation }),
          }
        : parsed,
    )
  }
  return steps
}

/**
 * API の ProblemData を useLessonGame が期待する SequenceProblem 形式に変換
 *
 * 各バリエーションは [自分の手, 相手の手, 自分の手, ...] のシーケンス。
 * 正解の手順が1つもなければ null。
 */
export function convertApiProblemToSequenceProblem(problem: ProblemData): SequenceProblem | null {
  const kind = normalizeLessonStepType(problem.type)
  if (kind !== 'move') {
    return convertLectureStep(problem, kind)
  }

  const paths = normalizeMoveTree(problem.moveTree)

  const correctSequences = paths
    .map((path, pathIndex) => convertPath(path, problem.id, pathIndex))
    .filter((steps): steps is SequenceStep[] => steps !== null && steps.length > 0)

  if (correctSequences.length === 0) {
    warn(`[convertProblem] 正解の手順がありません: problem ${problem.id}`)
    return null
  }

  const hint = moveStepHint(problem.content)
  return {
    id: problem.id,
    sfen: problem.sfen,
    instruction: problem.instruction || '',
    correctSequences,
    explanation: problem.explanation || '',
    ...(hint && { hint }),
  }
}

/** 盤の図のない説明・クイズの盤（使わないが、盤の状態を空にしておく） */
const EMPTY_SFEN = '9/9/9/9/9/9/9/9/9 b - 1'

/**
 * 説明・クイズのステップを変換する。中身が正しくなければ null（そのステップは出さない）
 */
function convertLectureStep(
  problem: ProblemData,
  kind: 'slide' | 'quiz' | 'match',
): SequenceProblem | null {
  const errors = validateLessonStepContent(kind, problem.content)
  if (errors.length > 0) {
    warn(`[convertProblem] ${kind} の中身が正しくありません: problem ${problem.id}: ${errors[0]}`)
    return null
  }

  const base = {
    id: problem.id,
    kind,
    instruction: '',
    correctSequences: [],
    explanation: '',
  }
  if (kind === 'match') {
    // 対局: 局面は問題の sfen（手番はあなたの側）。盤は指すが、正解の手順はない
    const match = problem.content as MatchStepContent
    return { ...base, match, sfen: problem.sfen }
  }
  if (kind === 'slide') {
    const slide = problem.content as SlideStepContent
    return { ...base, slide, sfen: slide.diagram?.sfen ?? EMPTY_SFEN }
  }
  const quiz = problem.content as QuizStepContent
  return { ...base, quiz, sfen: quiz.diagram?.sfen ?? EMPTY_SFEN }
}
