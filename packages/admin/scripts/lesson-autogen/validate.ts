/**
 * 生成結果の検証
 *
 * 1. 取り込みのスキーマ（lessonFullExportSchema）に通るか
 * 2. 管理画面の問題作成スキーマ（SFEN・手の正規表現）に通るか
 * 3. moveTree の手がすべて合法手か（初期局面から順に再生して確認）
 * 4. アプリの手のパーサーで読めるか
 */

import { isPassMove, normalizeMoveTree, validateMoveTree } from '@komaneko/shared'
import { lessonFullExportSchema } from '../../../api/src/modules/admin/backup/backup.schema'
import { createProblemSchema } from '../../../api/src/modules/admin/lesson/lesson.schema'
import { applyMoveFromSfen } from '../../src/lib/lesson/moveTreeUtils'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { Player } from '../../src/lib/shogi/types'
import { parseSfenMove } from './appLogic'
import { legalMoves } from './board'

const problemInputSchema = createProblemSchema.omit({ lessonId: true })

export function validateExport(data: unknown): string[] {
  const errors: string[] = []

  const parsed = lessonFullExportSchema.safeParse(data)
  if (!parsed.success) {
    errors.push(`lessonFullExportSchema: ${JSON.stringify(parsed.error.flatten())}`)
    return errors
  }

  for (const course of parsed.data.items) {
    for (const section of course.sections) {
      for (const lesson of section.lessons) {
        for (const problem of lesson.problems) {
          const label = `${lesson.title} 問${problem.order}`
          errors.push(...validateProblem(label, problem))
        }
      }
    }
  }
  return errors
}

export function validateProblem(
  label: string,
  problem: {
    sfen: string
    playerTurn: string
    moveTree?: unknown
    instruction: string
    explanation: string
  },
): string[] {
  const errors: string[] = []

  const input = problemInputSchema.safeParse(problem)
  if (!input.success) {
    errors.push(`${label}: 問題作成スキーマ: ${JSON.stringify(input.error.flatten())}`)
    return errors
  }
  if (input.data.moveTree.length === 0) errors.push(`${label}: moveTree が空`)
  if (!input.data.instruction) errors.push(`${label}: instruction が空`)

  for (const err of validateMoveTree(input.data.moveTree)) errors.push(`${label}: ${err}`)
  for (const [v, sequence] of normalizeMoveTree(input.data.moveTree).entries()) {
    let state = parseSfen(input.data.sfen)
    for (const [i, { move }] of sequence.entries()) {
      const player: Player = i % 2 === 0 ? 'sente' : 'gote'
      if (isPassMove(move)) {
        // 相手は指さない: 盤はそのまま、手番だけ戻す
        state = applyMoveFromSfen(state, move) ?? state
        continue
      }
      const legal = legalMoves(state, player).map((m) => m.sfen)
      if (!legal.includes(move)) {
        errors.push(`${label}: 手順${v + 1}の${i + 1}手目 ${move} が合法手ではない`)
        break
      }
      if (!parseSfenMove(move)) {
        errors.push(`${label}: 手順${v + 1}の${i + 1}手目 ${move} をアプリが読めない`)
      }
      const next = applyMoveFromSfen(state, move)
      if (!next) {
        errors.push(`${label}: 手順${v + 1}の${i + 1}手目 ${move} を適用できない`)
        break
      }
      state = next
    }
  }
  return errors
}
