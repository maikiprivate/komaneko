/**
 * ダッシュボード 案A: 数字のカード4枚（増減と14日の小さな折れ線つき）＋ この7日とコンテンツのまとめ
 */

import { Link } from 'react-router-dom'

import type { DashboardStats } from '../../api/dashboard'
import { lastDays, rateDeltaPoints } from '../../lib/dashboard/format'
import { formatRate } from '../../lib/users/format'
import { Delta, Meter, Panel, Sparkline, TrendTable, pick } from './charts'

const SPARK_DAYS = 14

function Tile({
  title,
  to,
  value,
  unit,
  children,
}: {
  title: string
  to?: string
  value: React.ReactNode
  unit?: string
  children?: React.ReactNode
}) {
  return (
    <Panel
      title={title}
      aside={
        to && (
          <Link to={to} className="text-xs text-slate-400 hover:text-primary">
            見る →
          </Link>
        )
      }
    >
      <div className="flex items-baseline gap-1">
        <span className="text-3xl font-semibold text-slate-800">{value}</span>
        {unit && <span className="text-sm text-slate-500">{unit}</span>}
      </div>
      {children}
    </Panel>
  )
}

function Row({
  label,
  value,
  sub,
}: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <span className="text-sm text-slate-600">{label}</span>
      <span className="flex items-baseline gap-2">
        {sub}
        <span className="text-sm font-semibold text-slate-800 tabular-nums">{value}</span>
      </span>
    </div>
  )
}

export function LayoutA({ stats }: { stats: DashboardStats }) {
  const trend = lastDays(stats.trend, SPARK_DAYS)
  const rateDiff = rateDeltaPoints(stats.daily.correctRate, stats.daily.yesterdayCorrectRate)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          title="今日使った人"
          value={stats.activeUsers.today}
          unit="人"
          to="/users?sort=lastActiveAt"
        >
          <Delta diff={stats.activeUsers.today - stats.activeUsers.yesterday} label="きのうより" />
          <div className="mt-3">
            <div className="text-[10px] text-slate-400">この14日</div>
            <Sparkline
              data={pick(trend, 'activeUsers')}
              unit="人"
              ariaLabel="この14日の、毎日使った人"
            />
          </div>
        </Tile>

        <Tile title="登録数" value={stats.users.total} unit="人" to="/users">
          <span className="text-xs text-slate-500">
            今日 +{stats.users.today}・この7日 +{stats.users.last7Days}
          </span>
          <div className="mt-3">
            <div className="text-[10px] text-slate-400">この14日</div>
            <Sparkline data={pick(trend, 'signups')} unit="人" ariaLabel="この14日の、毎日の登録" />
          </div>
        </Tile>

        <Tile title="今日の1問" value={formatRate(stats.daily.correctRate)}>
          <span className="text-xs text-slate-500">
            {stats.daily.attempts === 0
              ? 'まだだれも挑戦していません'
              : `${stats.daily.attempts}人が挑戦・${stats.daily.correct}人が正解`}
          </span>
          <div className="mt-4">
            <Meter value={stats.daily.correctRate} label="今日の1問の正解率" />
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {rateDiff === null ? (
              'きのうとはくらべられません'
            ) : (
              <Delta diff={rateDiff} label="ポイント（きのうより）" />
            )}
          </div>
        </Tile>

        <Tile title="レッスンの完了" value={stats.lessons.completionsToday} unit="回">
          <Delta
            diff={stats.lessons.completionsToday - stats.lessons.completionsYesterday}
            label={`きのうより・${stats.lessons.usersToday}人`}
          />
          <div className="mt-3">
            <div className="text-[10px] text-slate-400">この14日</div>
            <Sparkline
              data={pick(trend, 'lessonCompletions')}
              unit="回"
              ariaLabel="この14日の、毎日のレッスンの完了"
            />
          </div>
        </Tile>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="この7日">
          <div className="divide-y divide-slate-100">
            <Row
              label="使った人"
              value={`${stats.activeUsers.last7Days}人`}
              sub={
                <Delta
                  diff={stats.activeUsers.last7Days - stats.activeUsers.prev7Days}
                  label="前の7日より"
                />
              }
            />
            <Row
              label="新しい登録"
              value={`${stats.users.last7Days}人`}
              sub={
                <Delta diff={stats.users.last7Days - stats.users.prev7Days} label="前の7日より" />
              }
            />
            <Row
              label="ご意見"
              value={
                <Link to="/feedback" className="hover:text-primary">
                  {stats.feedback.last7Days}件
                </Link>
              }
              sub={<span className="text-xs text-slate-500">今日 {stats.feedback.today}件</span>}
            />
          </div>
        </Panel>

        <Panel title="コンテンツ">
          <div className="divide-y divide-slate-100">
            <Row
              label="詰将棋"
              value={
                <Link to="/tsumeshogi" className="hover:text-primary">
                  {stats.content.tsumeshogi.total}問
                </Link>
              }
              sub={
                <span className="text-xs text-slate-500">
                  公開中 {stats.content.tsumeshogi.published}
                </span>
              }
            />
            <Row
              label="コース"
              value={
                <Link to="/lessons" className="hover:text-primary">
                  {stats.content.courses}
                </Link>
              }
              sub={
                <span className="text-xs text-slate-500">
                  公開中 {stats.content.publishedCourses}
                </span>
              }
            />
            <Row
              label="レッスン"
              value={
                <Link to="/lessons/overview" className="hover:text-primary">
                  {stats.content.lessons}
                </Link>
              }
              sub={<span className="text-xs text-slate-500">すべてのコースの合計</span>}
            />
          </div>
        </Panel>
      </div>

      <TrendTable trend={stats.trend} />
    </div>
  )
}
