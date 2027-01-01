/**
 * API のエラーを、どの項目が悪いかまでわかる文にする
 *
 * API は { error: { code, message, details } } を返す。details はたいてい
 * { errors: { 項目: [理由...] } }（Zod の flatten().fieldErrors）か { errors: { content: [...] } }、
 * { message: '...' }。「入力が不正です」だけでは原因がわからないので、理由を並べて出す。
 */

/** 項目名の日本語（知らない項目はそのまま出す） */
const FIELD_LABELS: Record<string, string> = {
  title: 'タイトル',
  description: '説明',
  status: '公開状態',
  kind: '種類',
  sfen: '局面（SFEN）',
  moveTree: '手順',
  content: '中身',
  type: 'ステップの種類',
  instruction: '指示文',
  explanation: '解説',
  orderedIds: '並び順',
  courseId: 'コース',
  sectionId: 'セクション',
  lessonId: 'レッスン',
  items: '項目',
  meta: 'ファイルの情報',
  duplicateAction: '重複時の動作',
  dryRun: '試しに取り込む',
  filename: 'ファイル名',
  minVersion: '最低バージョン',
  recommendedVersion: '推奨バージョン',
  storeUrl: 'ストアの URL',
  platform: 'プラットフォーム',
  message: '表示する文',
}

function label(field: string): string {
  return FIELD_LABELS[field] ?? field
}

function toLines(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(toLines)
  return []
}

/** details から「項目: 理由」の行を作る */
export function formatErrorDetails(details: unknown): string[] {
  if (!details || typeof details !== 'object') return []
  const lines: string[] = []
  const record = details as Record<string, unknown>
  if (typeof record.message === 'string') lines.push(record.message)

  const errors = record.errors
  if (errors && typeof errors === 'object' && !Array.isArray(errors)) {
    for (const [field, reasons] of Object.entries(errors as Record<string, unknown>)) {
      for (const reason of toLines(reasons)) lines.push(`${label(field)}: ${reason}`)
    }
  } else {
    for (const reason of toLines(errors)) lines.push(reason)
  }

  // Fastify のスキーマ検証（details が配列で、各要素に message と instancePath）
  if (Array.isArray(details)) {
    for (const item of details) {
      if (item && typeof item === 'object' && typeof item.message === 'string') {
        const path = typeof item.instancePath === 'string' ? item.instancePath : ''
        lines.push(path ? `${path}: ${item.message}` : item.message)
      }
    }
  }
  return [...new Set(lines)]
}

/** エラーを alert やメッセージに出す文にする（message と、悪い項目の一覧） */
export function formatApiError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback
  const details = formatErrorDetails((error as { details?: unknown }).details)
  const head = error.message || fallback
  if (details.length === 0) return head
  return [head, ...details.map((line) => `・${line}`)].join('\n')
}
