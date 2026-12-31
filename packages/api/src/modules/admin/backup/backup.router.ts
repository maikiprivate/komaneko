/**
 * バックアップ管理APIルーター
 *
 * 管理者専用のデータバックアップ・リストア機能。
 */

import type { FastifyInstance } from 'fastify'

import { prisma } from '../../../db/client.js'
import { AppError } from '../../../shared/errors/AppError.js'
import { createAdminMiddleware } from '../../../shared/middleware/admin.middleware.js'
import { createAuthMiddleware } from '../../../shared/middleware/auth.middleware.js'
import { getAuthenticatedUserId } from '../../../shared/utils/getAuthenticatedUserId.js'
import { createAuthRepository } from '../../auth/auth.repository.js'
import { createBackupRepository } from './backup.repository.js'
import {
  type ImportOptions,
  lessonFullExportSchema,
  lessonImportRequestSchema,
  tsumeshogiExportSchema,
  tsumeshogiImportRequestSchema,
  uploadImportQuerySchema,
} from './backup.schema.js'
import { BackupService } from './backup.service.js'
import { backupFileExists, getDriver, readBackupFileContent } from './backup.storage.js'

/**
 * アップロードで受け付ける本文の大きさの上限。
 * Fastify の既定は 1 MiB で、レッスン全体のエクスポートはコースが増えるといずれこえる
 * （2026-12 時点で1章あたり 60〜120 KB。サーバーに保存するファイルは整形済みでその約2〜3倍）
 */
const UPLOAD_BODY_LIMIT = 10 * 1024 * 1024

/**
 * アップロードのオプション（クエリの duplicateAction・dryRun）を読む。
 * 打ち間違いを黙って skip にすると、上書きしたつもりで何も変わらないので 400 にする
 */
function parseUploadOptions(query: unknown): { options: ImportOptions; dryRun: boolean } {
  const result = uploadImportQuerySchema.safeParse(query ?? {})
  if (!result.success) {
    throw new AppError('INVALID_INPUT', {
      message: 'duplicateAction は skip か overwrite、dryRun は true か false を指定してください',
      errors: result.error.flatten().fieldErrors,
    })
  }
  return { options: { duplicateAction: result.data.duplicateAction }, dryRun: result.data.dryRun }
}

/** レスポンス用のタイムスタンプを生成 */
function getMeta() {
  return { timestamp: new Date().toISOString() }
}

