/**
 * 1人のユーザーの中身（見るだけ）
 *
 * アカウント・ハート・連続記録・駒塾の進み具合・飛び級・詰将棋・毎日の1問・ご意見を1画面で見る。
 * 問い合わせ（「進み具合が消えた」「ハートが戻らない」）の調べもの用。直す機能はまだない。
 */

import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { type UserDetail as UserDetailData, getUserDetail } from '../../api/users'
import { GuestBadge } from '../../components/users/GuestBadge'
import { kindLabel, ratingLabel } from '../../lib/feedback/format'
import { attemptStatusLabel } from '../../lib/skipTest/format'
import {
  formatDate,
  formatDateTime,
  formatRate,
  formatRelative,
  formatUntil,
  rateOf,
  tsumeshogiLabel,
} from '../../lib/users/format'

function Card({
  title,
  aside,
  children,
  className = '',
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`bg-white rounded-xl border border-slate-200 ${className}`}>
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-700">{title}</h2>
        {aside && <div className="text-xs text-slate-500">{aside}</div>}
      </div>
      <div className="px-5 py-4">{children}</div>
    </section>
  )
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-0.5 text-xl font-semibold text-slate-800 tabular-nums">{value}</div>
      {sub && <div className="text-xs text-slate-400 mt-0.5">{sub}</div>}
    </div>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="py-4 text-center text-sm text-slate-400">{children}</div>
}

function ResultBadge({
  ok,
  okLabel = '正解',
  ngLabel = '不正解',
}: { ok: boolean; okLabel?: string; ngLabel?: string }) {
  return (
    <span
      className={`inline-flex px-2 py-0.5 text-xs rounded-full border ${
        ok
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-slate-50 text-slate-500 border-slate-200'
      }`}
    >
      {ok ? okLabel : ngLabel}
    </span>
  )
}

function SkipStatusBadge({ status, label }: { status: string; label: string }) {
  const style =
    status === 'passed'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status === 'failed'
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : 'bg-amber-50 text-amber-700 border-amber-200'
  return (
    <span className={`inline-flex px-2 py-0.5 text-xs rounded-full border ${style}`}>{label}</span>
  )
}

