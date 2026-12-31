/**
 * ステータスバッジコンポーネント
 *
 * 公開中（緑）・下書き（黄）・アーカイブ（灰色の点線。箱のしるし）を見分けられるようにする
 */

import type { CourseStatus } from '@komaneko/shared'

export type Status = CourseStatus

interface StatusBadgeProps {
  status: Status
}

const STYLES: Record<Status, string> = {
  published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  draft: 'bg-amber-50 text-amber-700 border-amber-200',
  archived: 'bg-slate-100 text-slate-500 border-slate-400 border-dashed',
}

const LABELS: Record<Status, string> = {
  published: '公開中',
  draft: '下書き',
  archived: 'アーカイブ',
}

export function StatusBadge({ status }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border ${STYLES[status]}`}
    >
      {status === 'archived' ? (
        <svg
          className="w-3 h-3 mr-1"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"
          />
        </svg>
      ) : (
        <span
          className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
            status === 'published' ? 'bg-emerald-500' : 'bg-amber-500'
          }`}
        />
      )}
      {LABELS[status]}
    </span>
  )
}
