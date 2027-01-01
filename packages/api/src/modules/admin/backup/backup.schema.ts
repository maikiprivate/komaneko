/**
 * バックアップ機能のZodスキーマ
 */

import { z } from 'zod'

import {
  courseStatusSchema,
  lessonHeartCostSchema,
  lessonKindSchema,
  lessonStepContentSchema,
  lessonStepTypeSchema,
  moveTreeSchema,
  refineLessonStep,
} from '../lesson/lesson.schema.js'

// =============================================================================
// 共通
// =============================================================================

/** エクスポートメタデータ */
export const exportMetaSchema = z.object({
  version: z.string(),
  exportedAt: z.string(),
  type: z.enum(['tsumeshogi', 'lesson']),
  count: z.number(),
})

/** インポートオプション */
export const importOptionsSchema = z.object({
  /** 重複時の動作: skip=スキップ, overwrite=上書き */
  duplicateAction: z.enum(['skip', 'overwrite']).default('skip'),
})

/**
 * アップロードの取り込みのクエリ（?duplicateAction=overwrite&dryRun=true）
 * 打ち間違いを黙って skip や「実際に書き込む」にしないよう、知らない値は 400 にする
 */
export const uploadImportQuerySchema = z.object({
  duplicateAction: z.enum(['skip', 'overwrite']).default('skip'),
  dryRun: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => v === 'true' || v === '1'),
})

// =============================================================================
// 詰将棋
// =============================================================================

/** 詰将棋エクスポートアイテム */
export const tsumeshogiExportItemSchema = z.object({
  sfen: z.string(),
  moveCount: z.number(),
  problemNumber: z.number(),
  status: z.enum(['draft', 'published', 'archived']),
  /** 正解手順（USI）。今までのファイルにはない。ないときは上書きでも変えない */
  solution: z.array(z.string()).optional(),
  /** 解説文。今までのファイルにはない。ないときは上書きでも変えない */
  explanation: z.string().optional(),
})

/** 詰将棋エクスポートデータ */
export const tsumeshogiExportSchema = z.object({
  meta: exportMetaSchema,
  items: z.array(tsumeshogiExportItemSchema),
})

/** 詰将棋インポートリクエスト */
export const tsumeshogiImportRequestSchema = z.object({
  /** サーバー上のファイル名（ファイルアップロードでない場合） */
  filename: z.string().optional(),
  /** インポートオプション */
  options: importOptionsSchema.optional(),
  /** true なら書き込まず、結果と差分だけを返す（試しに取り込む） */
  dryRun: z.boolean().optional(),
})

// =============================================================================
// レッスン
// =============================================================================

/**
 * 変わらない目印（key）。取り込み直したときに同じものと照らし合わせ、消したレッスンの記録を戻すのに使う。
 * 省略したら（今までのファイル）名前と順番で照らし合わせる
 */
const contentKeySchema = z.string().min(1).max(200).optional()

/** レッスン問題（ステップ）エクスポート */
export const lessonProblemExportSchema = z
  .object({
    order: z.number(),
    sfen: z.string(),
    playerTurn: z.enum(['black', 'white']),
    /** 手順（省略時は空。形式は moveTreeSchema と同じ） */
    moveTree: moveTreeSchema.default([]),
    instruction: z.string(),
    explanation: z.string(),
    /** ステップの種類（省略時は move。今までのファイルはすべて move） */
    type: lessonStepTypeSchema.default('move'),
    /** slide・quiz の中身（move は省略か null） */
    content: lessonStepContentSchema.optional(),
  })
  .superRefine(refineLessonStep)

/** レッスンエクスポート */
export const lessonExportSchema = z.object({
  key: contentKeySchema,
  order: z.number(),
  title: z.string(),
  /** レッスンの種類（省略時は normal。review = おさらい。今までのファイルはすべて normal） */
  kind: lessonKindSchema.default('normal'),
  /**
   * 完了で使うハートの数（0〜10）。省略・null は自動（座学・おさらいは0、ほかは1）。
   * 今までのファイルと自動生成のファイルは書かない（自動）
   */
  heartCost: lessonHeartCostSchema.optional(),
  problems: z.array(lessonProblemExportSchema),
})

/** セクションエクスポート */
export const sectionExportSchema = z.object({
  key: contentKeySchema,
  order: z.number(),
  title: z.string(),
  lessons: z.array(lessonExportSchema),
})

/** コースエクスポート */
export const courseExportSchema = z.object({
  key: contentKeySchema,
  order: z.number(),
  title: z.string(),
  description: z.string(),
  /** 公開状態（管理者 API と同じ3つ。archived はアプリでは下書きと同じく出さない） */
  status: courseStatusSchema,
  sections: z.array(sectionExportSchema),
})

/** レッスン全体エクスポートデータ */
export const lessonFullExportSchema = z
  .object({
    meta: exportMetaSchema,
    items: z.array(courseExportSchema),
  })
  .superRefine((data, ctx) => {
    // 同じ key が1つのファイルに2つあると、どれと照らし合わせるか決まらない
    const seen = {
      course: new Set<string>(),
      section: new Set<string>(),
      lesson: new Set<string>(),
    }
    const check = (kind: keyof typeof seen, key: string | undefined, path: (string | number)[]) => {
      if (key === undefined) return
      if (seen[kind].has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: [...path, 'key'],
          message: `key「${key}」が2回出てきます`,
        })
      }
      seen[kind].add(key)
    }
    data.items.forEach((course, ci) => {
      check('course', course.key, ['items', ci])
      course.sections.forEach((section, si) => {
        check('section', section.key, ['items', ci, 'sections', si])
        section.lessons.forEach((lesson, li) => {
          check('lesson', lesson.key, ['items', ci, 'sections', si, 'lessons', li])
        })
      })
    })
  })

/** レッスンインポートリクエスト */
export const lessonImportRequestSchema = z.object({
  /** サーバー上のファイル名（ファイルアップロードでない場合） */
  filename: z.string().optional(),
  /** インポートオプション */
  options: importOptionsSchema.optional(),
  /** true なら書き込まず、結果と差分だけを返す（試しに取り込む） */
  dryRun: z.boolean().optional(),
})

// =============================================================================
// 型エクスポート
// =============================================================================

export type ExportMeta = z.infer<typeof exportMetaSchema>
export type ImportOptions = z.infer<typeof importOptionsSchema>

export type TsumeshogiExportItem = z.infer<typeof tsumeshogiExportItemSchema>
export type TsumeshogiExportData = z.infer<typeof tsumeshogiExportSchema>
export type TsumeshogiImportRequest = z.infer<typeof tsumeshogiImportRequestSchema>

export type LessonProblemExport = z.infer<typeof lessonProblemExportSchema>
export type LessonExport = z.infer<typeof lessonExportSchema>
export type SectionExport = z.infer<typeof sectionExportSchema>
export type CourseExport = z.infer<typeof courseExportSchema>
export type LessonFullExportData = z.infer<typeof lessonFullExportSchema>
export type LessonImportRequest = z.infer<typeof lessonImportRequestSchema>
