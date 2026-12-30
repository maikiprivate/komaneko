/**
 * バックアップファイルストレージ
 *
 * バックアップファイルの保存・読み込み。保存先は「ドライバー」で差し替えられる。
 * ローカルのディレクトリ（BACKUP_DIR、既定は packages/api/backups）か、
 * S3 互換のオブジェクトストレージ（BACKUP_STORAGE=s3。本番は Tigris。backup.storage.s3.ts）。
 *
 * 本番（Fly.io）では、ローカルのディレクトリはコンテナの中なのでデプロイのたびに消える。
 * 保存先の案は docs/designs/admin-backup.md の「保存先」を参照。
 * Fly Volume を使うときは BACKUP_DIR をマウント先に向けるだけでよい。
 */

import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createS3StorageDriverFromEnv } from './backup.storage.s3.js'

/** バックアップファイル情報 */
export interface BackupFileInfo {
  filename: string
  type: 'tsumeshogi' | 'lesson' | 'unknown'
  size: number
  createdAt: Date
}

/** 保存先のドライバー。filename は検証済みの、パスを含まない名前 */
export interface BackupStorageDriver {
  list(): Promise<BackupFileInfo[]>
  write(filename: string, content: string): Promise<void>
  read(filename: string): Promise<string>
  remove(filename: string): Promise<void>
  exists(filename: string): Promise<boolean>
}

// 既定のバックアップディレクトリ（dist/modules/admin/backup から見て packages/api/backups）
const __dirname = dirname(fileURLToPath(import.meta.url))
const DEFAULT_BACKUP_DIR = join(__dirname, '..', '..', '..', '..', 'backups')

/**
 * ファイル名のバリデーション（パストラバーサル対策）
 * @throws Error 不正なファイル名の場合
 */
export function validateFilename(filename: string): void {
  // 空文字チェック
  if (!filename || filename.trim() === '') {
    throw new Error('ファイル名が空です')
  }

  // パス区切り文字を含む場合は拒否
  if (filename.includes('/') || filename.includes('\\')) {
    throw new Error('ファイル名にパス区切り文字を含めることはできません')
  }

  // ..を含む場合は拒否（親ディレクトリ参照）
  if (filename.includes('..')) {
    throw new Error('ファイル名に".."を含めることはできません')
  }

  // .jsonで終わっていない場合は拒否
  if (!filename.endsWith('.json')) {
    throw new Error('ファイル名は.jsonで終わる必要があります')
  }

  // basenameと一致しない場合は拒否（追加の安全策）
  if (basename(filename) !== filename) {
    throw new Error('不正なファイル名です')
  }
}

/**
 * ファイル名からバックアップタイプを判定
 */
function getBackupType(filename: string): 'tsumeshogi' | 'lesson' | 'unknown' {
  if (filename.startsWith('tsumeshogi-')) return 'tsumeshogi'
  if (filename.startsWith('lesson-')) return 'lesson'
  return 'unknown'
}

/**
 * ローカルのディレクトリに保存するドライバー
 */
export function createLocalStorageDriver(dir: string): BackupStorageDriver {
  const baseDir = resolve(dir)

  const pathOf = (filename: string): string => {
    const filePath = normalize(join(baseDir, filename))
    // 正規化後のパスがバックアップディレクトリ外を指す場合は拒否
    if (dirname(filePath) !== baseDir) {
      throw new Error('不正なファイルパスです')
    }
    return filePath
  }

  const ensureDir = async () => {
    await mkdir(baseDir, { recursive: true })
  }

  return {
    async list() {
      await ensureDir()
      const files = (await readdir(baseDir)).filter((f) => f.endsWith('.json'))
      const infos: BackupFileInfo[] = []
      for (const filename of files) {
        const fileStat = await stat(join(baseDir, filename))
        infos.push({
          filename,
          type: getBackupType(filename),
          size: fileStat.size,
          createdAt: fileStat.birthtime,
        })
      }
      return infos
    },

    async write(filename, content) {
      await ensureDir()
      await writeFile(pathOf(filename), content, 'utf-8')
    },

    async read(filename) {
      return readFile(pathOf(filename), 'utf-8')
    },

    async remove(filename) {
      await unlink(pathOf(filename))
    },

    async exists(filename) {
      try {
        await stat(pathOf(filename))
        return true
      } catch {
        return false
      }
    },
  }
}

/**
 * 環境変数から保存先を選ぶ
 * - BACKUP_STORAGE: local（既定）| s3（Tigris など。BUCKET_NAME と AWS_* を使う）
 * - BACKUP_DIR: local のときのディレクトリ
 */
export function createStorageDriverFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): BackupStorageDriver {
  const kind = env.BACKUP_STORAGE || 'local'
  if (kind === 'local') {
    return createLocalStorageDriver(env.BACKUP_DIR || DEFAULT_BACKUP_DIR)
  }
  if (kind === 's3') {
    return createS3StorageDriverFromEnv(env)
  }
  throw new Error(`BACKUP_STORAGE=${kind} には対応していません（local か s3）`)
}

let driver: BackupStorageDriver | undefined

/**
 * 保存先を用意する。起動時（ルーターの登録時）に呼び、設定の間違いをその場で知らせる
 */
export function getDriver(): BackupStorageDriver {
  driver ??= createStorageDriverFromEnv()
  return driver
}

/** テスト用: 保存先を差し替える（undefined で環境変数から選び直す） */
export function setBackupStorageDriver(next: BackupStorageDriver | undefined): void {
  driver = next
}

/**
 * タイムスタンプ付きファイル名を生成
 */
export function generateFilename(type: 'tsumeshogi' | 'lesson'): string {
  const now = new Date()
  const timestamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15) // YYYYMMDD-HHmmss
  return `${type}-${timestamp}.json`
}

/**
 * バックアップファイル一覧を取得（新しい順）
 */
export async function listBackupFiles(): Promise<BackupFileInfo[]> {
  const files = await getDriver().list()
  return files.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

/**
 * バックアップファイルを保存
 */
export async function saveBackupFile(filename: string, data: unknown): Promise<void> {
  validateFilename(filename)
  await getDriver().write(filename, JSON.stringify(data, null, 2))
}

/**
 * バックアップファイルの中身（文字列）を読む（ダウンロード用）
 */
export async function readBackupFileContent(filename: string): Promise<string> {
  validateFilename(filename)
  return getDriver().read(filename)
}

/**
 * バックアップファイルを読み込み
 * @throws Error ファイル読み込みエラーまたはJSONパースエラー
 */
export async function readBackupFile(filename: string): Promise<unknown> {
  const content = await readBackupFileContent(filename)
  try {
    return JSON.parse(content)
  } catch (err) {
    throw new Error(
      `バックアップファイルの形式が不正です: ${err instanceof SyntaxError ? err.message : '不明なエラー'}`,
    )
  }
}

/**
 * バックアップファイルを削除
 */
export async function deleteBackupFile(filename: string): Promise<void> {
  validateFilename(filename)
  await getDriver().remove(filename)
}

/**
 * バックアップファイルが存在するか確認
 */
export async function backupFileExists(filename: string): Promise<boolean> {
  try {
    validateFilename(filename)
  } catch {
    return false
  }
  return getDriver().exists(filename)
}
