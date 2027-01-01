/**
 * レッスン行コンポーネント
 */

import { Link } from 'react-router-dom'
import { heartCostLabel } from '../../lib/lesson/overview'
import type { Lesson } from '../../mocks/lessonData'
import { ActionButton, OrderButtons } from '../common'

interface LessonRowProps {
  lesson: Lesson
  sectionName: string
  index: number
  total: number
  onEdit: (lesson: Lesson, sectionName: string) => void
  onDelete: (lessonId: string) => void
  onMoveUp: (lessonId: string) => void
  onMoveDown: (lessonId: string) => void
}

export function LessonRow({
  lesson,
  sectionName,
  index,
  total,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
}: LessonRowProps) {
  return (
    <div className="flex items-center py-3.5 px-5 bg-white border-b border-slate-100 last:border-b-0 hover:bg-slate-50/50 transition-colors">
      <div className="w-6 flex justify-center mr-3">
        <div className="w-2 h-2 rounded-full bg-slate-300" />
      </div>
      <div className="flex-1 min-w-0">
        <span className="text-sm text-slate-700 leading-relaxed">{lesson.title}</span>
        {lesson.kind === 'review' && (
          <span
            className="ml-2 px-1.5 py-0.5 text-[11px] font-medium rounded bg-orange-50 text-orange-600 border border-orange-200"
            title="おさらいのレッスン（ハートを使わない）"
          >
            おさらい
          </span>
        )}
        <span className="ml-3 text-xs text-slate-400">{lesson.problems.length}問</span>
        <span
          className="ml-2 text-xs text-rose-500"
          title="レッスンを終えたときに使うハートの数（「編集」で変える）"
        >
          {heartCostLabel(lesson.problems, lesson.kind, lesson.heartCost)}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Link to={`/lessons/problems/${lesson.id}`} onClick={(e) => e.stopPropagation()}>
          <ActionButton variant="primary">問題編集</ActionButton>
        </Link>
        <ActionButton onClick={() => onEdit(lesson, sectionName)}>編集</ActionButton>
        <ActionButton
          variant="danger"
          // 確認は一覧の削除ダイアログ（影響を出す）で行う
          onClick={() => onDelete(lesson.id)}
        >
          削除
        </ActionButton>
        <OrderButtons
          onMoveUp={() => onMoveUp(lesson.id)}
          onMoveDown={() => onMoveDown(lesson.id)}
          canMoveUp={index > 0}
          canMoveDown={index < total - 1}
        />
      </div>
    </div>
  )
}
