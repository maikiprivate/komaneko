/**
 * ダッシュボードページ（ホーム）
 *
 * 登録数・使った人・今日の1問・レッスン・ご意見・コンテンツの数と、30日の推移を出す。
 * 「今日」「この7日」は日本時間で区切る。
 * 見せ方は2案（?layout=a / ?layout=b）。オーナーが選んだら片方を消す。
 */
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { type DashboardStats, getDashboardStats } from '../api/dashboard'
import { LayoutA } from '../components/dashboard/LayoutA'
import { LayoutB } from '../components/dashboard/LayoutB'
import { formatLongDate } from '../lib/dashboard/format'

type LayoutKey = 'a' | 'b'

export function Dashboard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const layout: LayoutKey = searchParams.get('layout') === 'b' ? 'b' : 'a'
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

  const setLayout = (key: LayoutKey) => {
    const next = new URLSearchParams(searchParams)
    next.set('layout', key)
    setSearchParams(next, { replace: true })
  }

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
          {/* 案の切り替え（オーナーが選ぶまでの仮） */}
          <div className="mr-2 inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            {(['a', 'b'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setLayout(key)}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  layout === key ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                案{key.toUpperCase()}
              </button>
            ))}
          </div>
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
          {layout === 'b' ? <LayoutB stats={stats} /> : <LayoutA stats={stats} />}
        </div>
      ) : (
        !error && <div className="text-sm text-slate-500">読み込み中…</div>
      )}
    </div>
  )
}
