/**
 * コース追加・編集ダイアログコンポーネント
 */

import { useEffect, useState } from 'react'
import type { CourseStatus } from '../../mocks/lessonData'

interface CourseDialogProps {
  /** 編集モード時の初期値 */
  initialValues?: {
    title: string
    description: string
    status: CourseStatus
  }
  onSubmit: (data: { title: string; description: string; status: CourseStatus }) => void
  onCancel: () => void
}

export function CourseDialog({ initialValues, onSubmit, onCancel }: CourseDialogProps) {
  const isEdit = !!initialValues
  const [title, setTitle] = useState(initialValues?.title ?? '')
  const [description, setDescription] = useState(initialValues?.description ?? '')
  const [status, setStatus] = useState<CourseStatus>(initialValues?.status ?? 'draft')
  const [touched, setTouched] = useState(false)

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
    if (!title.trim()) return
    onSubmit({ title: title.trim(), description: description.trim(), status })
  }

  const showError = touched && !title.trim()

  const dialogTitleId = 'course-dialog-title'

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
            {isEdit ? 'コースを編集' : 'コースを追加'}
          </h3>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="p-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                コース名 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => setTouched(true)}
                className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary ${
                  showError ? 'border-red-300' : 'border-slate-200'
                }`}
                placeholder="例: 駒の動かし方"
                autoFocus
              />
              {showError && (
                <p className="mt-1.5 text-xs text-red-500">コース名を入力してください</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">説明</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary resize-none"
                rows={3}
                placeholder="例: 将棋の基本、各駒の動き方を学ぼう"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">ステータス</label>
              <div className="flex gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="status"
                    value="draft"
                    checked={status === 'draft'}
                    onChange={() => setStatus('draft')}
                    className="w-4 h-4 text-primary focus:ring-primary"
                  />
                  <span className="text-sm text-slate-600">下書き</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="status"
                    value="published"
                    checked={status === 'published'}
                    onChange={() => setStatus('published')}
                    className="w-4 h-4 text-primary focus:ring-primary"
                  />
                  <span className="text-sm text-slate-600">公開</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="status"
                    value="archived"
                    checked={status === 'archived'}
                    onChange={() => setStatus('archived')}
                    className="w-4 h-4 text-primary focus:ring-primary"
                  />
                  <span className="text-sm text-slate-600">アーカイブ</span>
                </label>
              </div>
              <p className="mt-2 text-xs text-slate-500" data-testid="course-status-help">
                {status === 'published'
                  ? 'アプリに出します。'
                  : status === 'draft'
                    ? '作りかけ。アプリに出しません。'
                    : 'もう使わないコース。アプリに出さず、飛び級の対象にもしません。学習記録は残ります。'}
              </p>
            </div>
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
              disabled={!title.trim()}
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
