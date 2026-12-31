/**
 * ダッシュボードページ（ホーム）
 *
 * 登録数・使った人・今日の1問・レッスン・ご意見・コンテンツの数と、30日の推移を出す。
 * 「今日」「この7日」は日本時間で区切る。
 */
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { type DashboardStats, getDashboardStats } from '../api/dashboard'
import { DashboardBody } from '../components/dashboard/DashboardBody'
import { formatLongDate } from '../lib/dashboard/format'

export function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setStats(await getDashboardStats())
    } catch (err) {
      setError(err instanceof Error ? err.message : '数字の取得に失敗しました')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">ダッシュボード</h1>
          <p className="mt-1 text-sm text-slate-500">
            {stats ? `${formatLongDate(stats.today)}・日本時間` : '　'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
          >
            再読み込み
          </button>
          <Link
            to="/lessons"
            className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            レッスンを管理
          </Link>
          <Link
            to="/tsumeshogi/new"
            className="px-3 py-1.5 text-xs font-medium text-white bg-primary rounded-lg hover:bg-primary-dark"
          >
            ＋ 詰将棋を追加
          </Link>
        </div>
      </div>

      {error && <div className="mb-4 text-sm text-red-600">{error}</div>}

      {stats ? (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <DashboardBody stats={stats} />
        </div>
      ) : (
        !error && <div className="text-sm text-slate-500">読み込み中…</div>
      )}
    </div>
  )
}
