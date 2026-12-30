/**
 * バックアップサービス
 *
 * エクスポート・インポートのビジネスロジック。
 */

import {
  type LessonStepContent,
  type MoveTreeData,
  normalizeLessonKind,
  normalizeLessonStepType,
} from '@komaneko/shared'
import { Prisma } from '@prisma/client'

import { AppError } from '../../../shared/errors/AppError.js'
import { matchItems } from './backup.merge.js'
import type {
  BackupRepository,
  CourseCreateInput,
  CourseOverwriteInput,
  CourseStructure,
} from './backup.repository.js'
import type {
  CourseExport,
  ImportOptions,
  LessonFullExportData,
  TsumeshogiExportData,
  TsumeshogiExportItem,
} from './backup.schema.js'
import { lessonFullExportSchema, tsumeshogiExportSchema } from './backup.schema.js'
import {
  type BackupFileInfo,
  backupFileExists,
  deleteBackupFile,
  generateFilename,
  listBackupFiles,
  readBackupFile,
  saveBackupFile,
} from './backup.storage.js'

/** インポート結果 */
export interface ImportResult {
  total: number
  created: number
  updated: number
  skipped: number
}

export class BackupService {
  constructor(private repository: BackupRepository) {}

  // ===========================================================================
  // ファイル管理
  // ===========================================================================

  /**
   * バックアップファイル一覧を取得
   */
  async listFiles(): Promise<BackupFileInfo[]> {
    return listBackupFiles()
  }

  /**
   * バックアップファイルを削除
   */
  async deleteFile(filename: string): Promise<void> {
    const exists = await backupFileExists(filename)
    if (!exists) {
      throw new AppError('BACKUP_FILE_NOT_FOUND')
    }
    await deleteBackupFile(filename)
  }

  // ===========================================================================
  // 詰将棋エクスポート
  // ===========================================================================

  /**
   * 詰将棋をエクスポートしてファイルに保存
   */
  async exportTsumeshogi(): Promise<{ filename: string; count: number }> {
    const items = await this.repository.findAllTsumeshogi()
    const filename = generateFilename('tsumeshogi')

    const exportData: TsumeshogiExportData = {
      meta: {
        version: '1.0',
        exportedAt: new Date().toISOString(),
        type: 'tsumeshogi',
        count: items.length,
      },
      items,
    }

    await saveBackupFile(filename, exportData)

    return { filename, count: items.length }
  }

  // ===========================================================================
  // 詰将棋インポート
  // ===========================================================================

  /**
   * 詰将棋をファイルからインポート
   */
  async importTsumeshogi(
    filename: string,
    options: ImportOptions = { duplicateAction: 'skip' },
  ): Promise<ImportResult> {
    // ファイル存在確認
    const exists = await backupFileExists(filename)
    if (!exists) {
      throw new AppError('BACKUP_FILE_NOT_FOUND')
    }

    // ファイル読み込みとバリデーション
    const rawData = await readBackupFile(filename)
    const parseResult = tsumeshogiExportSchema.safeParse(rawData)
    if (!parseResult.success) {
      throw new AppError('INVALID_BACKUP_FILE', {
        errors: parseResult.error.flatten().fieldErrors,
      })
    }

    const data = parseResult.data
    return this.importTsumeshogiFromData(data.items, options)
  }

  /**
   * 詰将棋をデータからインポート（アップロードファイル用）
   * N+1対策: 事前に全SFENと(moveCount, problemNumber)を一括取得
   * 重複判定: sfenまたは(moveCount, problemNumber)のいずれかが一致すれば重複
   */
  async importTsumeshogiFromData(
    items: TsumeshogiExportItem[],
    options: ImportOptions = { duplicateAction: 'skip' },
  ): Promise<ImportResult> {
    const result: ImportResult = {
      total: items.length,
      created: 0,
      updated: 0,
      skipped: 0,
    }

    // N+1対策: 全SFENと(moveCount, problemNumber)を一括取得
    const sfens = items.map((item) => item.sfen)
    const keys = items.map((item) => ({
      moveCount: item.moveCount,
      problemNumber: item.problemNumber,
    }))

    const [existingBySfen, existingByKey] = await Promise.all([
      this.repository.findTsumeshogiBySfens(sfens),
      this.repository.findTsumeshogiByKeys(keys),
    ])

    for (const item of items) {
      // sfenまたは(moveCount, problemNumber)で既存レコードを検索
      const existingIdBySfen = existingBySfen.get(item.sfen)
      const keyStr = `${item.moveCount}:${item.problemNumber}`
      const existingIdByKey = existingByKey.get(keyStr)
      const existingId = existingIdBySfen || existingIdByKey

      if (existingId) {
        // 重複あり
        if (options.duplicateAction === 'skip') {
          result.skipped++
        } else {
          // overwrite: sfenも更新するためupdateを使用
          await this.repository.upsertTsumeshogi(item, existingId)
          result.updated++
        }
      } else {
        // 新規
        await this.repository.upsertTsumeshogi(item, null)
        result.created++
      }
    }

    return result
  }

  // ===========================================================================
  // レッスンエクスポート
  // ===========================================================================

