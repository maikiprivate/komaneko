/**
 * 参考棋譜の一覧（手元だけ）
 *
 * 戦型・囲い・攻め方・手数・対局日・勝敗・出典・戦法（やねうら王）・対局者で絞り込む。条件は URL のクエリに残す。
 * 戦型・囲い・攻め方は取り込むときに自動で決めた目安（docs/designs/kifu-collection.md）。
 */

import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { ApiClientError } from '../../api/client'
import {
  type KifuCounts,
  type KifuStrategyCount,
  type KifuSummary,
  getKifuCounts,
  getKifuList,
  getKifuStrategies,
} from '../../api/kifu'
import type { PagePagination } from '../../api/users'
import {
  ATTACK_LABELS,
  CASTLE_LABELS,
  MATCHUP_LABELS,
  RESULT_LABELS,
  SIDE_LABELS,
  SORT_LABELS,
  SOURCE_LABELS,
  STYLE_LABELS,
  attackLabel,
  castleLabel,
  hasKifuFilter,
  parseKifuQuery,
  resultLabel,
  styleLabel,
} from '../../lib/kifu/kifu'
import { formatDate } from '../../lib/users/format'

const selectClass =
  'text-sm border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-primary/30'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-medium text-slate-500">{label}</span>
      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  )
}

