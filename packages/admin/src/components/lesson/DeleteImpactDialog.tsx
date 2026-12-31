/**
 * 削除の確認ダイアログ（何に影響するかを出す）
 *
 * 開くと GET /api/admin/lesson/{courses|sections|lessons}/:id/impact で影響を読み、
 * 消えるレッスンの数・進めている人・終えた人・飛び級・ご意見を出す。
 * 影響があれば「下書き・アーカイブにする」を勧める（コースならその場で変えられる）。
 * 本番につないでいるときは、削除の前に「本番」と打ってもらう。
 */

import type { CourseStatus } from '@komaneko/shared'
import { useEffect, useState } from 'react'

import { type DeleteImpact, getDeleteImpact } from '../../api/lesson'
import { formatApiError } from '../../lib/safety/apiError'
import { isProductionApi } from '../../lib/safety/apiEnv'
import { confirmProduction } from '../../lib/safety/confirmDanger'
import {
  deleteRecommendation,
  describeDeleteImpact,
  targetLabel,
} from '../../lib/safety/deleteImpact'

interface DeleteImpactDialogProps {
  target: DeleteImpact['target']
  id: string
  title: string
  /** 削除する（呼ぶ側で API を呼んで一覧を読み直す） */
  onDelete: () => Promise<void>
  /** コースの公開状態を変える（コースのときだけ。消す代わりに下書き・アーカイブにする） */
  onChangeStatus?: (status: Extract<CourseStatus, 'draft' | 'archived'>) => Promise<void>
  onClose: () => void
}

export function DeleteImpactDialog({
  target,
  id,
  title,
  onDelete,
  onChangeStatus,
  onClose,
}: DeleteImpactDialogProps) {
  const [impact, setImpact] = useState<DeleteImpact | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    getDeleteImpact(target, id)
      .then((data) => {
        if (!cancelled) setImpact(data)
      })
      .catch((e) => {
        if (!cancelled) setError(formatApiError(e, '影響を読めませんでした'))
      })
    return () => {
      cancelled = true
    }
  }, [target, id])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose, busy])

  const label = targetLabel(target)
  const recommendation = impact ? deleteRecommendation(impact) : null
  const production = isProductionApi()

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
      onClose()
    } catch (e) {
      setError(formatApiError(e, '失敗しました'))
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = () => {
    if (!confirmProduction(`${label}「${title}」を削除`)) return
    void run(onDelete)
  }

  const handleStatus = (status: 'draft' | 'archived') => {
    if (!onChangeStatus) return
    void run(() => onChangeStatus(status))
  }

  const dialogTitleId = 'delete-impact-title'

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      onClick={() => !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={dialogTitleId}
        className="bg-white rounded-xl shadow-xl w-full max-w-lg mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 id={dialogTitleId} className="text-lg font-semibold text-slate-800">
            {label}「{title}」を削除しますか？
          </h3>
          {production && (
            <p className="mt-1 text-sm font-semibold text-red-600">
              本番のデータです。学習記録は残りますが、戻すには同じ内容を取り込み直す必要があります。
            </p>
          )}
        </div>

        <div className="p-6 space-y-4">
          {!impact && !error && <p className="text-sm text-slate-500">影響を調べています…</p>}
          {error && (
            <p className="text-sm text-red-600 whitespace-pre-line" role="alert">
              {error}
            </p>
          )}
          {impact && (
            <>
              <table className="w-full text-sm" data-testid="delete-impact-table">
                <tbody>
                  {describeDeleteImpact(impact).map((line) => (
                    <tr key={line.label} className="border-b border-slate-50 last:border-b-0">
                      <td className="py-1.5 text-slate-600">{line.label}</td>
                      <td
                        className={`py-1.5 text-right font-medium tabular-nums ${
                          line.warn ? 'text-red-600' : 'text-slate-800'
                        }`}
                      >
                        {line.value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {recommendation ? (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <p className="font-semibold">消すより、下書きかアーカイブがおすすめです</p>
                  <p className="mt-1">{recommendation}</p>
                  {onChangeStatus && (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatus('archived')}
                        className="px-3 py-1.5 rounded-md bg-slate-700 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                      >
                        アーカイブにする
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatus('draft')}
                        className="px-3 py-1.5 rounded-md border border-amber-400 bg-white text-amber-900 text-xs font-medium hover:bg-amber-100 disabled:opacity-50"
                      >
                        下書きにする
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  利用者の記録・飛び級・ご意見には関わりません。
                </p>
              )}
            </>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 rounded-b-xl flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 transition-colors"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={busy || !impact}
            className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? '処理中…' : production ? '本番で削除する' : '削除する'}
          </button>
        </div>
      </div>
    </div>
  )
}
