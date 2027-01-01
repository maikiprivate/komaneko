/**
 * レッスン管理API用Zodスキーマ
 */

import {
  COURSE_STATUSES,
  LESSON_HEART_COST_MAX,
  LESSON_KINDS,
  LESSON_STEP_TYPES,
  type LessonStepContent,
  type MoveTreeData,
  validateLessonStepContent,
  validateMoveTree,
} from '@komaneko/shared'
import { z } from 'zod'

// =============================================================================
// 定数
// =============================================================================

/** タイトルの最大文字数 */
const MAX_TITLE_LENGTH = 100

// =============================================================================
// Course
// =============================================================================

/**
 * コースの公開状態（draft: 下書き / published: 公開中 / archived: アーカイブ）
 * アプリに出すのは published だけ（アーカイブは下書きと同じく出さない。@komaneko/shared の course.ts）
 */
export const courseStatusSchema = z.enum(COURSE_STATUSES, {
  errorMap: () => ({ message: '公開状態は draft・published・archived のどれかにしてください' }),
})

export const createCourseSchema = z.object({
  title: z
    .string()
    .min(1, 'タイトルは必須です')
    .max(MAX_TITLE_LENGTH, `タイトルは${MAX_TITLE_LENGTH}文字以内で入力してください`),
  description: z.string().default(''),
  status: courseStatusSchema.default('draft'),
})

export type CreateCourseInput = z.infer<typeof createCourseSchema>

export const updateCourseSchema = z.object({
  title: z
    .string()
    .min(1, 'タイトルは必須です')
    .max(MAX_TITLE_LENGTH, `タイトルは${MAX_TITLE_LENGTH}文字以内で入力してください`)
    .optional(),
  description: z.string().optional(),
  status: courseStatusSchema.optional(),
})

export type UpdateCourseInput = z.infer<typeof updateCourseSchema>

// =============================================================================
// Section
// =============================================================================

export const createSectionSchema = z.object({
  title: z
    .string()
    .min(1, 'タイトルは必須です')
    .max(MAX_TITLE_LENGTH, `タイトルは${MAX_TITLE_LENGTH}文字以内で入力してください`),
  courseId: z.string().uuid('無効なコースIDです'),
})

export type CreateSectionInput = z.infer<typeof createSectionSchema>

export const updateSectionSchema = z.object({
  title: z
    .string()
    .min(1, 'タイトルは必須です')
    .max(MAX_TITLE_LENGTH, `タイトルは${MAX_TITLE_LENGTH}文字以内で入力してください`)
    .optional(),
})

export type UpdateSectionInput = z.infer<typeof updateSectionSchema>

// =============================================================================
// Lesson
// =============================================================================

/** レッスンの種類（normal: ふつう / review: おさらい。ハートを使わない） */
export const lessonKindSchema = z.enum(LESSON_KINDS)

/**
 * レッスンの完了で使うハートの数（0〜10 の整数）。null は自動（座学・おさらいは0、ほかは1）
 */
export const lessonHeartCostSchema = z
  .number()
  .int('ハートの数は整数で入力してください')
  .min(0, 'ハートの数は0以上で入力してください')
  .max(LESSON_HEART_COST_MAX, `ハートの数は${LESSON_HEART_COST_MAX}以下で入力してください`)
  .nullable()

export const createLessonSchema = z.object({
  title: z
    .string()
    .min(1, 'タイトルは必須です')
    .max(MAX_TITLE_LENGTH, `タイトルは${MAX_TITLE_LENGTH}文字以内で入力してください`),
  /** 省略時は normal */
  kind: lessonKindSchema.optional(),
  /** 省略時は null（自動） */
  heartCost: lessonHeartCostSchema.optional(),
  sectionId: z.string().uuid('無効なセクションIDです'),
})

export type CreateLessonInput = z.infer<typeof createLessonSchema>

export const updateLessonSchema = z.object({
  title: z
    .string()
    .min(1, 'タイトルは必須です')
    .max(MAX_TITLE_LENGTH, `タイトルは${MAX_TITLE_LENGTH}文字以内で入力してください`)
    .optional(),
  kind: lessonKindSchema.optional(),
  /** null で自動に戻す */
  heartCost: lessonHeartCostSchema.optional(),
})

export type UpdateLessonInput = z.infer<typeof updateLessonSchema>

// =============================================================================
// Problem
// =============================================================================

/**
 * SFEN形式のバリデーションパターン
 * 例: "9/9/9/9/9/9/9/9/9 b - 1"
 * 例: "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1"
 *
 * 盤面: 駒（plnsgbrk/PLNSGBRK）、成り駒（+付き）、空マス（1-9）、段区切り（/）
 * 手番: b（先手）またはw（後手）
 * 持ち駒: - または駒種と枚数（例: 2P3p = 先手歩2枚、後手歩3枚）
 * 手数: 正の整数
 */
