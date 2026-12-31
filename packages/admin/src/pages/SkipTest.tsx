/**
 * 飛び級テストのページ
 *
 * - 章ごとに「飛び級テストの対象か」を切り替える（問題が10問に足りない章は、対象にしてもアプリに出ない）
 * - 問題の取り込み（レッスン自動生成の output/skip-test.json）。章ごとに入れ替える
 * - 結果の一覧（誰が・どの章・何問正解・合否・日時。新しい順）。章と合否で絞り込める（URL のクエリに残す）
 */

import {
  type CourseStatus,
  SKIP_TEST_QUESTION_COUNT,
  type SkipTestStatus,
  isCourseStatus,
} from '@komaneko/shared'
import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import {
  type SkipTestAttemptItem,
  type SkipTestCourseItem,
  type SkipTestImportResult,
  type SkipTestPagination,
  getSkipTestAttempts,
  getSkipTestCourses,
  importSkipTestProblems,
  setSkipTestEnabled,
} from '../api/skipTest'
import { StatusBadge as CourseStatusBadge } from '../components/common/StatusBadge'
import { formatFeedbackDate, userLabel } from '../lib/feedback/format'
import { formatApiError } from '../lib/safety/apiError'
import { isProductionApi } from '../lib/safety/apiEnv'
import { confirmDanger } from '../lib/safety/confirmDanger'
import {
  attemptStatusLabel,
  checkSkipTestFile,
  parseSkipTestFilter,
  scoreLabel,
} from '../lib/skipTest/format'

const PAGE_SIZE = 50

const STATUS_OPTIONS: { value: SkipTestStatus | ''; label: string }[] = [
  { value: '', label: 'すべて' },
  { value: 'passed', label: '合格' },
  { value: 'failed', label: '不合格' },
  { value: 'in_progress', label: '受験中' },
]

