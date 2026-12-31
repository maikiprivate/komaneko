/**
 * 参考棋譜を盤で再生する（手元だけ）
 *
 * ←→ キーで1手ずつ、Home・End で最初・最後へ。指し手の一覧を押すとその局面へ。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { type KifuDetail, deleteKifu, getKifu } from '../../api/kifu'
import { ShogiBoardWithStands } from '../../components/shogi/ShogiBoardWithStands'
import {
  SOURCE_LABELS,
  attackLabel,
  castleLabel,
  lastMoveOf,
  resultLabel,
  styleLabel,
} from '../../lib/kifu/kifu'
import { parseSfen } from '../../lib/shogi/sfen'
import type { Perspective } from '../../lib/shogi/types'
import { formatDateTime } from '../../lib/users/format'

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-1.5 border-b border-slate-100 last:border-0 text-sm">
      <span className="w-20 flex-shrink-0 text-slate-500">{label}</span>
      <span className="text-slate-800 min-w-0 break-words">{children}</span>
    </div>
  )
}

const navButton =
  'px-3 py-1.5 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40'

export function KifuView() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [kifu, setKifu] = useState<KifuDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ply, setPly] = useState(0)
  const [perspective, setPerspective] = useState<Perspective>('sente')
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    getKifu(id)
      .then((k) => {
        if (!alive) return
        setKifu(k)
        setPly(0)
      })
      .catch(
        (err) => alive && setError(err instanceof Error ? err.message : '棋譜の取得に失敗しました'),
      )
    return () => {
      alive = false
    }
  }, [id])

  const last = kifu ? kifu.replay.length - 1 : 0
  const go = useCallback((next: number) => setPly(Math.max(0, Math.min(last, next))), [last])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.key === 'ArrowRight') go(ply + 1)
      else if (e.key === 'ArrowLeft') go(ply - 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(last)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, ply, last])

  // 選んだ手が指し手の一覧に見えるようにする
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-ply="${ply}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [ply])

  const step = kifu?.replay[ply]
  const boardState = useMemo(() => (step ? parseSfen(step.sfen) : null), [step])

  const onDelete = async () => {
    if (!kifu || !window.confirm('この棋譜を消しますか？')) return
    await deleteKifu(kifu.id)
    navigate('/kifu')
  }

  if (error) {
    return (
      <div className="p-8 max-w-6xl mx-auto">
        <Link to="/kifu" className="text-sm text-slate-500 hover:underline">
          ← 参考棋譜
        </Link>
        <div className="mt-6 text-red-600 text-sm">{error}</div>
      </div>
    )
  }
  if (!kifu || !step || !boardState) {
    return <div className="p-8 text-sm text-slate-500">読み込み中…</div>
  }

  const title =
    kifu.strategyLabel || `▲${styleLabel(kifu.senteStyle)} vs △${styleLabel(kifu.goteStyle)}`

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <Link to="/kifu" className="text-sm text-slate-500 hover:underline">
            ← 参考棋譜
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-800">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">
            ▲{kifu.senteName || '—'} 対 △{kifu.goteName || '—'}・{formatDateTime(kifu.playedAt)}・
            {resultLabel(kifu)}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setPerspective((p) => (p === 'sente' ? 'gote' : 'sente'))}
            className={navButton}
          >
            盤を回す
          </button>
          {kifu.source === 'manual' && (
            <button
              type="button"
              onClick={onDelete}
              className="px-3 py-1.5 text-sm text-red-600 bg-white border border-slate-200 rounded-lg hover:bg-red-50"
            >
              消す
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-5 items-start">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <ShogiBoardWithStands
            boardState={boardState}
            perspective={perspective}
            cellSize={42}
            lastMove={lastMoveOf(step.usi)}
          />
          <div className="mt-3 flex items-center justify-center gap-2">
            <button type="button" className={navButton} onClick={() => go(0)} disabled={ply === 0}>
              ⏮ 最初
            </button>
            <button
              type="button"
              className={navButton}
              onClick={() => go(ply - 1)}
              disabled={ply === 0}
            >
              ◀ 戻る
            </button>
            <span className="w-28 text-center text-sm tabular-nums text-slate-700">
              {ply} / {last} 手
            </span>
            <button
              type="button"
              className={navButton}
              onClick={() => go(ply + 1)}
              disabled={ply === last}
            >
              進む ▶
            </button>
            <button
              type="button"
              className={navButton}
              onClick={() => go(last)}
              disabled={ply === last}
            >
              最後 ⏭
            </button>
          </div>
          <p className="mt-2 text-center text-xs text-slate-400">← → キーでも動かせます</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3 w-48 flex-shrink-0">
          <div className="px-1 pb-2 text-xs font-medium text-slate-500">指し手</div>
          <div ref={listRef} className="h-[480px] overflow-y-auto text-sm">
            {kifu.replay.map((s) => (
              <button
                key={s.ply}
                type="button"
                data-ply={s.ply}
                onClick={() => setPly(s.ply)}
                className={`w-full text-left px-2 py-0.5 rounded tabular-nums ${
                  s.ply === ply ? 'bg-orange-100 text-orange-800 font-medium' : 'hover:bg-slate-50'
                }`}
              >
                <span className="inline-block w-8 text-right mr-2 text-slate-400">
                  {s.ply === 0 ? '' : s.ply}
                </span>
                {s.label}
              </button>
            ))}
            {kifu.endReason && (
              <div className="px-2 py-1 text-slate-500">
                <span className="inline-block w-8 mr-2" />
                {resultLabel(kifu)}
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-3">
            <div className="text-sm font-medium text-slate-700 mb-1">
              戦型・囲い（自動で決めた目安）
            </div>
            <InfoRow label="先手">
              {styleLabel(kifu.senteStyle)}・{castleLabel(kifu.senteCastle)}
              {kifu.senteAttack && `・${attackLabel(kifu.senteAttack)}`}
              {kifu.senteCastlePly !== null && (
                <button
                  type="button"
                  onClick={() => go(kifu.senteCastlePly ?? 0)}
                  className="ml-2 text-xs text-sky-700 hover:underline"
                >
                  {kifu.senteCastlePly}手目で完成 →
                </button>
              )}
            </InfoRow>
            <InfoRow label="後手">
              {styleLabel(kifu.goteStyle)}・{castleLabel(kifu.goteCastle)}
              {kifu.goteAttack && `・${attackLabel(kifu.goteAttack)}`}
              {kifu.goteCastlePly !== null && (
                <button
                  type="button"
                  onClick={() => go(kifu.goteCastlePly ?? 0)}
                  className="ml-2 text-xs text-sky-700 hover:underline"
                >
                  {kifu.goteCastlePly}手目で完成 →
                </button>
              )}
            </InfoRow>
            <p className="mt-2 text-xs text-slate-400 leading-relaxed">
              戦型は30手目までに飛車が自陣の２段目のどの筋にいたか、囲いは80手目までにそろった形、攻め方は50手目までに右の銀が通ったマス（と４五の歩）で決めています
            </p>
          </div>
          {kifu.source === 'yaneuraou' && (
            <div className="bg-amber-50/60 rounded-xl border border-amber-200 px-4 py-3">
              <div className="text-sm font-medium text-slate-700 mb-1">
                やねうら王で作った棋譜（戦法を決めて対局）
              </div>
              <InfoRow label="戦法">
                {kifu.strategyLabel || '—'}
                {kifu.strategy && (
                  <Link
                    to={`/kifu?source=yaneuraou&strategy=${encodeURIComponent(kifu.strategy)}`}
                    className="ml-2 text-xs text-sky-700 hover:underline"
                  >
                    同じ戦法の棋譜 →
                  </Link>
                )}
              </InfoRow>
              <InfoRow label="作り方">{kifu.genMethod || '—'}</InfoRow>
              <InfoRow label="1手の読み">
                {kifu.genNodes !== null ? `${kifu.genNodes.toLocaleString()} 局面` : '—'}
              </InfoRow>
              <InfoRow label="エンジン">{kifu.genEval || '—'}</InfoRow>
              <InfoRow label="種">{kifu.genSeed ?? '—'}</InfoRow>
            </div>
          )}
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-3">
            <div className="text-sm font-medium text-slate-700 mb-1">対局</div>
            <InfoRow label="先手">
              {kifu.senteName || '—'}
              {kifu.senteRate !== null && (
                <span className="ml-2 text-slate-500">R{kifu.senteRate}</span>
              )}
            </InfoRow>
            <InfoRow label="後手">
              {kifu.goteName || '—'}
              {kifu.goteRate !== null && (
                <span className="ml-2 text-slate-500">R{kifu.goteRate}</span>
              )}
            </InfoRow>
            <InfoRow label="対局日時">{formatDateTime(kifu.playedAt)}</InfoRow>
            <InfoRow label="結果">
              {resultLabel(kifu)}・{kifu.moveCount}手
            </InfoRow>
            <InfoRow label="出典">
              {SOURCE_LABELS[kifu.source]}
              {kifu.sourceNote && <span className="ml-2 text-slate-500">{kifu.sourceNote}</span>}
              {kifu.source === 'floodgate' && kifu.sourceRef && (
                <div className="text-xs text-slate-400 break-all">{kifu.sourceRef}</div>
              )}
            </InfoRow>
            {kifu.tags.length > 0 && <InfoRow label="タグ">{kifu.tags.join('、')}</InfoRow>}
            {kifu.note && <InfoRow label="メモ">{kifu.note}</InfoRow>}
          </div>
          <div className="bg-white rounded-xl border border-slate-200 px-4 py-3">
            <div className="text-sm font-medium text-slate-700 mb-1">この局面（SFEN）</div>
            <code className="block text-xs text-slate-600 break-all">{step.sfen}</code>
          </div>
        </div>
      </div>
    </div>
  )
}