const SFEN_PATTERN = /^[plnsgbrkPLNSGBRK+1-9/]+\s+[bw]\s+(-|[PLNSGBRLplnsgbrl0-9]+)\s+\d+$/

/**
 * SFEN形式の手のバリデーションパターン
 * - 通常の移動: "7g7f", "7g7f+" (ファイル+ランク+ファイル+ランク+成り)
 * - 駒打ち: "P*5e", "L*1a" (駒種+*+ファイル+ランク)
 *   ※打てる駒: P(歩), L(香), N(桂), S(銀), G(金), B(角), R(飛)
 *   ※K(玉)は持ち駒にならないため打てない
 */
const SFEN_MOVE_PATTERN = /^([1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/

/** SFEN形式の手（例: "7g7f", "P*5e"） */
export const sfenMoveSchema = z.string().regex(SFEN_MOVE_PATTERN, '無効な手の形式です')

/** 手順シーケンス（例: ["7g7f", "3c3d", "2g2f"]） */
export const moveSequenceSchema = z.array(sfenMoveSchema)

/**
 * 手順ツリー（シリアライズ形式 = 全パスの配列）
 *
 * 各手は SFEN の文字列か { move, instruction? }。相手の手番には "pass" も書ける。
 * 規則は @komaneko/shared の validateMoveTree（docs/designs/lesson-multimove.md）。
 * 既存の string[][] もそのまま通る。
 */
export const moveTreeSchema = z
  .custom<MoveTreeData>(() => true)
  .superRefine((value, ctx) => {
    const location = ctx.path.length > 0 ? `${ctx.path.join('.')}: ` : ''
    for (const message of validateMoveTree(value)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${location}${message}` })
    }
  })

/** SFEN局面のバリデーション */
export const sfenSchema = z
  .string()
  .min(1, 'SFENは必須です')
  .regex(SFEN_PATTERN, '無効なSFEN形式です')

/** ステップの種類（move: 指す問題 / slide: 説明 / quiz: 選択クイズ） */
export const lessonStepTypeSchema = z.enum(LESSON_STEP_TYPES)

/**
 * ステップの中身（slide・quiz）。move は null
 *
 * 形の検査は種類と合わせて行う（refineLessonStep）。規則は @komaneko/shared の validateLessonStepContent。
 */
export const lessonStepContentSchema = z.custom<LessonStepContent | null>(() => true)

/** 種類と中身の組み合わせを検査する（content がなければ null として扱う） */
export function refineLessonStep(
  value: { type: z.infer<typeof lessonStepTypeSchema>; content?: unknown },
  ctx: z.RefinementCtx,
): void {
  const location = ctx.path.length > 0 ? `${ctx.path.join('.')}: ` : ''
  for (const message of validateLessonStepContent(value.type, value.content ?? null)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `${location}${message}`,
      path: ['content'],
    })
  }
}

/**
 * 問題作成の項目（種類と中身の組み合わせの検査なし）
 *
 * .omit / .extend したいとき用（スクリプトなど）。API では createProblemSchema を使う。
 */
export const createProblemObjectSchema = z.object({
  sfen: sfenSchema,
  playerTurn: z.enum(['black', 'white']).default('black'),
  moveTree: moveTreeSchema.default([]),
  instruction: z.string().default(''),
  explanation: z.string().default(''),
  type: lessonStepTypeSchema.default('move'),
  content: lessonStepContentSchema.optional(),
  lessonId: z.string().uuid('無効なレッスンIDです'),
})

/** 問題作成（種類と中身の組み合わせも検査する） */
export const createProblemSchema = createProblemObjectSchema.superRefine(refineLessonStep)

export type CreateProblemInput = z.infer<typeof createProblemSchema>

/**
 * 問題の更新
 *
 * type・content は今の値と合わせて Service で検査する（片方だけ変えることもあるため）。
 */
export const updateProblemSchema = z.object({
  sfen: sfenSchema.optional(),
  playerTurn: z.enum(['black', 'white']).optional(),
  moveTree: moveTreeSchema.optional(),
  instruction: z.string().optional(),
  explanation: z.string().optional(),
  type: lessonStepTypeSchema.optional(),
  content: lessonStepContentSchema.optional(),
})

export type UpdateProblemInput = z.infer<typeof updateProblemSchema>

// =============================================================================
// 並び替え
// =============================================================================

export const reorderSchema = z.object({
  orderedIds: z.array(z.string().uuid('無効なIDです')).min(1, 'IDが必要です'),
})

export type ReorderInput = z.infer<typeof reorderSchema>

export const reorderWithParentSchema = z.object({
  parentId: z.string().uuid('無効な親IDです'),
  orderedIds: z.array(z.string().uuid('無効なIDです')).min(1, 'IDが必要です'),
})

export type ReorderWithParentInput = z.infer<typeof reorderWithParentSchema>
