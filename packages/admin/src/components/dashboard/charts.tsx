/**
 * ダッシュボードの小さなグラフと数字の部品
 *
 * 色はアクセントの駒猫オレンジ1色（今日だけ濃く、ほかの日はうすく）。文字は slate の濃い色。
 * 線は2px、棒は24px まで・上だけ4px の角丸、目盛りの線は1px の薄いグレー。
 * どのグラフも、棒・点にマウスを乗せると日付と値が出る（値は「表で見る」にもある）。
 */

import { type ReactNode, useEffect, useRef, useState } from 'react'

import type { TrendDay } from '../../api/dashboard'
import {
  type DeltaDirection,
  formatDelta,
  formatLongDate,
  formatShortDate,
  niceScale,
} from '../../lib/dashboard/format'
import { formatRate } from '../../lib/users/format'

const ACCENT = '#FF8C42'
const ACCENT_SOFT = 'rgba(255, 140, 66, 0.32)'
const ACCENT_TRACK = '#FFE8D6'
const MUTED_LINE = '#CBD5E1'
const GRID = '#E2E8F0'
const SURFACE = '#FFFFFF'

export interface Point {
  date: string
  value: number
}

/** 要素の幅（グラフを横いっぱいに描くため） */
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width))
    })
    observer.observe(el)
    setWidth(Math.floor(el.getBoundingClientRect().width))
    return () => observer.disconnect()
  }, [])
  return { ref, width }
}

/** グラフの上に出す小さな吹き出し */
function Tooltip({ x, children }: { x: number; children: ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-slate-800 px-2 py-1 text-xs text-white shadow"
      style={{ left: x }}
    >
      {children}
    </div>
  )
}

/** 増減「▲3 きのうより」。上がるのがよい数字だけに使う（色と▲▼の両方で向きを出す） */
export function Delta({
  diff,
  label,
  className = '',
}: {
  diff: number
  label: string
  className?: string
}) {
  const direction: DeltaDirection = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat'
  const color =
    direction === 'up'
      ? 'text-emerald-700'
      : direction === 'down'
        ? 'text-rose-600'
        : 'text-slate-500'
  return (
    <span className={`inline-flex items-baseline gap-1 text-xs ${className}`}>
      <span className={`font-semibold ${color}`}>{formatDelta(diff)}</span>
      <span className="text-slate-500">{label}</span>
    </span>
  )
}

