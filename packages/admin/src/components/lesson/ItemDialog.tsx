/**
 * 汎用アイテム追加・編集ダイアログコンポーネント
 * セクション・レッスンの追加・編集で共通利用
 */

import { LESSON_HEART_COST_MAX, defaultLessonHeartCost } from '@komaneko/shared'
import { useEffect, useState } from 'react'

/** 送信の中身（review・heartCost はレッスンのときだけ） */
export interface ItemDialogResult {
  title: string
  review?: boolean
  /** 完了で使うハートの数。null は自動 */
  heartCost?: number | null
}

const HEART_COST_CHOICES = Array.from({ length: LESSON_HEART_COST_MAX + 1 }, (_, i) => i)

interface ItemDialogProps {
  /** 追加モード時のタイトル */
  addTitle: string
  /** 編集モード時のタイトル */
  editTitle: string
  /** 親要素名（サブタイトルとして表示） */
  parentName: string
  /** 入力フィールドのラベル */
  inputLabel: string
  /** プレースホルダー */
  placeholder: string
  /** 編集モード時の初期値 */
  initialValue?: string
  /**
   * 「おさらいのレッスン」のチェックを出す（レッスンのときだけ渡す）。値は初期値
   * 送信時は review に結果が入る
   */
  reviewOption?: { initial: boolean }
  /**
   * 「ハートの数」を出す（レッスンのときだけ渡す）。initial は今の値（null は自動）、
   * steps は自動のときの数を出すためのステップの種類。送信時は heartCost に結果が入る
   */
  heartOption?: { initial: number | null; steps: ReadonlyArray<{ type?: unknown }> }
  /** 送信時のコールバック */
  onSubmit: (data: ItemDialogResult) => void
  /** キャンセル時のコールバック */
  onCancel: () => void
}

export function ItemDialog({
  addTitle,
  editTitle,
  parentName,
  inputLabel,
  placeholder,
  initialValue,
  reviewOption,
  heartOption,
  onSubmit,
  onCancel,
}: ItemDialogProps) {
  const isEdit = initialValue !== undefined
  const [inputValue, setInputValue] = useState(initialValue ?? '')
  const [review, setReview] = useState(reviewOption?.initial ?? false)
  const [touched, setTouched] = useState(false)
  const [heartCost, setHeartCost] = useState<number | null>(heartOption?.initial ?? null)
  // 自動のときの数（おさらいのチェックで変わる）
  const autoHeartCost = heartOption
    ? defaultLessonHeartCost(heartOption.steps, review ? 'review' : 'normal')
    : 0

  // ESCキーでダイアログを閉じる
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!inputValue.trim()) return
    onSubmit({
      title: inputValue.trim(),
      ...(reviewOption && { review }),
      ...(heartOption && { heartCost }),
    })
  }

  const showError = touched && !inputValue.trim()
  const dialogTitleId = 'item-dialog-title'

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={dialogTitleId}
        className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 id={dialogTitleId} className="text-lg font-semibold text-slate-800">
            {isEdit ? editTitle : addTitle}
          </h3>
          <p className="mt-1 text-sm text-slate-500">{parentName}</p>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="p-6">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                {inputLabel} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onBlur={() => setTouched(true)}
                className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary ${
                  showError ? 'border-red-300' : 'border-slate-200'
                }`}
                placeholder={placeholder}
                autoFocus
              />
              {showError && (
                <p className="mt-1.5 text-xs text-red-500">{inputLabel}を入力してください</p>
              )}
            </div>
            {reviewOption && (
              <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={review}
                  onChange={(e) => setReview(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  おさらいのレッスン
                  <span className="block text-xs text-slate-400">
                    前に習ったユニットの復習。アプリの道のりでは「おさらい」の丸になります（ハートの数が自動なら0）
                  </span>
                </span>
              </label>
            )}
            {heartOption && (
              <div className="mt-4">
                <label
                  htmlFor="item-dialog-heart-cost"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  使うハートの数
                </label>
                <select
                  id="item-dialog-heart-cost"
                  value={heartCost === null ? 'auto' : String(heartCost)}
                  onChange={(e) =>
                    setHeartCost(e.target.value === 'auto' ? null : Number(e.target.value))
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary"
                >
                  <option value="auto">自動（いまは {autoHeartCost}）</option>
                  {HEART_COST_CHOICES.map((n) => (
                    <option key={n} value={String(n)}>
                      {n === 0 ? '0（ハートを使わない）' : String(n)}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-xs text-slate-400">
                  レッスンを終えたときに使う数。0
                  ならアプリはハートを見ずに始めます。自動は、指す問題のない座学とおさらいは0、ほかは1
                </p>
              </div>
            )}
          </div>
          <div className="px-6 py-4 bg-slate-50 rounded-b-xl flex justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 transition-colors"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={!inputValue.trim()}
              className="px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg hover:bg-primary-dark transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isEdit ? '保存' : '追加'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
