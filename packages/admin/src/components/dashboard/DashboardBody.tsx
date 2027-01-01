/**
 * ダッシュボードの中身: 「今日使った人」を大きく出し、30日の棒グラフを横に。
 * その下に登録・今日の1問・レッスンを小さなグラフと一言で、いちばん下にコンテンツの数を1行で
 */

import { Link } from 'react-router-dom'

import type { DashboardStats } from '../../api/dashboard'
import { lastDays, rateDeltaPoints } from '../../lib/dashboard/format'
import { formatRate } from '../../lib/users/format'
import { ColumnChart, Delta, Meter, Panel, Sparkline, TrendTable, pick } from './charts'

function dailySentence(stats: DashboardStats): string {
  const { attempts, correct, yesterdayAttempts, yesterdayCorrectRate } = stats.daily
  const today =
    attempts === 0 ? 'まだだれも挑戦していません。' : `${attempts}人が挑戦し、${correct}人が正解。`
  const yesterday =
    yesterdayAttempts === 0
      ? 'きのうは挑戦がありませんでした。'
      : `きのうは${yesterdayAttempts}人で正解率${formatRate(yesterdayCorrectRate)}。`
  return today + yesterday
}

export function DashboardBody({ stats }: { stats: DashboardStats }) {
  const rateDiff = rateDeltaPoints(stats.daily.correctRate, stats.daily.yesterdayCorrectRate)
  const lessonDiff = stats.lessons.completionsToday - stats.lessons.completionsYesterday

  return (
    <div className="space-y-4">
      {/* いちばん大事な数字と、30日の推移 */}
      <Panel>
        <div className="grid grid-cols-1 gap-6 pt-2 lg:grid-cols-[220px,1fr]">
          <div className="flex flex-col justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-slate-500">今日使った人</div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="text-5xl font-semibold text-slate-800">
                  {stats.activeUsers.today}
                </span>
                <span className="text-base text-slate-500">人</span>
              </div>
              <Delta
                diff={stats.activeUsers.today - stats.activeUsers.yesterday}
                label="きのうより"
              />
            </div>
            <div className="space-y-1 border-t border-slate-100 pt-3">
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-slate-500">この7日</span>
                <span className="font-semibold text-slate-800">
                  {stats.activeUsers.last7Days}人
                </span>
              </div>
              <Delta
                diff={stats.activeUsers.last7Days - stats.activeUsers.prev7Days}
                label="前の7日より"
              />
            </div>
          </div>
          <div>
            <div className="mb-1 text-xs text-slate-500">毎日使った人（30日）</div>
            <ColumnChart
              data={pick(stats.trend, 'activeUsers')}
              unit="人"
              height={170}
              ariaLabel="この30日の、毎日使った人"
            />
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel
          title="ユーザー"
          aside={
            <Link to="/users" className="text-xs text-slate-400 hover:text-primary">
              ユーザー →
            </Link>
          }
        >
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-semibold text-slate-800">{stats.users.total}</span>
            <span className="text-sm text-slate-500">人</span>
            <span className="ml-2 text-xs text-slate-500">
              今日 +{stats.users.today}
              {stats.users.guestsToday > 0 && `（うちゲスト ${stats.users.guestsToday}）`}
            </span>
          </div>
          <div className="mt-1 flex gap-3 text-xs text-slate-600">
            <Link to="/users?kind=registered" className="hover:text-primary">
              登録した人 <span className="font-semibold">{stats.users.registered}</span>
            </Link>
            <Link to="/users?kind=guest" className="hover:text-primary">
              ゲスト <span className="font-semibold">{stats.users.guests}</span>
            </Link>
          </div>
          <Delta
            diff={stats.users.last7Days - stats.users.prev7Days}
            label={`この7日 +${stats.users.last7Days}・前の7日より`}
          />
          <div className="mt-3">
            <div className="text-[10px] text-slate-400">毎日始めた人（14日・ゲストも含む）</div>
            <ColumnChart
              data={pick(lastDays(stats.trend, 14), 'signups')}
              unit="人"
              height={64}
              showAxis={false}
              ariaLabel="この14日の、毎日始めた人（ゲストも含む）"
            />
          </div>
        </Panel>

        <Panel title="今日の1問">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold text-slate-800">
              {formatRate(stats.daily.correctRate)}
            </span>
            <span className="text-sm text-slate-500">正解率</span>
            {rateDiff !== null && <Delta diff={rateDiff} label="pt" />}
          </div>
          <div className="mt-3">
            <Meter value={stats.daily.correctRate} label="今日の1問の正解率" />
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">{dailySentence(stats)}</p>
        </Panel>

        <Panel title="レッスンの完了">
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-semibold text-slate-800">
              {stats.lessons.completionsToday}
            </span>
            <span className="text-sm text-slate-500">回</span>
            <span className="ml-2 text-xs text-slate-500">{stats.lessons.usersToday}人</span>
          </div>
          <Delta diff={lessonDiff} label="きのうより" />
          <div className="mt-3">
            <div className="text-[10px] text-slate-400">毎日の完了（14日）</div>
            <Sparkline
              data={pick(lastDays(stats.trend, 14), 'lessonCompletions')}
              unit="回"
              height={48}
              ariaLabel="この14日の、毎日のレッスンの完了"
            />
          </div>
        </Panel>
      </div>

      {/* コンテンツとご意見は1行で */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm">
        <Link to="/feedback" className="text-slate-600 hover:text-primary">
          ご意見 <span className="font-semibold text-slate-800">{stats.feedback.today}</span>
          <span className="text-xs text-slate-500">
            （今日）・この7日 {stats.feedback.last7Days}
          </span>
        </Link>
        <span className="h-4 w-px bg-slate-200" />
        <Link to="/tsumeshogi" className="text-slate-600 hover:text-primary">
          詰将棋{' '}
          <span className="font-semibold text-slate-800">{stats.content.tsumeshogi.total}</span>
          <span className="text-xs text-slate-500">
            問（公開中 {stats.content.tsumeshogi.published}）
          </span>
        </Link>
        <Link to="/lessons" className="text-slate-600 hover:text-primary">
          コース <span className="font-semibold text-slate-800">{stats.content.courses}</span>
          <span className="text-xs text-slate-500">
            （公開中 {stats.content.publishedCourses}）
          </span>
        </Link>
        <Link to="/lessons/overview" className="text-slate-600 hover:text-primary">
          レッスン <span className="font-semibold text-slate-800">{stats.content.lessons}</span>
        </Link>
      </div>

      <TrendTable trend={stats.trend} />
    </div>
  )
}
