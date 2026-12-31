/**
 * 取り込みの差分（足す・変わる・消える）の表示
 *
 * 試しに取り込んだ（dry run）結果を見せ、確かめてから実行する。
 */

import type { ReactNode } from 'react'

import type { DiffGroup, DiffName } from '../../lib/safety/importDiff'

/** 名前を全部は出さず、多いときは折りたたむ */
const VISIBLE_NAMES = 12

function NameList({ names, tone }: { names: DiffName[]; tone: 'add' | 'update' | 'delete' | 'skip' }) {
  if (names.length === 0) return null
  const color = {
    add: 'text-emerald-800',
    update: 'text-sky-800',
    delete: 'text-red-700',
    skip: 'text-slate-500',
  }[tone]
  const render = (n: DiffName, i: number) => (
    <li key={`${n.where ?? ''}-${n.name}-${i}`} className={`${color} leading-relaxed`}>
      {n.where && <span className="text-slate-400">{n.where} › </span>}
      <span className="font-medium">{n.name}</span>
      {n.note && (
        <span className={`ml-2 text-xs ${n.warn ? 'font-semibold text-red-600' : 'text-slate-500'}`}>
          （{n.note}）
        </span>
      )}
    </li>
  )
  const head = names.slice(0, VISIBLE_NAMES)
  const rest = names.slice(VISIBLE_NAMES)
  return (
    <ul className="mt-1 ml-4 list-disc text-sm">
      {head.map(render)}
      {rest.length > 0 && (
        <li className="list-none -ml-4">
          <details>
            <summary className="cursor-pointer text-xs text-slate-500">ほか {rest.length}件</summary>
            <ul className="ml-4 list-disc">{rest.map((n, i) => render(n, i + VISIBLE_NAMES))}</ul>
          </details>
        </li>
      )}
    </ul>
  )
}

function Count({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${
        value > 0 ? tone : 'bg-slate-100 text-slate-400'
      }`}
    >
      {label} {value}
    </span>
  )
}

export function ImportDiffPanel({
  groups,
  heading,
  children,
}: {
  groups: DiffGroup[]
  heading: ReactNode
  /** 下に置くボタンなど */
  children?: ReactNode
}) {
  return (
    <div
      className="rounded-xl border-2 border-sky-200 bg-sky-50/40 p-5 space-y-4"
      data-testid="import-diff-panel"
    >
      <div className="text-sm text-slate-700">{heading}</div>
      {groups.map((g) => (
        <div key={g.title} className="rounded-lg bg-white border border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-800 mr-2">{g.title}</h4>
            <Count label="足す" value={g.added.length} tone="bg-emerald-100 text-emerald-800" />
            <Count label="変わる" value={g.updated.length} tone="bg-sky-100 text-sky-800" />
            <Count label="消える" value={g.deleted.length} tone="bg-red-100 text-red-700" />
            <span className="text-xs text-slate-400">変わらない {g.unchangedCount}</span>
            {g.skipped.length > 0 && (
              <span className="text-xs text-slate-400">スキップ {g.skipped.length}</span>
            )}
          </div>
          <NameList names={g.added} tone="add" />
          <NameList names={g.updated} tone="update" />
          <NameList names={g.deleted} tone="delete" />
          {g.skipped.length > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-slate-500">
                スキップするもの（すでにある）
              </summary>
              <NameList names={g.skipped} tone="skip" />
            </details>
          )}
        </div>
      ))}
      {children}
    </div>
  )
}
