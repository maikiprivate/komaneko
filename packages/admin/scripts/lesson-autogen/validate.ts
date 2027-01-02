/**
 * 生成結果の検証
 *
 * 1. 取り込みのスキーマ（lessonFullExportSchema）に通るか
 * 2. 管理画面の問題作成スキーマ（SFEN・手の正規表現）に通るか
 * 3. moveTree の手がすべて合法手か（初期局面から順に再生して確認）
 * 4. アプリの手のパーサーで読めるか
 * 説明・クイズのステップ（type が slide / quiz）は、2 と中身の検査（validateLessonStepContent）だけ行う。
 * 5. 1レッスンは10ステップまで（MAX_LESSON_STEPS。応用の問題を足しても超えないように）
 * 6. コースの定義を渡したとき: レッスンで置いてよい駒（CourseSpec の pieces）だけか
 *    （初期局面の盤・両方の持ち駒と、moveTree を進めたあとの局面のすべて）
 */

import {
  isPassMove,
  normalizeMoveTree,
  validateLessonStepContent,
  validateMoveTree,
} from '@komaneko/shared'
import { lessonFullExportSchema } from '../../../api/src/modules/admin/backup/backup.schema'
import { createProblemObjectSchema } from '../../../api/src/modules/admin/lesson/lesson.schema'
import { skipTestExportSchema } from '../../../api/src/modules/skip-test/skip-test.schema'
import { applyMoveFromSfen } from '../../src/lib/lesson/moveTreeUtils'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Player } from '../../src/lib/shogi/types'
import { parseSfenMove } from './appLogic'
import { legalMoves } from './board'
import type { CourseSpec } from './generator'
import { piecesIn } from './pieces'

const problemInputSchema = createProblemObjectSchema.omit({ lessonId: true })

/** 1レッスンのステップの上限 */
export const MAX_LESSON_STEPS = 10

export function validateExport(data: unknown, course?: CourseSpec): string[] {
  const errors: string[] = []

  const parsed = lessonFullExportSchema.safeParse(data)
  if (!parsed.success) {
    errors.push(`lessonFullExportSchema: ${JSON.stringify(parsed.error.flatten())}`)
    return errors
  }

  // レッスン名 → 置いてよい駒（コースの定義を渡したときだけ）
  const allowed = new Map<string, ReadonlySet<PieceType>>()
  for (const section of course?.sections ?? []) {
    for (const lesson of section.lessons) {
      if (lesson.pieces) allowed.set(`${section.title}/${lesson.title}`, new Set(lesson.pieces))
    }
  }

  for (const item of parsed.data.items) {
    const ours = item.title === course?.courseTitle
    for (const section of item.sections) {
      for (const lesson of section.lessons) {
        if (lesson.problems.length > MAX_LESSON_STEPS) {
          errors.push(
            `${section.title}/${lesson.title}: ${lesson.problems.length}ステップある（${MAX_LESSON_STEPS}ステップまで）`,
          )
        }
        const pieces = ours ? allowed.get(`${section.title}/${lesson.title}`) : undefined
        for (const problem of lesson.problems) {
          const label = `${lesson.title} 問${problem.order}`
          errors.push(...validateProblem(label, problem, pieces))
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
    type?: string
    content?: unknown
  },
  pieces?: ReadonlySet<PieceType>,
): string[] {
  const errors: string[] = []
  if (problem.type === 'slide' || problem.type === 'quiz') {
    const input = problemInputSchema.safeParse(problem)
    if (!input.success) {
      errors.push(`${label}: 問題作成スキーマ: ${JSON.stringify(input.error.flatten())}`)
    }
    for (const e of validateLessonStepContent(problem.type, problem.content ?? null)) {
      errors.push(`${label}: ${e}`)
    }
    return errors
  }
  const checkPieces = (state: BoardState, where: string) => {
    if (!pieces) return
    const extra = [...piecesIn(state)].filter((t) => !pieces.has(t))
    if (extra.length > 0)
      errors.push(`${label}: ${where}にまだ習っていない駒（${extra.join(', ')}）がある`)
  }

  const input = problemInputSchema.safeParse(problem)
  if (!input.success) {
    errors.push(`${label}: 問題作成スキーマ: ${JSON.stringify(input.error.flatten())}`)
    return errors
  }
  if (input.data.moveTree.length === 0) errors.push(`${label}: moveTree が空`)
  if (!input.data.instruction) errors.push(`${label}: instruction が空`)

  for (const err of validateMoveTree(input.data.moveTree)) errors.push(`${label}: ${err}`)
  checkPieces(parseSfen(input.data.sfen), '初期局面')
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
      checkPieces(state, `手順${v + 1}の${i + 1}手目のあと`)
    }
  }
  return errors
}

/**
 * 飛び級テストの問題（skipTestExport）の検証
 *
 * 1. 取り込みのスキーマ（API の skipTestExportSchema）に通るか
 * 2. 1問ずつ validateProblem と同じ確かめ方（SFEN・手の形・合法手・アプリが読めるか）
 * 3. 章の中で同じ局面がない
 */
export function validateSkipTestExport(data: unknown): string[] {
  const parsed = skipTestExportSchema.safeParse(data)
  if (!parsed.success) return [`skipTestExportSchema: ${JSON.stringify(parsed.error.flatten())}`]
  const errors: string[] = []
  for (const item of parsed.data.items) {
    const seen = new Set<string>()
    for (const p of item.problems) {
      const label = `飛び級 ${item.courseTitle} 問${p.order}`
      if (seen.has(p.sfen)) errors.push(`${label}: 同じ局面がほかにもある`)
      seen.add(p.sfen)
      errors.push(...validateProblem(label, { ...p, explanation: '' }))
    }
  }
  return errors
}
