/**
 * レッスン問題の手順を進めるための純粋関数
 *
 * 手順は [自分, 相手, 自分, ...]（偶数番目 = 自分、奇数番目 = 相手）。
 * 相手の手番は SFEN の手か pass（相手は指さず、自分が続けて指す）。
 * 詳細: docs/designs/lesson-multimove.md
 */

import { findPathExplanation, findStepInstruction } from '@komaneko/shared'

import type { SequenceMove, SequenceProblem, SequenceStep } from '../../mocks/lessonData'

/**
 * 2つの手が一致するか判定
 */
export function movesMatch(a: SequenceMove, b: SequenceMove): boolean {
  if (a.type !== b.type) return false
  if (a.to.row !== b.to.row || a.to.col !== b.to.col) return false

  if (a.type === 'drop' && b.type === 'drop') {
    return a.piece === b.piece
  }

  if (a.type === 'move' && b.type === 'move') {
    if (!a.from || !b.from) return false
    if (a.from.row !== b.from.row || a.from.col !== b.from.col) return false
    // promote は undefined と false を同一視
    return (a.promote ?? false) === (b.promote ?? false)
  }

  return false
}

/** 2つのステップが同じか（pass どうしも同じ） */
export function stepsMatch(a: SequenceStep, b: SequenceStep): boolean {
  if (a.type === 'pass' || b.type === 'pass') return a.type === b.type
  return movesMatch(a, b)
}

/** 全パスの番号（最初の状態） */
export function allPathIndices(problem: SequenceProblem): number[] {
  return problem.correctSequences.map((_, i) => i)
}

/**
 * 自分の手に一致するパスを残す
 *
 * @returns 一致したパスの番号（空なら不正解）
 */
export function matchPlayerMove(
  problem: SequenceProblem,
  activePathIndices: number[],
  index: number,
  userMove: SequenceMove,
): number[] {
  return activePathIndices.filter((pathIndex) => {
    const step = problem.correctSequences[pathIndex][index]
    return step !== undefined && step.type !== 'pass' && movesMatch(userMove, step)
  })
}

/**
 * 相手の手番の手を選び、その手と同じパスだけを残す
 *
 * 残っているパスのうち最初のものの手を指す。
 *
 * @returns 指す手と残るパス。手がなければ null
 */
export function pickOpponentStep(
  problem: SequenceProblem,
  activePathIndices: number[],
  index: number,
): { step: SequenceStep; activePathIndices: number[] } | null {
  const first = activePathIndices.find(
    (pathIndex) => problem.correctSequences[pathIndex][index] !== undefined,
  )
  if (first === undefined) return null
  const step = problem.correctSequences[first][index]
  return {
    step,
    activePathIndices: activePathIndices.filter((pathIndex) => {
      const other = problem.correctSequences[pathIndex][index]
      return other !== undefined && stepsMatch(step, other)
    }),
  }
}

/** 残っているパスの手順がここで終わったか（どのパスも同じ長さとは限らないので最初のパスで見る） */
export function isSequenceComplete(
  problem: SequenceProblem,
  activePathIndices: number[],
  nextIndex: number,
): boolean {
  const first = activePathIndices[0]
  if (first === undefined) return true
  return nextIndex >= problem.correctSequences[first].length
}

/**
 * いまの手番で駒猫が出す指示文
 *
 * その手番に指示文があればそれ、なければ直前の指示文、どこにもなければ問題の指示文。
 */
export function getStepInstruction(
  problem: SequenceProblem,
  activePathIndices: number[],
  index: number,
): string {
  const paths = problem.correctSequences.map((path) =>
    path.map((step) => ({ instruction: step.type === 'pass' ? undefined : step.instruction })),
  )
  return findStepInstruction(paths, activePathIndices, index, problem.instruction)
}

/**
 * 正解したあとに出す解説
 *
 * 正解した手順（残っているパスのうち最初のもの）に正解ごとの解説があればそれ、なければ問題の共通の解説。
 * 詳細: docs/designs/lesson-per-answer-explanation.md
 */
export function getSolvedExplanation(
  problem: SequenceProblem,
  activePathIndices: number[],
): string {
  const first = activePathIndices[0]
  const path = first === undefined ? undefined : problem.correctSequences[first]
  const steps = path?.map((step) => ({
    explanation: step.type === 'pass' ? undefined : step.explanation,
  }))
  return findPathExplanation(steps, problem.explanation)
}
