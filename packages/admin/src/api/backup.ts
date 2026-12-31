/**
 * バックアップ管理APIクライアント
 */

import { API_BASE_URL, apiRequest } from './client'

// =============================================================================
// 型定義
// =============================================================================

/** バックアップファイル情報 */
export interface BackupFileInfo {
  filename: string
  type: 'tsumeshogi' | 'lesson' | 'unknown'
  size: number
  createdAt: string
}

/** エクスポート結果 */
export interface ExportResult {
  filename: string
  count: number
}

/** インポート結果 */
export interface ImportResult {
  total: number
  created: number
  updated: number
  skipped: number
}

/** インポートオプション */
export type DuplicateAction = 'skip' | 'overwrite'

/** 差分の1件（レッスン） */
export interface LessonDiffEntry {
  course: string
  section?: string
  title: string
}

/** レッスンの取り込みの差分（足す・変わる・消える） */
export interface LessonImportDiff {
  courses: {
    added: LessonDiffEntry[]
    updated: LessonDiffEntry[]
    unchanged: LessonDiffEntry[]
    skipped: LessonDiffEntry[]
  }
  sections: {
    added: LessonDiffEntry[]
    updated: LessonDiffEntry[]
    deleted: LessonDiffEntry[]
    unchangedCount: number
  }
  lessons: {
    /** restored: 消したレッスンを、もとの ID で作り直す（記録が戻る） */
    added: (LessonDiffEntry & { restored?: boolean; restoredLearnerCount?: number })[]
    updated: LessonDiffEntry[]
    deleted: (LessonDiffEntry & { learnerCount: number })[]
    unchangedCount: number
  }
  /** 消えるレッスンのどれかに学習記録を持つ人の数 */
  deletedLessonLearnerCount: number
}

/** 差分の1件（詰将棋） */
export interface TsumeshogiDiffItem {
  label: string
  moveCount: number
  problemNumber: number
}

/** 詰将棋の取り込みの差分 */
export interface TsumeshogiImportDiff {
  added: TsumeshogiDiffItem[]
  updated: (TsumeshogiDiffItem & { changes: string[] })[]
  deleted: TsumeshogiDiffItem[]
  unchangedCount: number
  skipped: TsumeshogiDiffItem[]
}

/** 取り込みの結果（dryRun なら書き込んでいない） */
export interface LessonImportResult extends ImportResult {
  dryRun: boolean
  diff: LessonImportDiff
}

export interface TsumeshogiImportResult extends ImportResult {
  dryRun: boolean
  diff: TsumeshogiImportDiff
}

/** 取り込みの実行のしかた */
export interface ImportRunOptions {
  /** true なら書き込まず、結果と差分だけを返す（試しに取り込む） */
  dryRun?: boolean
}

// =============================================================================
// ファイル管理
// =============================================================================

/**
 * バックアップファイル一覧を取得
 */
export async function getBackupFiles(): Promise<BackupFileInfo[]> {
  return apiRequest<BackupFileInfo[]>('/api/admin/backup/files')
}

/**
 * バックアップファイルを削除
 */
export async function deleteBackupFile(filename: string): Promise<void> {
  return apiRequest<void>(`/api/admin/backup/files/${encodeURIComponent(filename)}`, {
    method: 'DELETE',
  })
}

/**
 * バックアップファイルをダウンロード
 *
 * セキュリティのため、トークンはAuthorizationヘッダーで送信し、
 * レスポンスをBlobとして受け取ってダウンロードを開始します。
 */
export async function downloadBackupFile(filename: string): Promise<void> {
  const token = localStorage.getItem('token')
  const url = `${API_BASE_URL}/api/admin/backup/files/${encodeURIComponent(filename)}/download`

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  })

  if (!response.ok) {
    throw new Error('ダウンロードに失敗しました')
  }

  // Blobとしてレスポンスを取得
  const blob = await response.blob()

  // ダウンロードリンクを作成してクリック
  const downloadUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = downloadUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(downloadUrl)
}

/**
 * バックアップファイルの中身を JSON で読む（駒塾の中身の「くらべる相手」に使う）
 */
export async function readBackupFileJson(filename: string): Promise<unknown> {
  const token = localStorage.getItem('token')
  const url = `${API_BASE_URL}/api/admin/backup/files/${encodeURIComponent(filename)}/download`
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) {
    throw new Error('バックアップファイルを読めませんでした')
  }
  return response.json()
}

// =============================================================================
// 詰将棋
// =============================================================================

/**
 * 詰将棋をエクスポート
 */
export async function exportTsumeshogi(): Promise<ExportResult> {
  return apiRequest<ExportResult>('/api/admin/backup/tsumeshogi/export', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

/**
 * 詰将棋をインポート（サーバー上のファイルから）
 */
export async function importTsumeshogiFromFile(
  filename: string,
  duplicateAction: DuplicateAction = 'skip',
  { dryRun = false }: ImportRunOptions = {},
): Promise<TsumeshogiImportResult> {
  return apiRequest<TsumeshogiImportResult>('/api/admin/backup/tsumeshogi/import', {
    method: 'POST',
    body: JSON.stringify({
      filename,
      options: { duplicateAction },
      dryRun,
    }),
  })
}

/**
 * 詰将棋をインポート（アップロードデータから）
 */
export async function importTsumeshogiFromUpload(
  data: unknown,
  duplicateAction: DuplicateAction = 'skip',
  { dryRun = false }: ImportRunOptions = {},
): Promise<TsumeshogiImportResult> {
  return apiRequest<TsumeshogiImportResult>(
    `/api/admin/backup/tsumeshogi/import/upload?duplicateAction=${duplicateAction}&dryRun=${dryRun}`,
    {
      method: 'POST',
      body: JSON.stringify(data),
    },
  )
}

// =============================================================================
// レッスン
// =============================================================================

/**
 * レッスンをエクスポート
 */
export async function exportLesson(): Promise<ExportResult> {
  return apiRequest<ExportResult>('/api/admin/backup/lesson/export', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

/**
 * レッスンをインポート（サーバー上のファイルから）
 */
export async function importLessonFromFile(
  filename: string,
  duplicateAction: DuplicateAction = 'skip',
  { dryRun = false }: ImportRunOptions = {},
): Promise<LessonImportResult> {
  return apiRequest<LessonImportResult>('/api/admin/backup/lesson/import', {
    method: 'POST',
    body: JSON.stringify({
      filename,
      options: { duplicateAction },
      dryRun,
    }),
  })
}

/**
 * レッスンをインポート（アップロードデータから）
 */
export async function importLessonFromUpload(
  data: unknown,
  duplicateAction: DuplicateAction = 'skip',
  { dryRun = false }: ImportRunOptions = {},
): Promise<LessonImportResult> {
  return apiRequest<LessonImportResult>(
    `/api/admin/backup/lesson/import/upload?duplicateAction=${duplicateAction}&dryRun=${dryRun}`,
    {
      method: 'POST',
      body: JSON.stringify(data),
    },
  )
}
