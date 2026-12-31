/**
 * 飛び級テストの結果一覧の表示の決まり
 */

import { SKIP_TEST_STATUSES, type SkipTestStatus } from '@komaneko/shared'

const STATUS_LABELS: Record<SkipTestStatus, string> = {
  in_progress: '受験中',
  passed: '合格',
  failed: '不合格',
}

function isStatus(value: unknown): value is SkipTestStatus {
  return typeof value === 'string' && (SKIP_TEST_STATUSES as readonly string[]).includes(value)
}

/** 状態の表示。不合格で全部答えていなければ「途中でやめた」 */
export function attemptStatusLabel(attempt: {
  status: string
  answeredCount: number
  questionCount: number
}): string {
  if (!isStatus(attempt.status)) return attempt.status
  if (attempt.status === 'failed' && attempt.answeredCount < attempt.questionCount) {
    return '不合格（途中でやめた）'
  }
  return STATUS_LABELS[attempt.status]
}

/** 「9 / 10 問」 */
export function scoreLabel(attempt: { correctCount: number; questionCount: number }): string {
  return `${attempt.correctCount} / ${attempt.questionCount} 問`
}

/** URL のクエリから絞り込みを読む（知らない値は捨てる） */
export function parseSkipTestFilter(params: URLSearchParams): {
  courseId?: string
  status?: SkipTestStatus
} {
  const courseId = params.get('courseId')
  const status = params.get('status')
  return {
    ...(courseId && { courseId }),
    ...(isStatus(status) && { status }),
  }
}

/** 取り込むファイルの中身を確かめる（形が違えば理由を返す） */
export function checkSkipTestFile(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return 'JSON のオブジェクトではありません'
  const meta = (data as { meta?: { type?: unknown } }).meta
  if (meta?.type !== 'skipTest') {
    return '飛び級テストの問題のファイル（meta.type が skipTest）ではありません'
  }
  const items = (data as { items?: unknown }).items
  if (!Array.isArray(items) || items.length === 0) return '章（items）がありません'
  return null
}