function StatusBadge({ attempt }: { attempt: SkipTestAttemptItem }) {
  const style =
    attempt.status === 'passed'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : attempt.status === 'failed'
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : 'bg-slate-50 text-slate-600 border-slate-200'
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border whitespace-nowrap ${style}`}
    >
      {attemptStatusLabel(attempt)}
    </span>
  )
}

/** 公開状態をそろえる（知らない値は下書きとして出す） */
function normalizeCourseStatus(status: string): CourseStatus {
  return isCourseStatus(status) ? status : 'draft'
}

/** 章ごとの設定と問題の取り込み */
function CourseSettings({ onImported }: { onImported: () => void }) {
  const [courses, setCourses] = useState<SkipTestCourseItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [importResults, setImportResults] = useState<SkipTestImportResult[] | null>(null)
  /** 試しに取り込んだ結果（確かめてから実行する） */
  const [pending, setPending] = useState<{
    data: unknown
    filename: string
    results: SkipTestImportResult[]
  } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setCourses(await getSkipTestCourses())
    } catch (err) {
      setError(err instanceof Error ? err.message : '章の取得に失敗しました')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const toggle = async (course: SkipTestCourseItem) => {
    setSavingId(course.id)
    try {
      const updated = await setSkipTestEnabled(course.id, !course.skipTestEnabled)
      setCourses((prev) =>
        prev.map((c) =>
          c.id === course.id ? { ...c, skipTestEnabled: updated.skipTestEnabled } : c,
        ),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : '切り替えに失敗しました')
    } finally {
      setSavingId(null)
    }
  }

  // 1. ファイルを選ぶと、試しに取り込む（書き込まない）
  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImporting(true)
    setImportResults(null)
    setPending(null)
    setError(null)
    try {
      const data: unknown = JSON.parse(await file.text())
      const problem = checkSkipTestFile(data)
      if (problem) throw new Error(problem)
      const results = await importSkipTestProblems(data, { dryRun: true })
      setPending({ data, filename: file.name, results })
    } catch (err) {
      setError(formatApiError(err, '取り込みに失敗しました'))
    } finally {
      setImporting(false)
    }
  }

  // 2. 確かめた内容で取り込む（章ごとに全部入れ替える）
  const handleImport = async () => {
    if (!pending) return
    const titles = pending.results.filter((r) => !r.error).map((r) => r.courseTitle)
    if (
      !confirmDanger(
        `${titles.join('・')} の飛び級の問題を、ファイルの問題で全部入れ替えます。元に戻せません。続けますか？`,
        '飛び級の問題を入れ替える',
      )
    ) {
      return
    }
    setImporting(true)
    setError(null)
    try {
      setImportResults(await importSkipTestProblems(pending.data))
      setPending(null)
      await load()
      onImported()
    } catch (err) {
      setError(formatApiError(err, '取り込みに失敗しました'))
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="mb-8 bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-800">章ごとの設定</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            対象にした公開中の章で、問題が{SKIP_TEST_QUESTION_COUNT}
            問以上あれば、アプリの駒塾に入口が出ます
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFile}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={importing}
            className="px-3 py-1.5 text-sm text-white bg-slate-800 rounded-lg hover:bg-slate-700 disabled:opacity-50 transition-colors"
          >
            {importing ? '確かめています…' : '問題を取り込む（JSON）'}
          </button>
        </div>
      </div>

      {error && (
        <div className="px-5 py-3 text-sm text-red-600 border-b border-slate-100">{error}</div>
      )}
      {pending && (
        <div
          className="px-5 py-4 text-sm border-b border-slate-100 bg-sky-50/50"
          data-testid="skip-test-import-diff"
        >
          <div className="font-medium text-slate-700 mb-2">
            {pending.filename} を取り込むと、こうなります（まだ書き込んでいません）
          </div>
          <table className="w-full text-sm bg-white rounded-lg border border-slate-200">
            <thead className="text-left text-xs text-slate-500 bg-slate-50">
              <tr>
                <th className="px-3 py-2">章（コース）</th>
                <th className="px-3 py-2 w-24">いま</th>
                <th className="px-3 py-2 w-24">あと</th>
                <th className="px-3 py-2 w-20">足す</th>
                <th className="px-3 py-2 w-20">消える</th>
                <th className="px-3 py-2 w-20">残る</th>
                <th className="px-3 py-2 w-28">受験中</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pending.results.map((r) => (
                <tr key={r.courseTitle}>
                  <td className="px-3 py-2 text-slate-800">{r.courseTitle}</td>
                  {r.diff ? (
                    <>
                      <td className="px-3 py-2 tabular-nums">{r.diff.before} 問</td>
                      <td className="px-3 py-2 tabular-nums">{r.diff.after} 問</td>
                      <td className="px-3 py-2 tabular-nums text-emerald-700">{r.diff.added}</td>
                      <td
                        className={`px-3 py-2 tabular-nums ${r.diff.removed > 0 ? 'text-red-600 font-semibold' : 'text-slate-400'}`}
                      >
                        {r.diff.removed}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-slate-500">{r.diff.kept}</td>
                      <td
                        className={`px-3 py-2 tabular-nums ${r.diff.inProgressAttempts > 0 ? 'text-red-600 font-semibold' : 'text-slate-400'}`}
                      >
                        {r.diff.inProgressAttempts} 人
                      </td>
                    </>
                  ) : (
                    <td colSpan={6} className="px-3 py-2 text-red-600">
                      {r.error}（取り込みません）
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">
            章ごとに全部入れ替えます。受験中の人がいると、出題中の問題が変わります。
          </p>
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={handleImport}
              disabled={importing || pending.results.every((r) => r.error)}
              className="px-3 py-1.5 text-sm text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
            >
              {importing ? '取り込み中…' : isProductionApi() ? 'この内容で本番に取り込む' : 'この内容で取り込む'}
            </button>
            <button
              type="button"
              onClick={() => setPending(null)}
              disabled={importing}
              className="px-3 py-1.5 text-sm text-slate-600 hover:text-slate-800"
            >
              やめる
            </button>
          </div>
        </div>
      )}
      {importResults && (
        <div className="px-5 py-3 text-sm border-b border-slate-100 bg-slate-50">
          <div className="font-medium text-slate-700 mb-1">取り込みの結果</div>
          <ul className="space-y-0.5">
            {importResults.map((r) => (
              <li key={r.courseTitle} className={r.error ? 'text-red-600' : 'text-slate-600'}>
                {r.courseTitle}: {r.error ?? `${r.imported} 問を入れ替えました`}
              </li>
            ))}
          </ul>
        </div>
      )}

      {loading ? (
        <div className="px-5 py-6 text-sm text-slate-400">読み込み中…</div>
      ) : (
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
            <tr>
              <th className="px-5 py-2.5 w-20">順</th>
              <th className="px-3 py-2.5">章（コース）</th>
              <th className="px-3 py-2.5 w-24">公開</th>
              <th className="px-3 py-2.5 w-24">問題</th>
              <th className="px-5 py-2.5 w-40">飛び級テスト</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {courses.map((course) => {
              const short = course.problemCount < SKIP_TEST_QUESTION_COUNT
              return (
                <tr key={course.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-2.5 text-slate-400 tabular-nums">{course.order}</td>
                  <td className="px-3 py-2.5 text-slate-800">{course.title}</td>
                  <td className="px-3 py-2.5 text-slate-500">
                    <CourseStatusBadge status={normalizeCourseStatus(course.status)} />
                    {course.status !== 'published' && course.skipTestEnabled && (
                      <div className="mt-0.5 text-xs text-amber-600">公開中でないので出ない</div>
                    )}
                  </td>
                  <td
                    className={`px-3 py-2.5 tabular-nums ${short && course.skipTestEnabled ? 'text-amber-600' : 'text-slate-600'}`}
                  >
                    {course.problemCount} 問
                  </td>
                  <td className="px-5 py-2.5">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={course.skipTestEnabled}
                      aria-label={`${course.title} を飛び級テストの対象にする`}
                      onClick={() => toggle(course)}
                      disabled={savingId === course.id}
                      className="inline-flex items-center gap-2 text-sm disabled:opacity-50"
                    >
                      <span
                        className={`relative inline-flex h-5 w-9 rounded-full transition-colors ${course.skipTestEnabled ? 'bg-emerald-500' : 'bg-slate-300'}`}
                      >
                        <span
                          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${course.skipTestEnabled ? 'left-4' : 'left-0.5'}`}
                        />
                      </span>
                      <span
                        className={course.skipTestEnabled ? 'text-emerald-700' : 'text-slate-500'}
                      >
                        {course.skipTestEnabled ? '対象' : '対象外'}
                      </span>
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