export function UserDetail() {
  const { userId = '' } = useParams()
  const [data, setData] = useState<UserDetailData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await getUserDetail(userId))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ユーザーの取得に失敗しました')
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    load()
  }, [load])

  const now = new Date()

  if (loading && !data) {
    return <div className="p-8 text-sm text-slate-500">読み込み中…</div>
  }
  if (error || !data) {
    return (
      <div className="p-8 max-w-6xl mx-auto">
        <Link to="/users" className="text-sm text-slate-500 hover:underline">
          ← ユーザー一覧
        </Link>
        <div className="mt-6 text-sm text-red-600">{error ?? 'ユーザーが見つかりません'}</div>
      </div>
    )
  }

  const { account, hearts, streak, lessons, skipTest, tsumeshogi, daily, feedbacks } = data

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-5">
      <div>
        <Link to="/users" className="text-sm text-slate-500 hover:underline">
          ← ユーザー一覧
        </Link>
        <div className="mt-2 flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">
              {account.username ||
                (account.isAnonymous
                  ? `ゲスト ${account.id.slice(0, 8)}`
                  : `${account.id.slice(0, 8)}…`)}
              {account.isAnonymous && <GuestBadge className="ml-2 align-middle text-xs" />}
              {account.role === 'admin' && (
                <span className="ml-2 align-middle px-1.5 py-0.5 text-xs rounded bg-slate-800 text-white">
                  管理者
                </span>
              )}
            </h1>
            <p className="mt-1 text-sm text-slate-500 break-all">
              {account.isAnonymous
                ? 'ログインせずに始めた人（メール・パスワードなし）。アプリを消すと本人もたどれない'
                : (account.email ?? 'メールなし')}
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
      </div>

      {/* 上の段: アカウント・ハート・連続記録 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Card title="アカウント">
          <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-slate-500">登録日</dt>
            <dd className="text-slate-800 tabular-nums">{formatDateTime(account.createdAt)}</dd>
            <dt className="text-slate-500">最後に使った</dt>
            <dd className="text-slate-800 tabular-nums">
              {formatDateTime(account.lastActiveAt)}
              {account.lastActiveAt && (
                <span className="ml-1 text-xs text-slate-400">
                  （{formatRelative(account.lastActiveAt, now)}）
                </span>
              )}
            </dd>
            <dt className="text-slate-500">ID</dt>
            <dd className="text-xs text-slate-500 font-mono break-all">{account.id}</dd>
          </dl>
        </Card>

        <Card title="ハート">
          <div className="grid grid-cols-2 gap-4">
            <Stat
              label="今の数"
              value={
                <>
                  <span className="text-rose-500">♥</span> {hearts.current}
                  <span className="text-sm text-slate-400"> / {hearts.max}</span>
                </>
              }
              sub={hearts.isDefault ? 'まだアプリで読んでいない（既定の数）' : undefined}
            />
            <Stat
              label="次に回復"
              value={<span className="text-base">{formatUntil(hearts.nextRecoveryAt, now)}</span>}
              sub={hearts.nextRecoveryAt ? formatDateTime(hearts.nextRecoveryAt) : undefined}
            />
          </div>
        </Card>

        <Card title="連続記録">
          <div className="grid grid-cols-2 gap-4">
            <Stat label="今" value={`${streak.current}日`} />
            <Stat label="最長" value={`${streak.longest}日`} />
          </div>
          <div className="mt-3 text-xs text-slate-500">
            最後に学習した日: {streak.lastCompletedDate?.replaceAll('-', '/') ?? '—'}
          </div>
        </Card>
      </div>

      {/* 駒塾 */}
      <Card
        title="駒塾の進み具合"
        aside={
          <>
            終えたレッスン {lessons.completedLessons}（やり直しを入れて {lessons.completionCount}{' '}
            回）
            {lessons.missingLessons > 0 && `・今はないレッスンの記録 ${lessons.missingLessons}`}
          </>
        }
      >
        {lessons.lastLesson && (
          <div className="mb-3 text-sm text-slate-600">
            最後に終えたレッスン:{' '}
            <span className="font-medium text-slate-800">{lessons.lastLesson.title}</span>
            <span className="text-slate-400">（{lessons.lastLesson.courseTitle}）</span>
            <span className="ml-2 text-xs text-slate-400 tabular-nums">
              {formatDateTime(lessons.lastLesson.completedAt)}
            </span>
          </div>
        )}
        {lessons.courses.length === 0 ? (
          <Empty>コースがありません</Empty>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1.5">コース</th>
                <th className="py-1.5 w-64">完了</th>
                <th className="py-1.5 w-20">飛び級</th>
                <th className="py-1.5">最後にやったレッスン</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lessons.courses.map((c) => {
                const pct = c.totalLessons === 0 ? 0 : (c.completedLessons / c.totalLessons) * 100
                return (
                  <tr key={c.courseId}>
                    <td className="py-2 pr-3 text-slate-800">
                      {c.title}
                      {c.status !== 'published' && (
                        <span className="ml-1 text-xs text-slate-400">
                          （
                          {c.status === 'draft'
                            ? '下書き'
                            : c.status === 'archived'
                              ? 'アーカイブ'
                              : c.status}
                          ）
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="w-14 text-right tabular-nums text-slate-700">
                          {c.completedLessons}/{c.totalLessons}
                        </span>
                      </div>
                    </td>
                    <td className="py-2">
                      {c.skipUnlocked ? (
                        <span className="px-2 py-0.5 text-xs rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                          開いた
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-2 text-slate-600">
                      {c.lastLesson ? (
                        <>
                          {c.lastLesson.title}
                          <span className="ml-2 text-xs text-slate-400 tabular-nums">
                            {formatDate(c.lastLesson.completedAt)}
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>

      {/* 飛び級 */}
      <Card
        title="飛び級"
        aside={`合格した章 ${skipTest.unlocks.length}・受けた記録 ${skipTest.attempts.length}${
          skipTest.attempts.length >= 30 ? '（新しい30件）' : ''
        }`}
      >
        {skipTest.unlocks.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-xs text-slate-500">開いた章:</span>
            {skipTest.unlocks.map((u) => (
              <span
                key={u.courseId}
                className="px-2 py-0.5 text-xs rounded-full bg-sky-50 text-sky-700 border border-sky-200"
              >
                {u.courseTitle}
              </span>
            ))}
          </div>
        )}
        {skipTest.attempts.length === 0 ? (
          <Empty>飛び級テストを受けていません</Empty>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1.5 w-40">日時</th>
                <th className="py-1.5">章</th>
                <th className="py-1.5 w-24">正解</th>
                <th className="py-1.5 w-44">合否</th>
                <th className="py-1.5 w-16 text-right">ハート</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {skipTest.attempts.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 text-slate-500 tabular-nums">
                    {formatDateTime(a.startedAt)}
                  </td>
                  <td className="py-2 text-slate-800">{a.courseTitle}</td>
                  <td className="py-2 tabular-nums">
                    {a.correctCount} / {a.problemCount}
                  </td>
                  <td className="py-2">
                    <SkipStatusBadge
                      status={a.status}
                      label={attemptStatusLabel({
                        status: a.status,
                        answeredCount: a.answeredCount,
                        questionCount: a.problemCount,
                      })}
                    />
                  </td>
                  <td className="py-2 text-right tabular-nums text-slate-500">
                    {a.heartsConsumed}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {/* 詰将棋・毎日の1問 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card title="詰将棋">
          <div className="grid grid-cols-3 gap-4 mb-4">
            <Stat label="解いた回数" value={tsumeshogi.summary.total} />
            <Stat
              label="正解"
              value={tsumeshogi.summary.correct}
              sub={formatRate(rateOf(tsumeshogi.summary.correct, tsumeshogi.summary.total))}
            />
            <Stat label="解けた問題" value={tsumeshogi.summary.solvedProblems} />
          </div>
          {tsumeshogi.recent.length === 0 ? (
            <Empty>記録がありません</Empty>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1.5">日時</th>
                  <th className="py-1.5">問題</th>
                  <th className="py-1.5 text-right">結果</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tsumeshogi.recent.map((r, i) => (
                  <tr key={`${r.tsumeshogiId}-${i}`}>
                    <td className="py-1.5 text-slate-500 tabular-nums">
                      {formatDateTime(r.createdAt)}
                    </td>
                    <td className="py-1.5 text-slate-800">{tsumeshogiLabel(r)}</td>
                    <td className="py-1.5 text-right">
                      <ResultBadge ok={r.isCorrect} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="今日の1問">
          <div className="grid grid-cols-3 gap-4 mb-4">
            <Stat label="挑戦した日" value={daily.summary.total} />
            <Stat
              label="正解"
              value={daily.summary.correct}
              sub={formatRate(rateOf(daily.summary.correct, daily.summary.total))}
            />
          </div>
          {daily.recent.length === 0 ? (
            <Empty>記録がありません</Empty>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1.5">日付</th>
                  <th className="py-1.5">問題</th>
                  <th className="py-1.5 text-right">結果</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {daily.recent.map((r) => (
                  <tr key={r.date}>
                    <td className="py-1.5 text-slate-500 tabular-nums">
                      {r.date.replaceAll('-', '/')}
                    </td>
                    <td className="py-1.5 text-slate-800">{tsumeshogiLabel(r)}</td>
                    <td className="py-1.5 text-right">
                      <ResultBadge ok={r.isCorrect} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      {/* ご意見 */}
      <Card title="送ってくれたご意見" aside={`${feedbacks.total} 件`}>
        {feedbacks.items.length === 0 ? (
          <Empty>ご意見はありません</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {feedbacks.items.map((f) => (
              <li key={f.id} className="py-2.5 flex gap-4 text-sm">
                <span className="w-36 flex-shrink-0 text-slate-500 tabular-nums">
                  {formatDateTime(f.createdAt)}
                </span>
                <span className="w-28 flex-shrink-0 text-slate-600">
                  {kindLabel(f.kind)}
                  {f.rating && (
                    <span className="block text-xs text-slate-400">{ratingLabel(f.rating)}</span>
                  )}
                </span>
                <span className="flex-1 text-slate-800 whitespace-pre-wrap break-words">
                  {f.lessonTitle && (
                    <span className="block text-xs text-slate-400">{f.lessonTitle}</span>
                  )}
                  {f.message || <span className="text-slate-300">（ひとことなし）</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {feedbacks.total > feedbacks.items.length && (
          <div className="mt-2 text-xs text-slate-400">
            新しい {feedbacks.items.length} 件を出しています
          </div>
        )}
      </Card>
    </div>
  )
}