/** 縦棒のグラフ（1系列）。今日（最後の棒）だけ濃い色で、値を棒の上に出す */
export function ColumnChart({
  data,
  height = 140,
  unit,
  showAxis = true,
  ariaLabel,
}: {
  data: Point[]
  height?: number
  unit: string
  showAxis?: boolean
  ariaLabel: string
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const axisWidth = showAxis ? 28 : 0
  const topPad = 18
  const bottomPad = showAxis ? 20 : 2
  const plotW = Math.max(0, width - axisWidth)
  const plotH = height - topPad - bottomPad
  const scale = niceScale(Math.max(...data.map((d) => d.value), 0), 2)
  const slot = data.length > 0 ? plotW / data.length : 0
  const barW = Math.max(2, Math.min(24, slot - 2))
  const y = (v: number) => topPad + plotH - (v / scale.max) * plotH
  const last = data.length - 1

  return (
    <div ref={ref} className="relative" onPointerLeave={() => setHover(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={ariaLabel}>
          {showAxis &&
            scale.ticks.map((t) => (
              <g key={t}>
                <line x1={axisWidth} x2={width} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
                <text
                  x={axisWidth - 6}
                  y={y(t) + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] tabular-nums"
                >
                  {t}
                </text>
              </g>
            ))}
          {data.map((d, i) => {
            const x = axisWidth + i * slot + (slot - barW) / 2
            const top = y(d.value)
            const h = topPad + plotH - top
            const r = Math.min(4, barW / 2, h)
            const fill = i === last || i === hover ? ACCENT : ACCENT_SOFT
            return (
              <g key={d.date}>
                {h > 0 && (
                  <path
                    d={`M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${top + h} Z`}
                    fill={fill}
                  />
                )}
                {/* 当たり判定は棒より広く（すきまごと） */}
                <rect
                  x={axisWidth + i * slot}
                  y={topPad}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  onPointerEnter={() => setHover(i)}
                />
              </g>
            )
          })}
          {data.length > 0 && (
            <text
              x={axisWidth + last * slot + slot / 2}
              y={y(data[last]?.value ?? 0) - 5}
              textAnchor="middle"
              className="fill-slate-700 text-[11px] font-semibold tabular-nums"
            >
              {data[last]?.value}
            </text>
          )}
          {showAxis && data.length > 0 && (
            <>
              <text x={axisWidth} y={height - 4} className="fill-slate-400 text-[10px]">
                {formatShortDate(data[0]?.date ?? '')}
              </text>
              <text
                x={width}
                y={height - 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px]"
              >
                今日
              </text>
            </>
          )}
        </svg>
      )}
      {hover !== null && data[hover] && (
        <Tooltip x={axisWidth + hover * slot + slot / 2}>
          <span className="font-semibold">
            {data[hover]?.value}
            {unit}
          </span>
          <span className="ml-1.5 text-slate-300">{formatLongDate(data[hover]?.date ?? '')}</span>
        </Tooltip>
      )}
    </div>
  )
}

/** 小さな折れ線（数字のカードの下）。これまでは薄いグレー、今日の点だけオレンジ */
export function Sparkline({
  data,
  height = 36,
  unit,
  ariaLabel,
}: {
  data: Point[]
  height?: number
  unit: string
  ariaLabel: string
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const pad = 6
  const max = Math.max(...data.map((d) => d.value), 1)
  const x = (i: number) =>
    pad + (data.length <= 1 ? 0 : (i / (data.length - 1)) * (width - pad * 2))
  const y = (v: number) => pad + (height - pad * 2) * (1 - v / max)
  const path = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(d.value)}`).join(' ')
  const last = data.length - 1

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = (e.clientX - rect.left - pad) / Math.max(1, width - pad * 2)
    setHover(Math.min(last, Math.max(0, Math.round(ratio * last))))
  }

  return (
    <div ref={ref} className="relative" onPointerLeave={() => setHover(null)}>
      {width > 0 && data.length > 0 && (
        <svg width={width} height={height} role="img" aria-label={ariaLabel} onPointerMove={onMove}>
          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={0} y2={height} stroke={GRID} strokeWidth={1} />
          )}
          <path
            d={path}
            fill="none"
            stroke={MUTED_LINE}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <circle
            cx={x(last)}
            cy={y(data[last]?.value ?? 0)}
            r={4}
            fill={ACCENT}
            stroke={SURFACE}
            strokeWidth={2}
          />
          {hover !== null && hover !== last && (
            <circle
              cx={x(hover)}
              cy={y(data[hover]?.value ?? 0)}
              r={4}
              fill="#64748B"
              stroke={SURFACE}
              strokeWidth={2}
            />
          )}
        </svg>
      )}
      {hover !== null && data[hover] && (
        <Tooltip x={x(hover)}>
          <span className="font-semibold">
            {data[hover]?.value}
            {unit}
          </span>
          <span className="ml-1.5 text-slate-300">{formatLongDate(data[hover]?.date ?? '')}</span>
        </Tooltip>
      )}
    </div>
  )
}

/** 割合の細い棒（正解率など）。うすいオレンジの地に、濃いオレンジで埋める */
export function Meter({ value, label }: { value: number | null; label: string }) {
  const pct = value === null ? 0 : Math.round(value * 100)
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full"
      style={{ background: ACCENT_TRACK }}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: ACCENT }} />
    </div>
  )
}

/** 推移を表で見る（グラフの値をマウスなしで読めるように） */
export function TrendTable({ trend }: { trend: TrendDay[] }) {
  return (
    <details className="group">
      <summary className="cursor-pointer select-none text-xs text-slate-500 hover:text-slate-800">
        表で見る（30日）
      </summary>
      <div className="mt-3 max-h-72 overflow-y-auto rounded-lg border border-slate-200">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-3 py-1.5">日付</th>
              <th className="px-3 py-1.5 text-right">使った人</th>
              <th className="px-3 py-1.5 text-right">登録</th>
              <th className="px-3 py-1.5 text-right">レッスンの完了</th>
              <th className="px-3 py-1.5 text-right">今日の1問</th>
              <th className="px-3 py-1.5 text-right">正解率</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums text-slate-700">
            {[...trend].reverse().map((d) => (
              <tr key={d.date}>
                <td className="px-3 py-1">{formatLongDate(d.date)}</td>
                <td className="px-3 py-1 text-right">{d.activeUsers}</td>
                <td className="px-3 py-1 text-right">{d.signups}</td>
                <td className="px-3 py-1 text-right">{d.lessonCompletions}</td>
                <td className="px-3 py-1 text-right">{d.dailyAttempts}</td>
                <td className="px-3 py-1 text-right">
                  {formatRate(d.dailyAttempts === 0 ? null : d.dailyCorrect / d.dailyAttempts)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

/** 白いカード（ほかの画面と同じ角丸・枠線） */
export function Panel({
  title,
  aside,
  children,
  className = '',
}: {
  title?: string
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white ${className}`}>
      {title && (
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className="text-sm font-medium text-slate-500">{title}</h2>
          {aside}
        </div>
      )}
      <div className="px-5 pb-4 pt-2">{children}</div>
    </section>
  )
}

/** 推移から1つの値だけ取り出す */
export function pick(trend: TrendDay[], key: keyof Omit<TrendDay, 'date'>): Point[] {
  return trend.map((d) => ({ date: d.date, value: d[key] }))
}