export async function adminBackupRouter(app: FastifyInstance) {
  // 依存関係の初期化
  const authRepository = createAuthRepository(prisma)
  const authMiddleware = createAuthMiddleware(authRepository)
  const adminMiddleware = createAdminMiddleware(authRepository)
  const backupRepository = createBackupRepository(prisma)
  const backupService = new BackupService(backupRepository)
  // 保存先の設定（BACKUP_STORAGE・BACKUP_DIR）が間違っていれば、起動時に止める
  getDriver()

  // 認証・認可フック: 全エンドポイントで管理者権限必須
  app.addHook('preHandler', async (request) => {
    // 認証
    request.user = await authMiddleware.authenticate(request.headers.authorization)
    // 管理者認可
    const userId = getAuthenticatedUserId(request)
    await adminMiddleware.authorize(userId)
  })

  // ===========================================================================
  // ファイル管理
  // ===========================================================================

  /**
   * GET /files - バックアップファイル一覧取得
   */
  app.get('/files', async (_request, reply) => {
    const files = await backupService.listFiles()
    return reply.send({ data: files, meta: getMeta() })
  })

  /**
   * DELETE /files/:filename - バックアップファイル削除
   */
  app.delete<{ Params: { filename: string } }>('/files/:filename', async (request, reply) => {
    await backupService.deleteFile(request.params.filename)
    return reply.status(204).send()
  })

  /**
   * GET /files/:filename/download - バックアップファイルダウンロード
   */
  app.get<{ Params: { filename: string } }>('/files/:filename/download', async (request, reply) => {
    const { filename } = request.params

    const exists = await backupFileExists(filename)
    if (!exists) {
      throw new AppError('BACKUP_FILE_NOT_FOUND')
    }

    // 保存先を差し替えられるように、パスでなく中身を読んで返す（数 MB までなので十分）
    const content = await readBackupFileContent(filename)

    return reply
      .header('Content-Type', 'application/json')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .send(content)
  })

  // ===========================================================================
  // 詰将棋
  // ===========================================================================

  /**
   * POST /tsumeshogi/export - 詰将棋エクスポート
   */
  app.post('/tsumeshogi/export', async (_request, reply) => {
    const result = await backupService.exportTsumeshogi()
    return reply.status(201).send({ data: result, meta: getMeta() })
  })

  /**
   * POST /tsumeshogi/import - 詰将棋インポート
   *
   * ボディに filename を指定して、サーバー上のファイルからインポートする。
   * （ファイルを送って取り込むのは /tsumeshogi/import/upload）
   */
  app.post('/tsumeshogi/import', async (request, reply) => {
    // リクエストボディをパース
    const parseResult = tsumeshogiImportRequestSchema.safeParse(request.body)
    if (!parseResult.success) {
      throw new AppError('INVALID_INPUT', {
        errors: parseResult.error.flatten().fieldErrors,
      })
    }

    const { filename, options, dryRun } = parseResult.data
    const importOptions = options ?? { duplicateAction: 'skip' }

    if (filename) {
      // サーバー上のファイルからインポート（dryRun なら書き込まずに差分だけ）
      const result = await backupService.importTsumeshogi(filename, importOptions, { dryRun })
      return reply.send({ data: result, meta: getMeta() })
    }

    // ファイルがアップロードされていない場合はエラー
    throw new AppError('INVALID_INPUT', {
      message: 'filename か file のいずれかを指定してください',
    })
  })

  /**
   * POST /tsumeshogi/import/upload - 詰将棋インポート（ファイルアップロード）
   *
   * 管理画面はファイルを読んで JSON の本文（application/json）で送る。
   * multipart/form-data は受け付けず、415 UNSUPPORTED_MEDIA_TYPE を返す
   */
  app.post(
    '/tsumeshogi/import/upload',
    { bodyLimit: UPLOAD_BODY_LIMIT },
    async (request, reply) => {
      // JSONボディとしてデータを受け取る
      const parseResult = tsumeshogiExportSchema.safeParse(request.body)
      if (!parseResult.success) {
        throw new AppError('INVALID_INPUT', {
          errors: parseResult.error.flatten().fieldErrors,
        })
      }

      // オプションはクエリパラメータから取得
      const { options, dryRun } = parseUploadOptions(request.query)

      const result = await backupService.importTsumeshogiFromData(parseResult.data.items, options, {
        dryRun,
      })
      return reply.send({ data: result, meta: getMeta() })
    },
  )

  // ===========================================================================
  // レッスン
  // ===========================================================================

  /**
   * POST /lesson/export - レッスンエクスポート
   */
  app.post('/lesson/export', async (_request, reply) => {
    const result = await backupService.exportLesson()
    return reply.status(201).send({ data: result, meta: getMeta() })
  })

  /**
   * POST /lesson/import - レッスンインポート
   */
  app.post('/lesson/import', async (request, reply) => {
    const parseResult = lessonImportRequestSchema.safeParse(request.body)
    if (!parseResult.success) {
      throw new AppError('INVALID_INPUT', {
        errors: parseResult.error.flatten().fieldErrors,
      })
    }

    const { filename, options, dryRun } = parseResult.data
    const importOptions = options ?? { duplicateAction: 'skip' }

    if (filename) {
      const result = await backupService.importLesson(filename, importOptions, { dryRun })
      return reply.send({ data: result, meta: getMeta() })
    }

    throw new AppError('INVALID_INPUT', {
      message: 'filename か file のいずれかを指定してください',
    })
  })

  /**
   * POST /lesson/import/upload - レッスンインポート（ファイルアップロード）
   *
   * 管理画面はファイルを読んで JSON の本文（application/json）で送る。
   * multipart/form-data は受け付けず、415 UNSUPPORTED_MEDIA_TYPE を返す
   */
  app.post('/lesson/import/upload', { bodyLimit: UPLOAD_BODY_LIMIT }, async (request, reply) => {
    const parseResult = lessonFullExportSchema.safeParse(request.body)
    if (!parseResult.success) {
      throw new AppError('INVALID_INPUT', {
        errors: parseResult.error.flatten().fieldErrors,
      })
    }

    const { options, dryRun } = parseUploadOptions(request.query)

    const result = await backupService.importLessonFromData(parseResult.data.items, options, {
      dryRun,
    })
    return reply.send({ data: result, meta: getMeta() })
  })
}