function Options({ labels }: { labels: Record<string, string> }) {
  return (
    <>
      {Object.entries(labels).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </>
  )
}

type ChipTone = 'style' | 'castle' | 'attack' | 'strategy' | 'muted'

const CHIP_CLASS: Record<ChipTone, string> = {
  style: 'bg-sky-50 text-sky-700 border-sky-200',
  castle: 'bg-violet-50 text-violet-700 border-violet-200',
  attack: 'bg-rose-50 text-rose-700 border-rose-200',
  strategy: 'bg-amber-50 text-amber-800 border-amber-200',
  muted: 'bg-slate-50 text-slate-500 border-slate-200',
}

function Chip({ children, tone }: { children: ReactNode; tone: ChipTone }) {
  const cls = CHIP_CLASS[tone]
  return (
    <span
      className={`inline-block px-1.5 py-px rounded border text-[11px] whitespace-nowrap ${cls}`}
    >
      {children}
    </span>
  )
}

/** 先手・後手の戦型と囲い・攻め方を1行に */
function SideCell({
  mark,
  style,
  castle,
  attack,
}: {
  mark: '▲' | '△'
  style: KifuSummary['senteStyle']
  castle: KifuSummary['senteCastle']
  attack: KifuSummary['senteAttack']
}) {
  return (
    <div className="flex items-center gap-1">
      <span className="text-slate-400 text-xs w-3">{mark}</span>
      <Chip tone={style ? 'style' : 'muted'}>{styleLabel(style)}</Chip>
      {castle && <Chip tone="castle">{castleLabel(castle)}</Chip>}
      {attack && <Chip tone="attack">{attackLabel(attack)}</Chip>}
    </div>
  )
}

export function KifuList() {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = useMemo(() => parseKifuQuery(searchParams), [searchParams])

  const [items, setItems] = useState<KifuSummary[]>([])
  const [pagination, setPagination] = useState<PagePagination | null>(null)
  const [counts, setCounts] = useState<KifuCounts | null>(null)
  const [strategies, setStrategies] = useState<KifuStrategyCount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [unavailable, setUnavailable] = useState(false)

  // 数を打つ欄は、打ち終わってから（Enter・欄を離れたとき）反映する
  const [minMoves, setMinMoves] = useState(query.minMoves?.toString() ?? '')
  const [maxMoves, setMaxMoves] = useState(query.maxMoves?.toString() ?? '')
  const [minRate, setMinRate] = useState(query.minRate?.toString() ?? '')
  const [maxRate, setMaxRate] = useState(query.maxRate?.toString() ?? '')
  const [searchText, setSearchText] = useState(query.q ?? '')
  useEffect(() => {
    setMinMoves(query.minMoves?.toString() ?? '')
    setMaxMoves(query.maxMoves?.toString() ?? '')
    setMinRate(query.minRate?.toString() ?? '')
    setMaxRate(query.maxRate?.toString() ?? '')
    setSearchText(query.q ?? '')
  }, [query.minMoves, query.maxMoves, query.minRate, query.maxRate, query.q])

  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next, { replace: true })
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [list, c, st] = await Promise.all([
        getKifuList(query),
        getKifuCounts(),
        getKifuStrategies(),
      ])
      setItems(list.data)
      setPagination(list.pagination)
      setCounts(c)
      setStrategies(st)
      setUnavailable(false)
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 404) setUnavailable(true)
      else setError(err instanceof Error ? err.message : '棋譜の取得に失敗しました')
    } finally {
      setLoading(false)
    }
  }, [query])

  useEffect(() => {
    load()
  }, [load])

  const applyNumbers = (e?: FormEvent) => {
    e?.preventDefault()
    update({
      minMoves: minMoves.trim() || undefined,
      maxMoves: maxMoves.trim() || undefined,
      minRate: minRate.trim() || undefined,
      maxRate: maxRate.trim() || undefined,
      q: searchText.trim() || undefined,
    })
  }

  const goPage = (page: number) => update({ page: page > 1 ? String(page) : undefined })

  if (unavailable) {
    return (
      <div className="p-8 max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-800">参考棋譜</h1>
        <div className="mt-6 bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-600 leading-relaxed">
          つないでいる API では、参考棋譜を使えません。参考棋譜は手元だけで使います。手元の API の
          .env に <code className="px-1 bg-slate-100 rounded">KIFU_DATABASE_URL</code>{' '}
          を書いて、起動し直してください（docs/designs/kifu-collection.md）。
        </div>
      </div>
    )
  }

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">参考棋譜</h1>
          <p className="mt-1 text-sm text-slate-500">
            レッスン作りの裏づけに使う実戦の棋譜（手元だけ。本番には置きません）。戦型・囲いは自動で決めた目安です
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={load}
            className="px-3 py-2 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            再読み込み
          </button>
          <Link
            to="/kifu/import"
            className="px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-dark"
          >
            ＋ 1局を取り込む
          </Link>
        </div>
      </div>

      {counts && (
        <div className="mb-4 grid grid-cols-4 gap-3">
          {[
            ['ぜんぶ', counts.total],
            ['Floodgate（コンピュータどうし）', counts.bySource.floodgate ?? 0],
            ['やねうら王（自作・戦法を決めて対局）', counts.bySource.yaneuraou ?? 0],
            ['手で入力', counts.bySource.manual ?? 0],
          ].map(([label, n]) => (
            <div key={label} className="bg-white rounded-xl border border-slate-200 px-4 py-3">
              <div className="text-xs text-slate-500">{label}</div>
              <div className="text-xl font-bold text-slate-800 tabular-nums">
                {Number(n).toLocaleString()} 局
              </div>
            </div>
          ))}
        </div>
      )}

      <form
        onSubmit={applyNumbers}
        className="mb-4 bg-white rounded-xl border border-slate-200 px-5 py-4 flex flex-wrap items-end gap-x-5 gap-y-3"
      >
        <Field label="戦型">
          <select
            aria-label="戦型"
            className={selectClass}
            value={query.style ?? ''}
            onChange={(e) => update({ style: e.target.value || undefined })}
          >
            <option value="">すべて</option>
            <Options labels={STYLE_LABELS} />
          </select>
          <select
            aria-label="戦型の側"
            className={selectClass}
            value={query.styleSide}
            onChange={(e) =>
              update({ styleSide: e.target.value === 'any' ? undefined : e.target.value })
            }
          >
            <Options labels={SIDE_LABELS} />
          </select>
        </Field>
        <Field label="形">
          <select
            aria-label="形"
            className={selectClass}
            value={query.matchup ?? ''}
            onChange={(e) => update({ matchup: e.target.value || undefined })}
          >
            <option value="">すべて</option>
            <Options labels={MATCHUP_LABELS} />
          </select>
        </Field>
        <Field label="囲い">
          <select
            aria-label="囲い"
            className={selectClass}
            value={query.castle ?? ''}
            onChange={(e) => update({ castle: e.target.value || undefined })}
          >
            <option value="">すべて</option>
            <Options labels={CASTLE_LABELS} />
          </select>
          <select
            aria-label="囲いの側"
            className={selectClass}
            value={query.castleSide}
            onChange={(e) =>
              update({ castleSide: e.target.value === 'any' ? undefined : e.target.value })
            }
          >
            <Options labels={SIDE_LABELS} />
          </select>
        </Field>
        <Field label="攻め方">
          <select
            aria-label="攻め方"
            className={selectClass}
            value={query.attack ?? ''}
            onChange={(e) => update({ attack: e.target.value || undefined })}
          >
            <option value="">すべて</option>
            <Options labels={ATTACK_LABELS} />
          </select>
          <select
            aria-label="攻め方の側"
            className={selectClass}
            value={query.attackSide}
            onChange={(e) =>
              update({ attackSide: e.target.value === 'any' ? undefined : e.target.value })
            }
          >
            <Options labels={SIDE_LABELS} />
          </select>
        </Field>
        <Field label="手数">
          <input
            aria-label="手数（以上）"
            inputMode="numeric"
            value={minMoves}
            onChange={(e) => setMinMoves(e.target.value)}
            onBlur={() => applyNumbers()}
            placeholder="0"
            className="w-16 text-sm border border-slate-200 rounded-lg px-2 py-1.5"
          />
          <span className="text-xs text-slate-400">〜</span>
          <input
            aria-label="手数（以下）"
            inputMode="numeric"
            value={maxMoves}
            onChange={(e) => setMaxMoves(e.target.value)}
            onBlur={() => applyNumbers()}
            placeholder="上限なし"
            className="w-20 text-sm border border-slate-200 rounded-lg px-2 py-1.5"
          />
        </Field>
        <Field label="レーティング（両者とも）">
          <span className="text-xs text-slate-400">R</span>
          <input
            aria-label="レーティング（以上）"
            inputMode="numeric"
            value={minRate}
            onChange={(e) => setMinRate(e.target.value)}
            onBlur={() => applyNumbers()}
            placeholder="下限なし"
            className="w-20 text-sm border border-slate-200 rounded-lg px-2 py-1.5"
          />
          <span className="text-xs text-slate-400">以上 〜</span>
          <input
            aria-label="レーティング（以下）"
            inputMode="numeric"
            value={maxRate}
            onChange={(e) => setMaxRate(e.target.value)}
            onBlur={() => applyNumbers()}
            placeholder="上限なし"
            className="w-20 text-sm border border-slate-200 rounded-lg px-2 py-1.5"
          />
          <span className="text-xs text-slate-400">以下</span>
        </Field>
        <Field label="対局日">
          <input
            type="date"
            aria-label="対局日（から）"
            value={query.from ?? ''}
            onChange={(e) => update({ from: e.target.value || undefined })}
            className="text-sm border border-slate-200 rounded-lg px-2 py-1"
          />
          <span className="text-xs text-slate-400">〜</span>
          <input
            type="date"
            aria-label="対局日（まで）"
            value={query.to ?? ''}
            onChange={(e) => update({ to: e.target.value || undefined })}
            className="text-sm border border-slate-200 rounded-lg px-2 py-1"
          />
        </Field>
        <Field label="勝敗">
          <select
            aria-label="勝敗"
            className={selectClass}
            value={query.result ?? ''}
            onChange={(e) => update({ result: e.target.value || undefined })}
          >
            <option value="">すべて</option>
            <Options labels={RESULT_LABELS} />
          </select>
        </Field>
        <Field label="出典">
          <select
            aria-label="出典"
            className={selectClass}
            value={query.source ?? ''}
            onChange={(e) => update({ source: e.target.value || undefined })}
          >
            <option value="">すべて</option>
            <Options labels={SOURCE_LABELS} />
          </select>
        </Field>
        {strategies.length > 0 && (
          <Field label="戦法（やねうら王）">
            <select
              aria-label="戦法"
              className={selectClass}
              value={query.strategy ?? ''}
              onChange={(e) => update({ strategy: e.target.value || undefined })}
            >
              <option value="">すべて</option>
              {strategies.map((s) => (
                <option key={s.strategy} value={s.strategy}>
                  {s.strategyLabel || s.strategy}（{s.count}）
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="対局者">
          <input
            type="search"
            aria-label="対局者"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="名前の一部"
            className="w-36 text-sm border border-slate-200 rounded-lg px-2 py-1.5"
          />
        </Field>
        <button
          type="submit"
          className="px-4 py-1.5 text-sm text-white bg-slate-800 rounded-lg hover:bg-slate-700"
        >
          絞り込む
        </button>
        {hasKifuFilter(query) && (
          <button
            type="button"
            onClick={() => setSearchParams(new URLSearchParams(), { replace: true })}
            className="text-sm text-slate-500 hover:text-slate-800 hover:underline pb-1.5"
          >
            条件を消す
          </button>
        )}
        <p className="w-full text-[11px] text-slate-400 leading-relaxed">
          レーティングは先手・後手の両方がその範囲に入る対局だけを出します。どちらかにレーティングのない対局（Floodgate
          の記録にないもの）は、レーティングを指定すると出ません
          {(query.minRate !== undefined || query.maxRate !== undefined) && (
            <span className="ml-1 text-amber-700">（いまレーティングで絞り込み中）</span>
          )}
        </p>
      </form>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between text-sm">
          <span className="text-slate-500">
            {loading && !pagination
              ? '読み込み中…'
              : pagination
                ? `${pagination.total.toLocaleString()} 局が当てはまります${loading ? '（読み込み中…）' : ''}`
                : ''}
          </span>
          <label className="flex items-center gap-2 text-xs text-slate-500">
            並び
            <select
              aria-label="並び"
              className={selectClass}
              value={query.sort}
              onChange={(e) =>
                update({ sort: e.target.value === 'newest' ? undefined : e.target.value })
              }
            >
              <Options labels={SORT_LABELS} />
            </select>
          </label>
        </div>

        {error ? (
          <div className="px-5 py-10 text-center text-sm text-red-600">{error}</div>
        ) : !loading && items.length === 0 ? (
          <div className="px-5 py-16 text-center text-sm text-slate-400">
            {hasKifuFilter(query) ? '当てはまる棋譜はありません' : 'まだ棋譜はありません'}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-2.5 w-36">対局日</th>
                <th className="px-3 py-2.5">対局者（▲先手 △後手）</th>
                <th className="px-3 py-2.5">戦型・囲い・攻め方（自動）</th>
                <th className="px-3 py-2.5 w-16 text-right">手数</th>
                <th className="px-3 py-2.5 w-40">結果</th>
                <th className="px-5 py-2.5 w-32">出典</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((k) => (
                <tr key={k.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">
                    <Link to={`/kifu/${k.id}`} className="hover:text-sky-700 hover:underline">
                      {formatDate(k.playedAt)}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">
                    <Link to={`/kifu/${k.id}`} className="block group">
                      <div className="text-slate-800 group-hover:text-sky-700 truncate max-w-[16rem]">
                        ▲{k.senteName || '—'}
                        {k.senteRate !== null && (
                          <span className="ml-1 text-xs text-slate-400">R{k.senteRate}</span>
                        )}
                      </div>
                      <div className="text-slate-800 group-hover:text-sky-700 truncate max-w-[16rem]">
                        △{k.goteName || '—'}
                        {k.goteRate !== null && (
                          <span className="ml-1 text-xs text-slate-400">R{k.goteRate}</span>
                        )}
                      </div>
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 space-y-1">
                    {k.strategyLabel && <Chip tone="strategy">{k.strategyLabel}</Chip>}
                    <SideCell
                      mark="▲"
                      style={k.senteStyle}
                      castle={k.senteCastle}
                      attack={k.senteAttack}
                    />
                    <SideCell
                      mark="△"
                      style={k.goteStyle}
                      castle={k.goteCastle}
                      attack={k.goteAttack}
                    />
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-800">
                    {k.moveCount}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">{resultLabel(k)}</td>
                  <td className="px-5 py-2.5">
                    <Chip tone="muted">{SOURCE_LABELS[k.source]}</Chip>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {pagination && pagination.totalPages > 1 && !error && (
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-sm">
            <span className="text-slate-500">
              {pagination.page.toLocaleString()} / {pagination.totalPages.toLocaleString()} ページ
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