export function SkipTest() {
  const [searchParams, setSearchParams] = useSearchParams()
  const filter = useMemo(() => parseSkipTestFilter(searchParams), [searchParams])

  const [items, setItems] = useState<SkipTestAttemptItem[]>([])
  const [pagination, setPagination] = useState<SkipTestPagination | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [courses, setCourses] = useState<SkipTestCourseItem[]>([])

  const updateFilter = (key: 'courseId' | 'status', value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await getSkipTestAttempts(filter, { limit: PAGE_SIZE, offset: 0 })
      setItems(result.data)
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : '結果の取得に失敗しました')
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => {
    load()
  }, [load])

  const loadCourses = useCallback(() => {
    getSkipTestCourses()
      .then(setCourses)
      .catch(() => setCourses([]))
  }, [])
  useEffect(() => {
    loadCourses()
  }, [loadCourses])

  const loadMore = async () => {
    if (!pagination?.hasMore) return
    setLoadingMore(true)
    try {
      const result = await getSkipTestAttempts(filter, { limit: PAGE_SIZE, offset: items.length })
      setItems((prev) => [...prev, ...result.data])
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : '結果の取得に失敗しました')
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">飛び級</h1>
          <p className="mt-1 text-sm text-slate-500">
            経験者が章のテストに合格して、その章までのレッスンを先に開く（10問中9問で合格・ハート5つ・1日1回）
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

      <CourseSettings onImported={loadCourses} />

      <h2 className="text-base font-semibold text-slate-800 mb-3">テストの結果</h2>
      <div className="mb-4 bg-white rounded-xl border border-slate-200 px-5 py-4 flex flex-wrap items-center gap-x-8 gap-y-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500 w-10">合否</span>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            {STATUS_OPTIONS.map((option) => (
              <button
                key={option.value || 'all'}
                type="button"
                onClick={() => updateFilter('status', option.value)}
                className={`px-3 py-1 text-sm rounded-md transition-colors ${
                  (filter.status ?? '') === option.value
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500">章</span>
          <select
            value={filter.courseId ?? ''}
            onChange={(e) => updateFilter('courseId', e.target.value)}
            className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-700 max-w-md"
          >
            <option value="">すべて</option>
            {courses
              .filter((c) => c.skipTestEnabled || c.id === filter.courseId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
          </select>
        </label>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 text-sm text-slate-500">
          {loading ? '読み込み中…' : pagination ? `${pagination.total} 件` : ''}
        </div>
        {error ? (
          <div className="px-5 py-10 text-center text-sm text-red-600">{error}</div>
        ) : !loading && items.length === 0 ? (
          <div className="px-5 py-16 text-center text-sm text-slate-400">
            まだ飛び級テストを受けた人はいません
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-2.5 w-40">日時</th>
                <th className="px-3 py-2.5">ユーザー</th>
                <th className="px-3 py-2.5">章</th>
                <th className="px-3 py-2.5 w-28">正解</th>
                <th className="px-3 py-2.5 w-44">合否</th>
                <th className="px-5 py-2.5 w-24">ハート</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3 text-slate-500 whitespace-nowrap tabular-nums">
                    {formatFeedbackDate(item.startedAt)}
                  </td>
                  <td className="px-3 py-3 text-slate-700 break-all">
                    <Link
                      to={`/users/${item.user.id}`}
                      className="hover:text-sky-700 hover:underline"
                      title="このユーザーの中身を見る"
                    >
                      {userLabel(item.user)}
                    </Link>
                  </td>
                  <td className="px-3 py-3 text-slate-700">
                    <button
                      type="button"
                      onClick={() => updateFilter('courseId', item.course.id)}
                      className="text-left hover:text-slate-900 hover:underline"
                      title="この章で絞り込む"
                    >
                      {item.course.title}
                    </button>
                  </td>
                  <td className="px-3 py-3 text-slate-700 tabular-nums">{scoreLabel(item)}</td>
                  <td className="px-3 py-3">
                    <StatusBadge attempt={item} />
                  </td>
                  <td className="px-5 py-3 text-slate-500 tabular-nums">{item.heartsConsumed}</td>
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
