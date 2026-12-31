/**
 * ユーザーの一覧ページ（見るだけ）
 *
 * 名前・メールで検索し、登録日・最後に使った日・名前で並べ替える。
 * ゲスト（ログインせずに始めた人）には印を付け、「すべて・登録した人・ゲスト」で絞り込める。
 * 条件は URL のクエリに残す（ほかの画面から戻ってきても同じ一覧になる）。
 */

import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import {
  type PagePagination,
  type UserKindFilter,
  type UserListItem,
  type UserSortKey,
  getUsers,
} from '../../api/users'
import { GuestBadge } from '../../components/users/GuestBadge'
import {
  formatDate,
  formatRelative,
  formatUntil,
  nextSort,
  parseUsersQuery,
} from '../../lib/users/format'

const KIND_OPTIONS: { value: UserKindFilter | undefined; label: string }[] = [
  { value: undefined, label: 'すべて' },
  { value: 'registered', label: '登録した人' },
  { value: 'guest', label: 'ゲスト' },
]

function SortHeader({
  label,
  sortKey,
  current,
  onSort,
  className = '',
}: {
  label: string
  sortKey: UserSortKey
  current: { sort: UserSortKey; order: 'asc' | 'desc' }
  onSort: (key: UserSortKey) => void
  className?: string
}) {
  const active = current.sort === sortKey
  return (
    <th className={`py-2.5 ${className}`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 hover:text-slate-800 ${active ? 'text-slate-800' : ''}`}
      >
        {label}
        <span className={`text-[10px] ${active ? '' : 'text-slate-300'}`}>
          {active && current.order === 'asc' ? '▲' : '▼'}
        </span>
      </button>
    </th>
  )
}

export function UserList() {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = useMemo(() => parseUsersQuery(searchParams), [searchParams])

  const [items, setItems] = useState<UserListItem[]>([])
  const [pagination, setPagination] = useState<PagePagination | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchText, setSearchText] = useState(query.q ?? '')

  useEffect(() => {
    setSearchText(query.q ?? '')
  }, [query.q])

  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace: true })
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await getUsers(query)
      setItems(result.data)
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ユーザーの取得に失敗しました')
    } finally {
      setLoading(false)
    }
  }, [query])

  useEffect(() => {
    load()
  }, [load])

  const onSearch = (e: FormEvent) => {
    e.preventDefault()
    update({ q: searchText.trim() || undefined, page: undefined })
  }

  const onSort = (key: UserSortKey) => {
    const next = nextSort(query, key)
    update({ sort: next.sort, order: next.order, page: undefined })
  }

  const goPage = (page: number) => update({ page: page > 1 ? String(page) : undefined })

  const now = new Date()

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">ユーザー</h1>
          <p className="mt-1 text-sm text-slate-500">
            ユーザーの一覧（見るだけ）。名前を押すと中身を見られます。ゲストはログインせずに始めた人
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="px-3 py-1.5 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
        >
          再読み込み
        </button>
      </div>

      <form
        onSubmit={onSearch}
        className="mb-4 bg-white rounded-xl border border-slate-200 px-5 py-4 flex items-center gap-3"
      >
        <span className="text-xs font-medium text-slate-500">検索</span>
        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="名前・メールの一部"
          className="flex-1 max-w-md text-sm border border-slate-200 rounded-lg px-3 py-1.5"
        />
        <button
          type="submit"
          className="px-4 py-1.5 text-sm text-white bg-slate-800 rounded-lg hover:bg-slate-700 transition-colors"
        >
          検索
        </button>
        <fieldset className="ml-4 flex items-center gap-1" aria-label="種類">
          {KIND_OPTIONS.map((option) => {
            const active = query.kind === option.value
            return (
              <button
                key={option.label}
                type="button"
                onClick={() => update({ kind: option.value, page: undefined })}
                aria-pressed={active}
                className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                  active
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {option.label}
              </button>
            )
          })}
        </fieldset>
        {(query.q || query.kind) && (
          <button
            type="button"
            onClick={() => update({ q: undefined, kind: undefined, page: undefined })}
            className="text-sm text-slate-500 hover:text-slate-800 hover:underline"
          >
            条件を消す
          </button>
        )}
      </form>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 text-sm text-slate-500">
          {loading
            ? '読み込み中…'
            : pagination
              ? `${pagination.total} 人${query.kind === 'guest' ? '（ゲスト）' : query.kind === 'registered' ? '（登録した人）' : ''}${query.q ? `（「${query.q}」で検索）` : ''}`
              : ''}
        </div>

        {error ? (
          <div className="px-5 py-10 text-center text-sm text-red-600">{error}</div>
        ) : !loading && items.length === 0 ? (
          <div className="px-5 py-16 text-center text-sm text-slate-400">
            {query.q || query.kind ? '見つかりませんでした' : 'まだユーザーはいません'}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
              <tr>
                <SortHeader
                  label="名前"
                  sortKey="username"
                  current={query}
                  onSort={onSort}
                  className="px-5"
                />
                <th className="px-3 py-2.5">メール</th>
                <SortHeader
                  label="登録日"
                  sortKey="createdAt"
                  current={query}
                  onSort={onSort}
                  className="px-3 w-28"
                />
                <SortHeader
                  label="最後に使った日"
                  sortKey="lastActiveAt"
                  current={query}
                  onSort={onSort}
                  className="px-3 w-36"
                />
                <th className="px-3 py-2.5 w-32">ハート</th>
                <th className="px-3 py-2.5 w-24">連続記録</th>
                <th className="px-5 py-2.5 w-28 text-right">レッスン完了</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3 whitespace-nowrap">
                    <Link
                      to={`/users/${u.id}`}
                      className="font-medium text-slate-800 hover:text-sky-700 hover:underline"
                    >
                      {u.username ||
                        (u.isAnonymous ? `ゲスト ${u.id.slice(0, 8)}` : `${u.id.slice(0, 8)}…`)}
                    </Link>
                    {u.isAnonymous && <GuestBadge className="ml-2" />}
                    {u.role === 'admin' && (
                      <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-slate-800 text-white">
                        管理者
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-slate-600 break-all">{u.email ?? '—'}</td>
                  <td className="px-3 py-3 text-slate-500 tabular-nums whitespace-nowrap">
                    {formatDate(u.createdAt)}
                  </td>
                  <td
                    className="px-3 py-3 text-slate-600 tabular-nums whitespace-nowrap"
                    title={formatDate(u.lastActiveAt)}
                  >
                    {formatRelative(u.lastActiveAt, now)}
                  </td>
                  <td className="px-3 py-3 tabular-nums whitespace-nowrap">
                    <span className="text-rose-500">♥</span>{' '}
                    <span className="text-slate-800">
                      {u.hearts.current}/{u.hearts.max}
                    </span>
                    {u.hearts.nextRecoveryAt && (
                      <span className="ml-1 text-xs text-slate-400">
                        {formatUntil(u.hearts.nextRecoveryAt, now)}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 tabular-nums whitespace-nowrap">
                    <span className={u.streak.current > 0 ? 'text-orange-600' : 'text-slate-400'}>
                      {u.streak.current}日
                    </span>
                    <span className="ml-1 text-xs text-slate-400">最長{u.streak.longest}</span>
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums text-slate-800">
                    {u.completedLessons}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {pagination && pagination.totalPages > 1 && !error && (
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-sm">
            <span className="text-slate-500">
              {pagination.page} / {pagination.totalPages} ページ
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => goPage(pagination.page - 1)}
                disabled={pagination.page <= 1}
                className="px-3 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              >
                前へ
              </button>
              <button
                type="button"
                onClick={() => goPage(pagination.page + 1)}
                disabled={pagination.page >= pagination.totalPages}
                className="px-3 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              >
                次へ
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
