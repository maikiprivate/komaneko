/**
 * ご意見の一覧ページ
 *
 * アプリの設定画面から・レッスンのあとに送られたご意見を、新しい順に読む。
 * 種類・評価・レッスンで絞り込める（絞り込みは URL のクエリに残す）。
 */

import type { FeedbackKind, FeedbackRating } from '@komaneko/shared'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import {
  type FeedbackItem,
  type FeedbackLessonOption,
  type FeedbackPagination,
  getFeedbackLessons,
  getFeedbacks,
} from '../api/feedback'
import {
  formatFeedbackDate,
  kindLabel,
  lessonOptionLabel,
  parseFeedbackFilter,
  ratingLabel,
  userLabel,
} from '../lib/feedback/format'

const PAGE_SIZE = 50

const KIND_OPTIONS: { value: FeedbackKind | ''; label: string }[] = [
  { value: '', label: 'すべて' },
  { value: 'general', label: '設定画面から' },
  { value: 'lesson', label: 'レッスンのあと' },
]

const RATING_OPTIONS: { value: FeedbackRating | ''; label: string }[] = [
  { value: '', label: 'すべて' },
  { value: 'good', label: 'よかった' },
  { value: 'confusing', label: 'わかりにくかった' },
]

function KindBadge({ kind }: { kind: string }) {
  const style =
    kind === 'lesson'
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : 'bg-violet-50 text-violet-700 border-violet-200'
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border whitespace-nowrap ${style}`}
    >
      {kindLabel(kind)}
    </span>
  )
}

function RatingBadge({ rating }: { rating: string | null }) {
  if (rating === null) return <span className="text-slate-300">—</span>
  const style =
    rating === 'good'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-amber-50 text-amber-700 border-amber-200'
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border whitespace-nowrap ${style}`}
    >
      {ratingLabel(rating)}
    </span>
  )
}

/** 絞り込みのボタンの列 */
function SegmentFilter<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: T | ''; label: string }[]
  value: T | ''
  onChange: (value: T | '') => void
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-medium text-slate-500 w-10">{label}</span>
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
        {options.map((option) => (
          <button
            key={option.value || 'all'}
            type="button"
            onClick={() => onChange(option.value)}
            className={`px-3 py-1 text-sm rounded-md transition-colors ${
              value === option.value
                ? 'bg-slate-800 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Feedback() {
  const [searchParams, setSearchParams] = useSearchParams()
  const filter = useMemo(() => parseFeedbackFilter(searchParams), [searchParams])

  const [items, setItems] = useState<FeedbackItem[]>([])
  const [pagination, setPagination] = useState<FeedbackPagination | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lessons, setLessons] = useState<FeedbackLessonOption[]>([])

  // 絞り込みを URL に書く（空の値は消す）
  const updateFilter = (key: 'kind' | 'rating' | 'lessonId', value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    // 設定画面からのご意見にはレッスンも評価もないので、種類を切りかえたら外す
    if (key === 'kind' && value === 'general') {
      next.delete('lessonId')
      next.delete('rating')
    }
    setSearchParams(next, { replace: true })
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await getFeedbacks(filter, { limit: PAGE_SIZE, offset: 0 })
      setItems(result.data)
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ご意見の取得に失敗しました')
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    getFeedbackLessons()
      .then(setLessons)
      .catch(() => setLessons([]))
  }, [])

  const loadMore = async () => {
    if (!pagination?.hasMore) return
    setLoadingMore(true)
    try {
      const result = await getFeedbacks(filter, { limit: PAGE_SIZE, offset: items.length })
      setItems((prev) => [...prev, ...result.data])
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ご意見の取得に失敗しました')
    } finally {
      setLoadingMore(false)
    }
  }

  const lessonFilterDisabled = filter.kind === 'general'

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* ヘッダー */}
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">ご意見</h1>
          <p className="mt-1 text-sm text-slate-500">
            アプリの設定画面から・レッスンのあとに送られたご意見（新しい順）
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

      {/* 絞り込み */}
      <div className="mb-4 bg-white rounded-xl border border-slate-200 px-5 py-4 flex flex-wrap items-center gap-x-8 gap-y-3">
        <SegmentFilter
          label="種類"
          options={KIND_OPTIONS}
          value={filter.kind ?? ''}
          onChange={(v) => updateFilter('kind', v)}
        />
        <SegmentFilter
          label="評価"
          options={RATING_OPTIONS}
          value={filter.rating ?? ''}
          onChange={(v) => updateFilter('rating', v)}
        />
        <label className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500">レッスン</span>
          <select
            value={filter.lessonId ?? ''}
            onChange={(e) => updateFilter('lessonId', e.target.value)}
            disabled={lessonFilterDisabled}
            className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-700 max-w-md disabled:bg-slate-50 disabled:text-slate-400"
          >
            <option value="">すべて</option>
            {lessons.map((lesson) => (
              <option key={lesson.lessonId} value={lesson.lessonId}>
                {lessonOptionLabel(lesson)}
              </option>
            ))}
            {/* URL で指定されたレッスンが選択肢にないとき（まだ読み込み中など） */}
            {filter.lessonId && !lessons.some((l) => l.lessonId === filter.lessonId) && (
              <option value={filter.lessonId}>{filter.lessonId}</option>
            )}
          </select>
        </label>
      </div>

      {/* 一覧 */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 text-sm text-slate-500">
          {loading ? '読み込み中…' : pagination ? `${pagination.total} 件` : ''}
        </div>

        {error ? (
          <div className="px-5 py-10 text-center text-sm text-red-600">{error}</div>
        ) : !loading && items.length === 0 ? (
          <div className="px-5 py-16 text-center text-sm text-slate-400">
            まだご意見はありません
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-2.5 w-36">日時</th>
                <th className="px-3 py-2.5 w-32">種類</th>
                <th className="px-3 py-2.5 w-32">評価</th>
                <th className="px-3 py-2.5 w-44">レッスン</th>
                <th className="px-3 py-2.5">本文</th>
                <th className="px-5 py-2.5 w-40">ユーザー</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.id} className="align-top hover:bg-slate-50/60">
                  <td className="px-5 py-3 text-slate-500 whitespace-nowrap tabular-nums">
                    {formatFeedbackDate(item.createdAt)}
                  </td>
                  <td className="px-3 py-3">
                    <KindBadge kind={item.kind} />
                  </td>
                  <td className="px-3 py-3">
                    <RatingBadge rating={item.rating} />
                  </td>
                  <td className="px-3 py-3 text-slate-700">
                    {item.lessonId ? (
                      <button
                        type="button"
                        onClick={() => updateFilter('lessonId', item.lessonId ?? '')}
                        className="text-left hover:text-slate-900 hover:underline"
                        title="このレッスンで絞り込む"
                      >
                        {item.lessonTitle ?? item.lessonId}
                      </button>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-slate-800 whitespace-pre-wrap break-words">
                    {item.message || <span className="text-slate-300">（ひとことなし）</span>}
                  </td>
                  <td className="px-5 py-3">
                    <Link
                      to={`/users/${item.user.id}`}
                      className="block text-slate-700 break-all hover:text-sky-700 hover:underline"
                      title="このユーザーの中身を見る"
                    >
                      {userLabel(item.user)}
                    </Link>
                    {(item.platform || item.appVersion) && (
                      <div className="text-xs text-slate-400 mt-0.5">
                        {[item.platform, item.appVersion && `v${item.appVersion}`]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {pagination?.hasMore && !error && (
          <div className="px-5 py-3 border-t border-slate-100 text-center">
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="px-4 py-1.5 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              {loadingMore ? '読み込み中…' : 'もっと見る'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
