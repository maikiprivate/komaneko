/**
 * ユーザー画面・ダッシュボードの表示の決まり
 */

import type { SortOrder, UserKindFilter, UserListQuery, UserSortKey } from '../../api/users'

export const USERS_PER_PAGE = 20

const SORT_KEYS: UserSortKey[] = ['createdAt', 'lastActiveAt', 'username']

const KIND_FILTERS: UserKindFilter[] = ['registered', 'guest']

/** URL のクエリから一覧の条件を読む（知らない値は既定にする） */
export function parseUsersQuery(params: URLSearchParams): UserListQuery {
  const sortParam = params.get('sort')
  const sort = SORT_KEYS.find((k) => k === sortParam) ?? 'createdAt'
  const order: SortOrder = params.get('order') === 'asc' ? 'asc' : 'desc'
  const pageNumber = Number(params.get('page'))
  const page = Number.isInteger(pageNumber) && pageNumber >= 1 ? pageNumber : 1
  const q = params.get('q')?.trim() || undefined
  const kindParam = params.get('kind')
  const kind = KIND_FILTERS.find((k) => k === kindParam)
  return { ...(q && { q }), ...(kind && { kind }), sort, order, page, perPage: USERS_PER_PAGE }
}

/**
 * 見出しを押したときの並べ替え。同じ項目ならむきを変え、ちがう項目なら
 * 日時は新しい順・名前はあいうえお順から始める
 */
export function nextSort(
  current: { sort: UserSortKey; order: SortOrder },
  key: UserSortKey,
): { sort: UserSortKey; order: SortOrder } {
  if (current.sort === key) return { sort: key, order: current.order === 'asc' ? 'desc' : 'asc' }
  return { sort: key, order: key === 'username' ? 'asc' : 'desc' }
}

function jstParts(date: Date) {
  const parts = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? ''
  return {
    date: `${get('year')}/${get('month')}/${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  }
}

/** 日本時間の「2026/12/29」 */
export function formatDate(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return jstParts(d).date
}

/** 日本時間の「2026/12/29 23:05」 */
export function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = jstParts(d)
  return `${p.date} ${p.time}`
}

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** 「3分前」「5時間前」「2日前」（30日をこえたら日付） */
export function formatRelative(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const diff = now.getTime() - d.getTime()
  if (diff < MINUTE) return 'たった今'
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}分前`
  if (diff < DAY) return `${Math.floor(diff / HOUR)}時間前`
  if (diff < 30 * DAY) return `${Math.floor(diff / DAY)}日前`
  return formatDate(iso)
}

/** 次に回復するまで「あと 42分」「あと 1時間5分」 */
export function formatUntil(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '満タン'
  const diff = new Date(iso).getTime() - now.getTime()
  if (Number.isNaN(diff)) return iso
  if (diff <= 0) return 'まもなく'
  const minutes = Math.ceil(diff / MINUTE)
  if (minutes < 60) return `あと${minutes}分`
  return `あと${Math.floor(minutes / 60)}時間${minutes % 60 ? `${minutes % 60}分` : ''}`
}

/** 正解率「75%」（挑戦なしは「—」） */
export function formatRate(rate: number | null): string {
  if (rate === null) return '—'
  return `${Math.round(rate * 100)}%`
}

/** 正解の数から正解率 */
export function rateOf(correct: number, total: number): number | null {
  return total === 0 ? null : correct / total
}

/** 詰将棋の問題の呼び名「3手詰 #12」 */
export function tsumeshogiLabel(row: { moveCount: number | null; problemNumber: number | null }) {
  if (row.moveCount === null || row.problemNumber === null) return '（今はない問題）'
  return `${row.moveCount}手詰 #${row.problemNumber}`
}
