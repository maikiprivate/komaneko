/**
 * 対局のステップの確かめ（右のパネル）
 *
 * - 形の検査（validateMatchContent）と、将棋のルールでの確かめ（局面・お手本。app の checkMatch）
 * - CPU 同士の達成率: 学ぶ人の役（はじめて役・でたらめ役）と駒猫で何局も指す（app の simulateMatchAsync）。
 *   中身を変えると少し待ってから指し直す
 * - 「▶ 解いて確かめる」: アプリと同じ画面で対局する（保存してから）
 * 詳細: docs/designs/lesson-match.md
 */

import { type MatchStepContent, validateMatchContent } from '@komaneko/shared'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { checkMatch } from '../../../../app/lib/lesson/match/check'
import {
  LEARNER_ROLE_LABELS,
  type LearnerRole,
  type MatchSimResult,
  judgeBalance,
  simulateMatchAsync,
} from '../../../../app/lib/lesson/match/simulate'

/** 役ごとに指す局の数 */
export const SIM_GAMES = 40

const LEVEL_CLASS = {
  ok: 'text-green-700',
  warn: 'text-amber-600',
  error: 'text-red-600',
} as const

interface MatchCheckPanelProps {
  sfen: string
  content: MatchStepContent
  /** 保存済みなら「解いて確かめる」の行き先 */
  playPath: string | null
  /** 保存していない変更があるか */
  dirty: boolean
}

export function MatchCheckPanel({ sfen, content, playPath, dirty }: MatchCheckPanelProps) {
  const shapeErrors = useMemo(() => validateMatchContent(content), [content])
  const items = useMemo(
    () => (shapeErrors.length === 0 ? checkMatch(sfen, content) : []),
    [sfen, content, shapeErrors],
  )
  const canSimulate = shapeErrors.length === 0 && items.every((i) => i.level !== 'error')

  const [results, setResults] = useState<Partial<Record<LearnerRole, MatchSimResult>>>({})
  const [progress, setProgress] = useState<number | null>(null)
  const key = `${sfen}|${JSON.stringify(content)}`
  // 中身（key）が変わったときだけ指し直す（content は毎回新しいオブジェクトなので key にまとめる）
  // biome-ignore lint/correctness/useExhaustiveDependencies: key にまとめてある
  useEffect(() => {
    setResults({})
    if (!canSimulate) {
      setProgress(null)
      return
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      const next: Partial<Record<LearnerRole, MatchSimResult>> = {}
      for (const [i, role] of (['beginner', 'random'] as const).entries()) {
        const r = await simulateMatchAsync(sfen, content, role, SIM_GAMES, {
          isCancelled: () => cancelled,
          onProgress: (done) => setProgress(i * SIM_GAMES + done),
        })
        if (!r || cancelled) return
        next[role] = r
        setResults({ ...next })
      }
      setProgress(null)
    }, 700)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [key, canSimulate])

  const balance =
    results.beginner && results.random ? judgeBalance(results.beginner, results.random) : null

  return (
    <div className="h-full overflow-auto p-4 space-y-4 text-sm" data-testid="match-check-panel">
      <h3 className="font-bold text-slate-700">確かめ（保存の前に自動）</h3>
      {shapeErrors.length > 0 && (
        <ul className="space-y-1">
          {shapeErrors.map((e) => (
            <li key={e} className="text-red-600">
              ✕ {e}
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.label}>
              <div className="font-medium text-slate-700">{item.label}</div>
              <div className={LEVEL_CLASS[item.level]}>
                {item.level === 'ok' ? '✓ ' : item.level === 'warn' ? '△ ' : '✕ '}
                {item.detail}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div>
        <div className="font-medium text-slate-700">CPU 同士の達成率（各 {SIM_GAMES} 局）</div>
        {!canSimulate ? (
          <p className="text-slate-400 text-xs">上の ✕ を直すと指します</p>
        ) : (
          <table className="w-full text-xs mt-1" data-testid="match-sim-table">
            <tbody>
              {(['beginner', 'random'] as const).map((role) => {
                const r = results[role]
                return (
                  <tr key={role} className="border-b border-slate-100">
                    <td className="py-1 text-slate-600">{LEARNER_ROLE_LABELS[role]}</td>
                    <td className="py-1 text-right font-bold">
                      {r ? `${Math.round((r.cleared / r.games) * 100)}%` : '…'}
                    </td>
                    <td className="py-1 text-right text-slate-500">
                      {r?.averageMoves != null ? `平均${r.averageMoves.toFixed(1)}手` : ''}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        {progress !== null && (
          <p className="text-xs text-slate-400 mt-1">
            指しています… {progress} / {SIM_GAMES * 2}
          </p>
        )}
        {results.beginner?.fastest != null && (
          <p className="text-xs text-slate-500 mt-1">
            いちばん早い達成: {results.beginner.fastest}手（はじめて役）
          </p>
        )}
        {balance && (
          <p className={`mt-1 font-bold ${LEVEL_CLASS[balance.level]}`}>{balance.text}</p>
        )}
        <p className="text-xs text-slate-400 mt-1">
          はじめて役 = 「はじめて」の段で指し、目的を知っている。でたらめ役 =
          目的を知らずにでたらめに指す。 目安: はじめて役が7割以上、でたらめ役が5割以下
        </p>
      </div>

      <div className="pt-2 border-t border-slate-100">
        {playPath && !dirty ? (
          <Link
            to={playPath}
            className="inline-block px-3 py-2 rounded-lg bg-primary text-white font-bold text-xs"
          >
            ▶ 解いて確かめる（スマホの枠）
          </Link>
        ) : (
          <p className="text-xs text-slate-400">
            保存すると「▶ 解いて確かめる」でアプリと同じ画面で対局できます
          </p>
        )}
      </div>
    </div>
  )
}
