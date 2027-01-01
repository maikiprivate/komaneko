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
import {
  type LessonImportDiff,
  type TsumeshogiImportDiff,
  addCourseToDiff,
  addOverwriteToDiff,
  countDistinctLearners,
  emptyLessonDiff,
  tsumeshogiChanges,
  tsumeshogiLabel,
} from './backup.diff.js'
import { matchItems } from './backup.merge.js'
import type {
  BackupRepository,
  CourseCreateInput,
  CourseIndexEntry,
  CourseOverwriteInput,
  CourseStructure,
  KeyOwner,
  TsumeshogiWrite,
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

/** 取り込みの実行のしかた */
export interface ImportRunOptions {
  /** true なら書き込まず、結果と差分だけを返す（試しに取り込む） */
  dryRun?: boolean
}

/** 詰将棋の取り込み結果（差分つき） */
export interface TsumeshogiImportResult extends ImportResult {
  dryRun: boolean
  diff: TsumeshogiImportDiff
}

/** レッスンの取り込み結果（差分つき） */
export interface LessonImportResult extends ImportResult {
  dryRun: boolean
  diff: LessonImportDiff
}

/** 取り込むファイルの key が、DB のどこにあるか */
export interface KeyContext {
  courseIndex: CourseIndexEntry[]
  sectionOwners: Map<string, KeyOwner>
  lessonOwners: Map<string, KeyOwner>
  /** 消したレッスンの控え（key → もとの ID） */
  tombstones: Map<string, string>
  /** 取り込むファイルにあるセクション・レッスンの key */
  sectionKeys: Set<string>
  lessonKeys: Set<string>
}

function emptyKeyContext(): KeyContext & { courseId: string | null } {
  return {
    courseIndex: [],
    sectionOwners: new Map(),
    lessonOwners: new Map(),
    tombstones: new Map(),
    sectionKeys: new Set(),
    lessonKeys: new Set(),
    courseId: null,
  }
}

/**
 * 取り込むコースを、いまのコースと照らし合わせる
 * 1. key が同じもの
 * 2. 順番が同じもの（key がない今までのファイルのため）。ただし、ファイルのほかのコースが key で
 *    使うコースと、DB に別の key のコースがある取り込む側は選ばない
 */
export function matchCourses(
  index: CourseIndexEntry[],
  courses: { key?: string; order: number }[],
): (CourseIndexEntry | null)[] {
  const byKey = new Map(index.map((c) => [c.key, c]))
  const used = new Set<string>()
  const claimed = new Set(courses.flatMap((c) => c.key ?? []))
  const result = courses.map((course) => {
    const found = course.key ? byKey.get(course.key) : undefined
    if (found) used.add(found.id)
    return found ?? null
  })
  return result.map((found, i) => {
    if (found) return found
    const course = courses[i] as { key?: string; order: number }
    if (course.key && byKey.has(course.key)) return null
    const byOrder = index.find(
      (c) => c.order === course.order && !used.has(c.id) && !claimed.has(c.key),
    )
    if (!byOrder) return null
    used.add(byOrder.id)
    return byOrder
  })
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
    run: ImportRunOptions = {},
  ): Promise<TsumeshogiImportResult> {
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
    return this.importTsumeshogiFromData(data.items, options, run)
  }

  /**
   * 詰将棋をデータからインポート（アップロードファイル用）
   * N+1対策: 事前に全SFENと(moveCount, problemNumber)を一括取得
   * 重複判定: sfenまたは(moveCount, problemNumber)のいずれかが一致すれば重複
   * dryRun のときは書き込まず、結果と差分だけを返す
   */
  async importTsumeshogiFromData(
    items: TsumeshogiExportItem[],
    options: ImportOptions = { duplicateAction: 'skip' },
    { dryRun = false }: ImportRunOptions = {},
  ): Promise<TsumeshogiImportResult> {
    const result: ImportResult = {
      total: items.length,
      created: 0,
      updated: 0,
      skipped: 0,
    }
    const diff: TsumeshogiImportDiff = {
      added: [],
      updated: [],
      deleted: [],
      unchangedCount: 0,
      skipped: [],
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
    const existingItems =
      options.duplicateAction === 'overwrite'
        ? await this.repository.findTsumeshogiByIds([
            ...new Set([...existingBySfen.values(), ...existingByKey.values()]),
          ])
        : new Map<string, TsumeshogiExportItem>()

    // 上書きでは、局面（sfen）が同じ問題を先に決める。番号が同じでも、その問題が局面の一致で
    // ファイルの別の番号へ移るなら、この番号の問題は新しく足す（同じ1問を2回上書きしない）
    const claimedBySfen = new Set(items.flatMap((item) => existingBySfen.get(item.sfen) ?? []))
    const writes: TsumeshogiWrite[] = []
    for (const item of items) {
      // sfenまたは(moveCount, problemNumber)で既存レコードを検索
      const existingIdBySfen = existingBySfen.get(item.sfen)
      const keyStr = `${item.moveCount}:${item.problemNumber}`
      const holderOfKey = existingByKey.get(keyStr)
      const existingIdByKey =
        options.duplicateAction === 'overwrite' && holderOfKey && claimedBySfen.has(holderOfKey)
          ? undefined
          : holderOfKey
      const existingId = existingIdBySfen || existingIdByKey
      const entry = {
        label: tsumeshogiLabel(item),
        moveCount: item.moveCount,
        problemNumber: item.problemNumber,
      }

      if (existingId) {
        // 重複あり
        if (options.duplicateAction === 'skip') {
          result.skipped++
          diff.skipped.push(entry)
        } else {
          // overwrite: sfenも更新するためupdateを使用
          const existing = existingItems.get(existingId)
          const changes = existing ? tsumeshogiChanges(existing, item) : ['局面']
          if (changes.length > 0) {
            diff.updated.push({ ...entry, changes })
          } else {
            diff.unchangedCount++
          }
          writes.push({ item, existingId })
          result.updated++
        }
      } else {
        // 新規
        diff.added.push(entry)
        writes.push({ item, existingId: null })
        result.created++
      }
    }

    // 書く前に（dry run でも）、取り込んだあとで手数・問題番号や局面が重ならないかを確かめる
    assertNoTsumeshogiConflict(writes, existingByKey)
    // 番号の入れ替えがあっても途中で止まらないよう、まとめて1つのトランザクションで書く
    if (!dryRun && writes.length > 0) await this.repository.writeTsumeshogiImport(writes)

    return { ...result, dryRun, diff }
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
        key: course.key,
        order: course.order,
        title: course.title,
        description: course.description,
        status: course.status as 'draft' | 'published' | 'archived',
        sections: course.sections.map((section) => ({
          key: section.key,
          order: section.order,
          title: section.title,
          lessons: section.lessons.map((lesson) => ({
            key: lesson.key,
            order: lesson.order,
            title: lesson.title,
            kind: normalizeLessonKind(lesson.kind),
            // 決めたときだけ書く（null は自動。今までのファイルと同じ形のまま）
            ...(lesson.heartCost !== null && { heartCost: lesson.heartCost }),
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
    run: ImportRunOptions = {},
  ): Promise<LessonImportResult> {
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
    return this.importLessonFromData(data.items, options, run)
  }

  /**
   * レッスンをデータからインポート（アップロードファイル用）
   * トランザクション内で実行し、N+1対策済み
   * dryRun のときは読むだけで書き込まず、結果と差分（足す・変わる・消える）だけを返す
   */
  async importLessonFromData(
    courses: CourseExport[],
    options: ImportOptions = { duplicateAction: 'skip' },
    { dryRun = false }: ImportRunOptions = {},
  ): Promise<LessonImportResult> {
    const run = async (repo: BackupRepository): Promise<LessonImportResult> => {
      const result: ImportResult = {
        total: courses.length,
        created: 0,
        updated: 0,
        skipped: 0,
      }
      const diff = emptyLessonDiff()
      const deletedLessonIds: string[] = []
      const allLearners = new Map<string, Set<string>>()

      const ctx = await this.loadKeyContext(repo, courses)
      const courseMatches = matchCourses(ctx.courseIndex, courses)
      // 順番は重複できない。key で照らし合わせて順番が変わるコースは、空いているときだけ動かす
      const takenOrders = new Set(ctx.courseIndex.map((c) => c.order))

      for (const [i, course] of courses.entries()) {
        const existing = courseMatches[i]
        const input = this.convertCourseExportToInput(course)

        if (existing) {
          // 重複あり
          if (options.duplicateAction === 'skip') {
            result.skipped++
            diff.courses.skipped.push({ course: course.title, title: course.title })
            continue
          }
          // overwrite: セクション・レッスンの ID を変えずに中身を入れ替える
          // （消して作り直すと ID が変わり、利用者の学習記録・ロックの状態が消えるため）
          const structure = await repo.findCourseStructure(existing.id)
          const plan = this.planCourseOverwrite(structure, input, { ...ctx, courseId: existing.id })
          if (input.key && input.key !== existing.key) plan.key = input.key
          if (existing.order !== course.order && !takenOrders.has(course.order)) {
            plan.order = course.order
            takenOrders.delete(existing.order)
            takenOrders.add(course.order)
          }
          const current = await repo.findCourseForDiff(existing.id)
          if (current) {
            const existingLessonIds = current.sections.flatMap((s) => s.lessons.map((l) => l.id))
            const learners = await repo.findLessonLearners([
              ...existingLessonIds,
              ...plan.restoreIds,
            ])
            deletedLessonIds.push(...addOverwriteToDiff(diff, current, plan, learners))
            for (const [lessonId, users] of learners) allLearners.set(lessonId, users)
          }
          if (!dryRun) await repo.overwriteCourseInPlace(existing.id, plan)
          result.updated++
        } else {
          // 新規
          if (takenOrders.has(course.order)) {
            throw new AppError('IMPORT_KEY_CONFLICT', {
              course: course.title,
              reason: `順番 ${course.order} のコースが、別の key ですでにあります`,
            })
          }
          takenOrders.add(course.order)
          const restoreIds = this.applyRestoreIds(input, { ...ctx, courseId: null })
          const learners = await repo.findLessonLearners(restoreIds)
          addCourseToDiff(diff, input, learners)
          if (!dryRun) await repo.createCourseWithNested(input)
          result.created++
        }
      }

      diff.deletedLessonLearnerCount = countDistinctLearners(deletedLessonIds, allLearners)
      return { ...result, dryRun, diff }
    }

    // 試しに取り込むときは書き込まないので、トランザクションも要らない
    return dryRun ? run(this.repository) : this.repository.runInTransaction(run)
  }

  /** 取り込むファイルの key が、DB のどこにあるか（コース・セクション・レッスン・消したレッスンの控え） */
  private async loadKeyContext(
    repo: BackupRepository,
    courses: CourseExport[],
  ): Promise<KeyContext> {
    const sectionKeys = courses.flatMap((c) => c.sections.flatMap((s) => s.key ?? []))
    const lessonKeys = courses.flatMap((c) =>
      c.sections.flatMap((s) => s.lessons.flatMap((l) => l.key ?? [])),
    )
    const [courseIndex, sectionOwners, lessonOwners, tombstones] = await Promise.all([
      repo.findCourseIndex(),
      repo.findSectionKeyOwners(sectionKeys),
      repo.findLessonKeyOwners(lessonKeys),
      repo.findLessonTombstones(lessonKeys),
    ])
    return {
      courseIndex,
      sectionOwners,
      lessonOwners,
      tombstones,
      sectionKeys: new Set(sectionKeys),
      lessonKeys: new Set(lessonKeys),
    }
  }

  /**
   * 新しく作るレッスンに、もとの ID を付ける（消したレッスンの控え・同じコースの別の場所にあるレッスン）
   * ほかのコースにある key は、どちらのものか決められないので取り込まない
   * @returns 付けた ID
   */
  private applyRestoreIds(
    input: { title: string; sections: CourseCreateInput['sections'] },
    ctx: KeyContext & { courseId: string | null },
    isNew: (
      lesson: CourseCreateInput['sections'][number]['lessons'][number],
      si: number,
      li: number,
    ) => boolean = () => true,
  ): string[] {
    const restoreIds: string[] = []
    input.sections.forEach((section, si) => {
      // ほかのコースにあるセクションの key は使わない（DB が新しく作る）
      const sectionOwner = section.key ? ctx.sectionOwners.get(section.key) : undefined
      if (sectionOwner && sectionOwner.courseId !== ctx.courseId) section.key = undefined

      section.lessons.forEach((lesson, li) => {
        if (!lesson.key || !isNew(lesson, si, li)) return
        const owner = ctx.lessonOwners.get(lesson.key)
        if (owner && owner.courseId !== ctx.courseId) {
          throw new AppError('IMPORT_KEY_CONFLICT', {
            course: input.title,
            lesson: lesson.title,
            reason: `key「${lesson.key}」のレッスンが、ほかのコースにあります`,
          })
        }
        const restoreId = owner?.id ?? ctx.tombstones.get(lesson.key)
        if (restoreId) {
          lesson.restoreId = restoreId
          restoreIds.push(restoreId)
        }
      })
    })
    return restoreIds
  }

  /**
   * 上書きの計画を立てる: 取り込むセクション・レッスンを、いまの DB のものと対応づける
   * （対応づけの決まりは backup.merge.ts。key が同じものを先に、key がなければ名前・順番で）
   */
  planCourseOverwrite(
    structure: CourseStructure,
    input: CourseCreateInput,
    ctx: KeyContext & { courseId: string | null } = emptyKeyContext(),
  ): CourseOverwriteInput {
    const knownSectionKeys = new Set(ctx.sectionOwners.keys())
    const knownLessonKeys = new Set([...ctx.lessonOwners.keys(), ...ctx.tombstones.keys()])
    const sectionMatch = matchItems(structure.sections, input.sections, {
      claimedKeys: ctx.sectionKeys,
      knownKeys: knownSectionKeys,
    })
    const deleteLessonIds: string[] = []
    const lessonMatches = input.sections.map((section, i) => {
      const existingId = sectionMatch.matchedIds[i] ?? null
      const existingLessons = structure.sections.find((s) => s.id === existingId)?.lessons ?? []
      const match = matchItems(existingLessons, section.lessons, {
        claimedKeys: ctx.lessonKeys,
        knownKeys: knownLessonKeys,
      })
      deleteLessonIds.push(...match.unusedIds)
      return match
    })

    const restoreIds = this.applyRestoreIds(
      input,
      ctx,
      (_lesson, si, li) => (lessonMatches[si]?.matchedIds[li] ?? null) === null,
    )

    const sections = input.sections.map((section, i) => ({
      existingId: sectionMatch.matchedIds[i] ?? null,
      key: section.key,
      order: section.order,
      title: section.title,
      lessons: section.lessons.map((lesson, j) => {
        const existingId = lessonMatches[i]?.matchedIds[j] ?? null
        return {
          existingId,
          key: lesson.key,
          ...(existingId === null && lesson.restoreId && { restoreId: lesson.restoreId }),
          order: lesson.order,
          title: lesson.title,
          kind: lesson.kind,
          heartCost: lesson.heartCost,
          problems: lesson.problems,
        }
      }),
    }))

    return {
      title: input.title,
      description: input.description,
      status: input.status,
      sections,
      deleteSectionIds: sectionMatch.unusedIds,
      deleteLessonIds,
      restoreIds,
    }
  }

  /**
   * CourseExportをCourseCreateInputに変換
   */
  private convertCourseExportToInput(course: CourseExport): CourseCreateInput {
    return {
      key: course.key,
      order: course.order,
      title: course.title,
      description: course.description,
      status: course.status,
      sections: course.sections.map((section) => ({
        key: section.key,
        order: section.order,
        title: section.title,
        lessons: section.lessons.map((lesson) => ({
          key: lesson.key,
          order: lesson.order,
          title: lesson.title,
          kind: lesson.kind,
          heartCost: lesson.heartCost ?? null,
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

/**
 * 取り込んだあとの状態で、同じ手数・問題番号（または同じ局面）の問題が2つにならないかを確かめる。
 *
 * - ファイルの中で、同じ手数・問題番号か同じ局面が2回出てくる
 * - ファイルの2つの問題が、DB の同じ1問を上書きする
 * - ファイルの問題の番号に、DB の別の問題（ファイルで上書きしない問題）がいる
 *
 * どれも書き込むと途中でぶつかるので、何も書かずにエラーにする。
 */
function assertNoTsumeshogiConflict(
  writes: TsumeshogiWrite[],
  existingByKey: Map<string, string>,
): void {
  const conflict = (item: TsumeshogiExportItem, reason: string) =>
    new AppError('TSUMESHOGI_IMPORT_CONFLICT', { problem: tsumeshogiLabel(item), reason })

  const overwrittenIds = new Set<string>()
  const keys = new Set<string>()
  const sfens = new Set<string>()
  for (const { item, existingId } of writes) {
    if (existingId) {
      if (overwrittenIds.has(existingId)) {
        throw conflict(
          item,
          'ファイルの別の問題と同じ問題（局面か番号が同じ）を上書きしようとしています',
        )
      }
      overwrittenIds.add(existingId)
    }
    const key = `${item.moveCount}:${item.problemNumber}`
    if (keys.has(key))
      throw conflict(item, 'ファイルの中に同じ手数・問題番号の問題がもう1つあります')
    keys.add(key)
    if (sfens.has(item.sfen)) throw conflict(item, 'ファイルの中に同じ局面の問題がもう1つあります')
    sfens.add(item.sfen)
  }
  for (const { item, existingId } of writes) {
    const holder = existingByKey.get(`${item.moveCount}:${item.problemNumber}`)
    if (holder && holder !== existingId && !overwrittenIds.has(holder)) {
      throw conflict(
        item,
        'この番号には、ファイルにない別の局面の問題があります（その問題を先に動かすか消してください）',
      )
    }
  }
}
