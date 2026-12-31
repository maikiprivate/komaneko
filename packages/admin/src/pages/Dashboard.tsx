/**
 * ダッシュボードページ（ホーム）
 *
 * 登録数・使った人・今日の1問・レッスン・ご意見・コンテンツの数を出す。
 * 「今日」「この7日」は日本時間で区切る。
 */
import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { type DashboardStats, getDashboardStats } from '../api/dashboard'
import { formatRate } from '../lib/users/format'

function StatCard({
  title,
  value,
  sub,
  to,
  accent = 'text-slate-800',
}: {
  title: string
  value: ReactNode
  sub?: ReactNode
  to?: string
  accent?: string
}) {
  const body = (
    <>
      <div className="text-sm font-medium text-slate-500">{title}</div>
      <div className={`mt-1 text-3xl font-bold tabular-nums ${accent}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </>
  )
  const className = 'block bg-white p-5 rounded-xl border border-slate-200'
  return to ? (
    <Link to={to} className={`${className} hover:border-slate-300 hover:shadow-sm transition`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}

export function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setStats(await getDashboardStats())
    } catch (err) {
      setError(err instanceof Error ? err.message : '数字の取得に失敗しました')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const v = (pick: (s: DashboardStats) => ReactNode) => (stats ? pick(stats) : '-')

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">ダッシュボード</h1>
          <p className="mt-1 text-sm text-slate-500">
            {stats ? `今日（${stats.today.replaceAll('-', '/')}・日本時間）の数字` : '　'}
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

      {error && <div className="mb-4 text-sm text-red-600">{error}</div>}

      <h2 className="mb-2 text-xs font-semibold text-slate-500">ユーザー</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          title="登録数"
          value={v((s) => s.users.total)}
          sub={v((s) => `今日 +${s.users.today}・この7日 +${s.users.last7Days}`)}
          to="/users"
          accent="text-purple-600"
        />
        <StatCard
          title="今日使った人"
          value={v((s) => s.activeUsers.today)}
          sub={v((s) => `この7日に使った人 ${s.activeUsers.last7Days}`)}
          to="/users?sort=lastActiveAt"
        />
        <StatCard
          title="ご意見の新着"
          value={v((s) => s.feedback.today)}
          sub={v((s) => `今日届いた数・この7日 ${s.feedback.last7Days}`)}
          to="/feedback"
        />
      </div>

      <h2 className="mt-6 mb-2 text-xs font-semibold text-slate-500">今日の学習</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          title="今日の1問"
          value={v((s) => s.daily.attempts)}
          sub={v(
            (s) =>
              `挑戦した人・正解率 ${formatRate(s.daily.correctRate)}（正解 ${s.daily.correct}）`,
          )}
        />
        <StatCard
          title="レッスンの完了"
          value={v((s) => s.lessons.completionsToday)}
          sub={v((s) => `今日終えた回数・${s.lessons.usersToday} 人`)}
        />
      </div>

      <h2 className="mt-6 mb-2 text-xs font-semibold text-slate-500">コンテンツ</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          title="詰将棋"
          value={v((s) => s.content.tsumeshogi.total)}
          sub={v((s) => `問題数・公開中 ${s.content.tsumeshogi.published}`)}
          to="/tsumeshogi"
          accent="text-blue-600"
        />
        <StatCard
          title="レッスン"
          value={v((s) => s.content.courses)}
          sub={v((s) => `コース数・公開中 ${s.content.publishedCourses}`)}
          to="/lessons"
          accent="text-green-600"
        />
        <StatCard
          title="レッスンの数"
          value={v((s) => s.content.lessons)}
          sub="すべてのコースの合計"
          to="/lessons/overview"
          accent="text-green-600"
        />
      </div>

      <div className="mt-8 bg-white p-6 rounded-xl border border-slate-200">
        <h2 className="text-lg font-semibold text-gray-700 mb-4">クイックアクション</h2>
        <div className="flex gap-4">
          <Link
            to="/tsumeshogi/new"
            className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
          >
            詰将棋を追加
          </Link>
          <Link
            to="/lessons"
            className="px-4 py-2 bg-green-500 text-white rounded hover:bg-green-600 transition-colors"
          >
            レッスンを管理
          </Link>
        </div>
      </div>
    </div>
  )
}
