/**
 * 詰将棋管理の一覧ページ
 *
 * 手数ごとのタブで、問題を盤面の小さな図つきで並べる（アプリを動かさずに中身を見るため）。
 * 公開・下書きの切り替え、並べ替え（手数ごとの問題番号）、削除、取り込み・書き出し（バックアップと同じ JSON）。
 * 「この手数を確かめる」で、全問をアプリの将棋エンジン（mateSolver）で確かめて結果のバッジを出す。
 */

import { type ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import {
  type DuplicateAction,
  type TsumeshogiImportResult,
  downloadBackupFile,
  exportTsumeshogi,
  importTsumeshogiFromUpload,
} from '../../api/backup'
import { ApiClientError } from '../../api/client'
import {
  type ApiTsumeshogi,
  type TsumeshogiStatus,
  deleteTsumeshogi,
  getTsumeshogiList,
  reorderTsumeshogi,
  updateTsumeshogi,
} from '../../api/tsumeshogi'
import { OrderButtons, StatusBadge } from '../../components/common'
import { ImportDiffPanel } from '../../components/common/ImportDiffPanel'
import { PreviewBoard } from '../../components/lesson/overview/PreviewBoard'
import { isProductionApi } from '../../lib/safety/apiEnv'
import { confirmDanger, confirmProduction } from '../../lib/safety/confirmDanger'
import { type DiffGroup, isEmptyDiff, tsumeshogiDiffGroups } from '../../lib/safety/importDiff'
import { parseSfen } from '../../lib/shogi/sfen'
import {
  type VerifySummary,
  moveCountTabs,
  moveItem,
  summarizeVerify,
} from '../../lib/tsumeshogi/summary'
import { verifyTsumeshogi } from '../../lib/tsumeshogi/verify'

type StatusFilter = 'all' | TsumeshogiStatus

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'published', label: '公開中' },
  { value: 'draft', label: '下書き' },
  { value: 'archived', label: 'アーカイブ' },
]

const GRADE_STYLES: Record<VerifySummary['grade'], string> = {
  ok: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  error: 'bg-red-50 text-red-700 border-red-200',
}

/** 試しに取り込んだ結果（まだ書き込んでいない） */
interface ImportPreview {
  data: unknown
  filename: string
  duplicateAction: DuplicateAction
  groups: DiffGroup[]
  result: TsumeshogiImportResult
}

function errorMessage(e: unknown): string {
  if (e instanceof ApiClientError) return e.message
  return e instanceof Error ? e.message : '不明なエラー'
}

/** 攻め方の側から見る（アプリと同じ。後手番の問題は後手から） */
function perspectiveOf(sfen: string) {
  try {
    return parseSfen(sfen).turn
  } catch {
    return 'sente' as const
  }
}