  /**
   * レッスンをエクスポートしてファイルに保存
   */
  async exportLesson(): Promise<{ filename: string; count: number }> {
    const courses = await this.repository.findAllCoursesWithNested()
    const filename = generateFilename('lesson')

    const exportData: LessonFullExportData = {
      meta: {
        version: '1.0',
        exportedAt: new Date().toISOString(),
        type: 'lesson',
        count: courses.length,
      },
      items: courses.map((course) => ({
        order: course.order,
        title: course.title,
        description: course.description,
        status: course.status as 'draft' | 'published' | 'archived',
        sections: course.sections.map((section) => ({
          order: section.order,
          title: section.title,
          lessons: section.lessons.map((lesson) => ({
            order: lesson.order,
            title: lesson.title,
            kind: normalizeLessonKind(lesson.kind),
            problems: lesson.problems.map((problem) => ({
              order: problem.order,
              sfen: problem.sfen,
              playerTurn: problem.playerTurn as 'black' | 'white',
              // DB の Json をそのまま書き出す（取り込み時に moveTreeSchema で検査する）
              moveTree: problem.moveTree as MoveTreeData,
              instruction: problem.instruction,
              explanation: problem.explanation,
              type: normalizeLessonStepType(problem.type),
              // 中身は slide・quiz だけ（move は書かない）
              ...(problem.content !== null &&
                problem.content !== undefined && {
                  content: problem.content as LessonStepContent,
                }),
            })),
          })),
        })),
      })),
    }

    await saveBackupFile(filename, exportData)

    return { filename, count: courses.length }
  }

  // ===========================================================================
  // レッスンインポート
  // ===========================================================================

  /**
   * レッスンをファイルからインポート
   */
  async importLesson(
    filename: string,
    options: ImportOptions = { duplicateAction: 'skip' },
  ): Promise<ImportResult> {
    // ファイル存在確認
    const exists = await backupFileExists(filename)
    if (!exists) {
      throw new AppError('BACKUP_FILE_NOT_FOUND')
    }

    // ファイル読み込みとバリデーション
    const rawData = await readBackupFile(filename)
    const parseResult = lessonFullExportSchema.safeParse(rawData)
    if (!parseResult.success) {
      throw new AppError('INVALID_BACKUP_FILE', {
        errors: parseResult.error.flatten().fieldErrors,
      })
    }

    const data = parseResult.data
    return this.importLessonFromData(data.items, options)
  }

  /**
   * レッスンをデータからインポート（アップロードファイル用）
   * トランザクション内で実行し、N+1対策済み
   */
  async importLessonFromData(
    courses: CourseExport[],
    options: ImportOptions = { duplicateAction: 'skip' },
  ): Promise<ImportResult> {
    return this.repository.runInTransaction(async (txRepo) => {
      const result: ImportResult = {
        total: courses.length,
        created: 0,
        updated: 0,
        skipped: 0,
      }

      // N+1対策: 全orderを一括取得
      const orders = courses.map((c) => c.order)
      const existingMap = await txRepo.findCoursesByOrders(orders)

      for (const course of courses) {
        const existingId = existingMap.get(course.order)

        if (existingId) {
          // 重複あり
          if (options.duplicateAction === 'skip') {
            result.skipped++
          } else {
            // overwrite: セクション・レッスンの ID を変えずに中身を入れ替える
            // （消して作り直すと ID が変わり、利用者の学習記録・ロックの状態が消えるため）
            const structure = await txRepo.findCourseStructure(existingId)
            await txRepo.overwriteCourseInPlace(
              existingId,
              this.planCourseOverwrite(structure, this.convertCourseExportToInput(course)),
            )
            result.updated++
          }
        } else {
          // 新規
          await txRepo.createCourseWithNested(this.convertCourseExportToInput(course))
          result.created++
        }
      }

      return result
    })
  }

  /**
   * 上書きの計画を立てる: 取り込むセクション・レッスンを、いまの DB のものと対応づける
   * （対応づけの決まりは backup.merge.ts）
   */
  planCourseOverwrite(structure: CourseStructure, input: CourseCreateInput): CourseOverwriteInput {
    const sectionMatch = matchItems(structure.sections, input.sections)
    const deleteLessonIds: string[] = []

    const sections = input.sections.map((section, i) => {
      const existingId = sectionMatch.matchedIds[i] ?? null
      const existingLessons = structure.sections.find((s) => s.id === existingId)?.lessons ?? []
      const lessonMatch = matchItems(existingLessons, section.lessons)
      deleteLessonIds.push(...lessonMatch.unusedIds)
      return {
        existingId,
        order: section.order,
        title: section.title,
        lessons: section.lessons.map((lesson, j) => ({
          existingId: lessonMatch.matchedIds[j] ?? null,
          order: lesson.order,
          title: lesson.title,
          kind: lesson.kind,
          problems: lesson.problems,
        })),
      }
    })

    return {
      title: input.title,
      description: input.description,
      status: input.status,
      sections,
      deleteSectionIds: sectionMatch.unusedIds,
      deleteLessonIds,
    }
  }

  /**
   * CourseExportをCourseCreateInputに変換
   */
  private convertCourseExportToInput(course: CourseExport): CourseCreateInput {
    return {
      order: course.order,
      title: course.title,
      description: course.description,
      status: course.status,
      sections: course.sections.map((section) => ({
        order: section.order,
        title: section.title,
        lessons: section.lessons.map((lesson) => ({
          order: lesson.order,
          title: lesson.title,
          kind: lesson.kind,
          problems: lesson.problems.map((problem) => ({
            order: problem.order,
            sfen: problem.sfen,
            playerTurn: problem.playerTurn,
            moveTree: problem.moveTree as Prisma.InputJsonValue,
            instruction: problem.instruction,
            explanation: problem.explanation,
            type: problem.type,
            content:
              problem.content === null || problem.content === undefined
                ? Prisma.DbNull
                : (problem.content as unknown as Prisma.InputJsonValue),
          })),
        })),
      })),
    }
  }
}