export function TsumeshogiList() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [problems, setProblems] = useState<ApiTsumeshogi[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [verified, setVerified] = useState<Map<string, VerifySummary>>(new Map())
  const [verifyProgress, setVerifyProgress] = useState<{ done: number; total: number } | null>(null)
  const cancelVerify = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null)

  const moveCount = Number(searchParams.get('moveCount') ?? 3)
  const statusFilter = (searchParams.get('status') ?? 'all') as StatusFilter

  const load = useCallback(async () => {
    try {
      setProblems(await getTsumeshogiList())
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // タブを変えたら確かめるのをやめる
  // biome-ignore lint/correctness/useExhaustiveDependencies: 手数が変わったときだけ
  useEffect(() => {
    cancelVerify.current = true
  }, [moveCount])

  const counts = useMemo(() => {
    const map = new Map<number, { total: number; published: number; draft: number }>()
    for (const p of problems ?? []) {
      const c = map.get(p.moveCount) ?? { total: 0, published: 0, draft: 0 }
      c.total++
      if (p.status === 'published') c.published++
      if (p.status === 'draft') c.draft++
      map.set(p.moveCount, c)
    }
    return map
  }, [problems])

  const tabs = useMemo(() => moveCountTabs([...counts.keys()]), [counts])
  /** この手数の問題（問題番号の順。並べ替えはこの並びで） */
  const group = useMemo(
    () => (problems ?? []).filter((p) => p.moveCount === moveCount),
    [problems, moveCount],
  )
  const visible = useMemo(
    () => (statusFilter === 'all' ? group : group.filter((p) => p.status === statusFilter)),
    [group, statusFilter],
  )

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    next.set(key, value)
    setSearchParams(next, { replace: true })
  }

  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    try {
      await task()
    } catch (e) {
      alert(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const handleToggleStatus = (p: ApiTsumeshogi) =>
    run(async () => {
      const status: TsumeshogiStatus = p.status === 'published' ? 'draft' : 'published'
      if (status === 'published') {
        const summary = summarizeVerify(verifyTsumeshogi(p.sfen, p.moveCount, p.solution))
        setVerified((m) => new Map(m).set(p.id, summary))
        if (summary.grade === 'error') {
          alert(`公開できません: ${summary.detail}`)
          return
        }
      }
      await updateTsumeshogi(p.id, { status })
      await load()
    })

  const handleMove = (index: number, delta: -1 | 1) =>
    run(async () => {
      const next = moveItem(group, index, delta)
      if (!next) return
      setProblems((all) => (all ? [...all.filter((p) => p.moveCount !== moveCount), ...next] : all))
      await reorderTsumeshogi(
        moveCount,
        next.map((p) => p.id),
      )
      await load()
    })

  const handleDelete = (p: ApiTsumeshogi) => {
    const label = `${p.moveCount}手詰 第${p.problemNumber}問`
    if (!confirmDanger(`${label}を削除しますか？（もとに戻せません）`, `${label}を削除`)) return
    return run(async () => {
      await deleteTsumeshogi(p.id)
      await load()
    })
  }

  const handleVerifyAll = async () => {
    cancelVerify.current = false
    const targets = group
    setVerifyProgress({ done: 0, total: targets.length })
    const results = new Map(verified)
    for (let i = 0; i < targets.length; i++) {
      if (cancelVerify.current) break
      const p = targets[i]!
      results.set(p.id, summarizeVerify(verifyTsumeshogi(p.sfen, p.moveCount, p.solution)))
      // 画面を止めないよう、ときどき描き直す
      if (i % 5 === 4 || i === targets.length - 1) {
        setVerified(new Map(results))
        setVerifyProgress({ done: i + 1, total: targets.length })
        await new Promise((r) => setTimeout(r, 0))
      }
    }
    setVerifyProgress(null)
  }

  const handleExport = () =>
    run(async () => {
      const result = await exportTsumeshogi()
      await downloadBackupFile(result.filename)
      setNotice(`${result.count}問を書き出しました（${result.filename}）`)
    })

  // 1. ファイルを選んだら、試しに取り込む（書き込まずに差分だけを見せる）
  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    let data: unknown
    try {
      data = JSON.parse(await file.text())
    } catch {
      alert('JSON を読めません')
      return
    }
    const duplicateAction: DuplicateAction = confirm(
      '同じ局面（または同じ手数・問題番号）の問題があったら上書きしますか？\nOK = 上書き / キャンセル = その問題は飛ばす\n\n（まず試しに取り込み、変わるものを見せます。まだ書き込みません）',
    )
      ? 'overwrite'
      : 'skip'
    setImportPreview(null)
    await run(async () => {
      const result = await importTsumeshogiFromUpload(data, duplicateAction, { dryRun: true })
      setImportPreview({
        data,
        filename: file.name,
        duplicateAction,
        groups: tsumeshogiDiffGroups(result.diff),
        result,
      })
    })
  }

  // 2. 確かめた内容で取り込む（上書きは戻せないので確認。本番なら「本番」と打ってもらう）
  const handleImportConfirm = async () => {
    if (!importPreview) return
    const { data, duplicateAction } = importPreview
    if (duplicateAction === 'overwrite') {
      if (
        !confirmDanger(
          '詰将棋を上書きで取り込みます。変わる問題は、遊んだ記録を残したまま局面・正解手順が入れ替わります。続けますか？',
          '詰将棋を上書きで取り込む',
        )
      ) {
        return
      }
    } else if (!confirmProduction('詰将棋を取り込む')) {
      return
    }
    await run(async () => {
      const result = await importTsumeshogiFromUpload(data, duplicateAction)
      setImportPreview(null)
      setNotice(
        `取り込み: ${result.total}問中 追加 ${result.created}・上書き ${result.updated}・飛ばした ${result.skipped}`,
      )
      await load()
    })
  }

  if (error) {
    return (
      <div className="p-8 max-w-6xl mx-auto">
        <div className="flex flex-col items-center justify-center py-16">
          <div className="text-red-500 mb-4">{error}</div>
          <button
            type="button"
            onClick={load}
            className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark"
          >
            再読み込み
          </button>
        </div>
      </div>
    )
  }

  if (!problems) {
    return (
      <div className="p-8 max-w-6xl mx-auto">
        <div className="flex items-center justify-center py-16">
          <div className="text-slate-500">読み込み中...</div>
        </div>
      </div>
    )
  }

  const reorderable = statusFilter === 'all'
  const groupCounts = counts.get(moveCount)

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* ヘッダー */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">詰将棋管理</h1>
          <p className="mt-1 text-sm text-slate-500">
            問題の追加・編集・公開・並べ替え。並び順はアプリの一覧の順（手数ごとの問題番号）です
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={busy}
            className="px-3 py-2 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            書き出し（JSON）
          </button>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={busy}
            className="px-3 py-2 text-sm text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            取り込み（JSON）
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleImportFile}
          />
          <Link
            to={`/tsumeshogi/new?moveCount=${moveCount}`}
            className="px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary-dark"
          >
            ＋ 問題を追加
          </Link>
        </div>
      </div>

      {notice && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-emerald-600">
            ×
          </button>
        </div>
      )}

      {importPreview && (
        <div className="mb-5">
          <ImportDiffPanel
            groups={importPreview.groups}
            heading={
              <p>
                <span className="font-semibold">{importPreview.filename}</span> を
                {importPreview.duplicateAction === 'overwrite' ? '上書き' : 'スキップ'}
                で取り込むと、こうなります（まだ書き込んでいません）。
              </p>
            }
          >
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleImportConfirm}
                disabled={busy || isEmptyDiff(importPreview.groups)}
                className={`px-4 py-2 text-sm font-medium text-white rounded-lg disabled:opacity-50 ${
                  importPreview.duplicateAction === 'overwrite' || isProductionApi()
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-primary hover:bg-primary-dark'
                }`}
              >
                {isProductionApi() ? 'この内容で本番に取り込む' : 'この内容で取り込む'}
              </button>
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800"
              >
                やめる
              </button>
              {isEmptyDiff(importPreview.groups) && (
                <span className="text-xs text-slate-500">変わるものがありません</span>
              )}
            </div>
          </ImportDiffPanel>
        </div>
      )}

      {/* 手数のタブ */}
      <div className="flex items-end gap-1 border-b border-slate-200 mb-4">
        {tabs.map((n) => {
          const c = counts.get(n)
          const active = n === moveCount
          return (
            <button
              type="button"
              key={n}
              onClick={() => setParam('moveCount', String(n))}
              className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                active
                  ? 'border-primary text-primary'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {n}手詰
              <span className="ml-1.5 text-xs text-slate-400">{c?.total ?? 0}</span>
            </button>
          )
        })}
      </div>

      {/* 絞り込み・確かめる */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            {STATUS_FILTERS.map((f) => (
              <button
                type="button"
                key={f.value}
                onClick={() => setParam('status', f.value)}
                className={`px-3 py-1 rounded-md text-xs font-medium ${
                  statusFilter === f.value
                    ? 'bg-white text-slate-800 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500">
            公開中 {groupCounts?.published ?? 0}・下書き {groupCounts?.draft ?? 0}
            {!reorderable && '（並べ替えは「すべて」で）'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {verifyProgress ? (
            <>
              <span className="text-xs text-slate-500">
                確かめています… {verifyProgress.done}/{verifyProgress.total}
              </span>
              <button
                type="button"
                onClick={() => {
                  cancelVerify.current = true
                }}
                className="px-3 py-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg"
              >
                やめる
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleVerifyAll}
              disabled={group.length === 0}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
            >
              将棋エンジンで全部確かめる（詰み・余詰）
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="py-16 text-center text-slate-400">この条件の問題はありません</div>
      ) : (
        <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">
          {visible.map((p) => {
            const index = group.indexOf(p)
            const summary = verified.get(p.id)
            return (
              <div
                key={p.id}
                data-testid="tsumeshogi-card"
                className="bg-white rounded-xl border border-slate-200 p-3 flex flex-col gap-2 hover:border-slate-300 hover:shadow-sm transition"
              >
                <div className="flex items-center justify-between">
                  <Link
                    to={`/tsumeshogi/${p.id}`}
                    className="font-bold text-slate-800 hover:text-primary"
                  >
                    第{p.problemNumber}問
                    <span className="ml-1.5 text-xs font-normal text-slate-400">
                      {p.moveCount}手詰
                    </span>
                  </Link>
                  <StatusBadge status={p.status} />
                </div>
                <Link to={`/tsumeshogi/${p.id}`} className="flex justify-center py-1">
                  <PreviewBoard
                    sfen={p.sfen}
                    perspective={perspectiveOf(p.sfen)}
                    showHands
                    cellSize={22}
                  />
                </Link>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500">
                    解いた人 <b className="text-slate-700">{p.solvedUsers}</b> / 遊んだ人{' '}
                    {p.playedUsers}
                  </span>
                  {p.solution.length > 0 && (
                    <span className="px-1.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                      手順あり
                    </span>
                  )}
                  {p.explanation && (
                    <span className="px-1.5 rounded bg-violet-50 text-violet-700 border border-violet-200">
                      解説あり
                    </span>
                  )}
                  {summary && (
                    <span
                      title={summary.detail}
                      className={`px-1.5 rounded border ${GRADE_STYLES[summary.grade]}`}
                    >
                      {summary.label}
                    </span>
                  )}
                </div>
                {summary?.detail && (
                  <p className="text-[11px] leading-snug text-slate-500 line-clamp-2">
                    {summary.detail}
                  </p>
                )}
                <div className="mt-auto flex items-center justify-between pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-1">
                    <Link
                      to={`/tsumeshogi/${p.id}`}
                      className="px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                    >
                      編集
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(p)}
                      disabled={busy || p.status === 'archived'}
                      className="px-2.5 py-1 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
                    >
                      {p.status === 'published' ? '下書きに戻す' : '公開する'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(p)}
                      disabled={busy}
                      className="px-2 py-1 text-xs text-red-600 border border-slate-200 rounded-lg hover:bg-red-50 disabled:opacity-40"
                    >
                      削除
                    </button>
                  </div>
                  {reorderable && (
                    <OrderButtons
                      onMoveUp={() => handleMove(index, -1)}
                      onMoveDown={() => handleMove(index, 1)}
                      canMoveUp={!busy && index > 0}
                      canMoveDown={!busy && index < group.length - 1}
                    />
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
