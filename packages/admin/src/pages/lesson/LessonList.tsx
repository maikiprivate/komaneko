/**
 * レッスン管理一覧ページ
 *
 * コース → セクション → レッスン のネスト型テーブル
 */

import {
  type LessonKind,
  type LessonStepType,
  normalizeLessonKind,
  normalizeLessonStepType,
} from '@komaneko/shared'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  type ApiCourse,
  type ApiLesson,
  type ApiSection,
  createCourse,
  createLesson,
  createSection,
  deleteCourse,
  deleteLesson,
  deleteSection,
  getCourses,
  reorderCourses,
  reorderLessons,
  reorderSections,
  updateCourse,
  updateLesson,
  updateSection,
} from '../../api/lesson'
import { CourseDialog, CourseRow, ItemDialog } from '../../components/lesson'
import { DeleteImpactDialog } from '../../components/lesson/DeleteImpactDialog'
import type { ItemDialogResult } from '../../components/lesson/ItemDialog'
import { formatApiError } from '../../lib/safety/apiError'
// 公開状態は draft・published・archived（API・バックアップの形式と同じ。アプリに出すのは published だけ）
import type { CourseStatus } from '../../mocks/lessonData'

// =============================================================================
// 型定義（UIコンポーネント用）
// =============================================================================

/** 問題（UI用、既存コンポーネントとの互換性のため） */
interface UiProblem {
  id: string
  order: number
  type: LessonStepType
  sfen: string
  instruction: string
  correctMove: {
    from: { row: number; col: number }
    to: { row: number; col: number }
    promote?: boolean
  }
}

/** レッスン（UI用） */
interface UiLesson {
  id: string
  order: number
  title: string
  kind: LessonKind
  /** 完了で使うハートの数。null は自動 */
  heartCost: number | null
  problems: UiProblem[]
}

/** セクション（UI用） */
interface UiSection {
  id: string
  order: number
  title: string
  lessons: UiLesson[]
}

/** コース（UI用） */
interface UiCourse {
  id: string
  order: number
  title: string
  description: string
  status: CourseStatus
  sections: UiSection[]
}

// =============================================================================
// 変換関数
// =============================================================================

/** APIレッスンをUIレッスンに変換 */
function toUiLesson(apiLesson: ApiLesson): UiLesson {
  return {
    id: apiLesson.id,
    order: apiLesson.order,
    title: apiLesson.title,
    kind: normalizeLessonKind(apiLesson.kind),
    heartCost: apiLesson.heartCost ?? null,
    // 問題は一覧では表示しないため簡易変換（種類はハートの数の自動に使う）
    problems: apiLesson.problems.map((p) => ({
      id: p.id,
      order: p.order,
      type: normalizeLessonStepType(p.type),
      sfen: p.sfen,
      instruction: p.instruction,
      correctMove: { from: { row: 0, col: 0 }, to: { row: 0, col: 0 } },
    })),
  }
}

/** APIセクションをUIセクションに変換 */
function toUiSection(apiSection: ApiSection): UiSection {
  return {
    id: apiSection.id,
    order: apiSection.order,
    title: apiSection.title,
    lessons: apiSection.lessons.map(toUiLesson),
  }
}

/** APIコースをUIコースに変換 */
function toUiCourse(apiCourse: ApiCourse): UiCourse {
  return {
    id: apiCourse.id,
    order: apiCourse.order,
    title: apiCourse.title,
    description: apiCourse.description,
    status: apiCourse.status,
    sections: apiCourse.sections.map(toUiSection),
  }
}

// =============================================================================
// 並び替えユーティリティ
// =============================================================================

/**
 * 配列内のアイテムを指定方向に移動
 * @returns 新しい順序のID配列、または移動不可の場合はnull
 */
function swapItem<T extends { id: string }>(
  items: T[],
  itemId: string,
  direction: 'up' | 'down',
): string[] | null {
  const idx = items.findIndex((item) => item.id === itemId)
  if (idx === -1) return null

  if (direction === 'up' && idx <= 0) return null
  if (direction === 'down' && idx >= items.length - 1) return null

  const newItems = [...items]
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1
  ;[newItems[swapIdx], newItems[idx]] = [newItems[idx], newItems[swapIdx]]

  return newItems.map((item) => item.id)
}

// =============================================================================
// ダイアログ状態
// =============================================================================

/** ダイアログの状態 */
type DialogState =
  | { type: 'none' }
  | { type: 'addCourse' }
  | {
      type: 'editCourse'
      courseId: string
      title: string
      description: string
      status: CourseStatus
    }
  | { type: 'addSection'; courseId: string; courseName: string }
  | { type: 'editSection'; sectionId: string; title: string; courseName: string }
  | { type: 'addLesson'; sectionId: string; sectionName: string }
  | {
      type: 'editLesson'
      lessonId: string
      title: string
      sectionName: string
      kind: LessonKind
      heartCost: number | null
      steps: { type: LessonStepType }[]
    }
  | { type: 'delete'; target: 'course' | 'section' | 'lesson'; id: string; title: string }

// =============================================================================
// メインコンポーネント
// =============================================================================

export function LessonList() {
  const [courses, setCourses] = useState<UiCourse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>({ type: 'none' })

  // データ取得
  const fetchCourses = useCallback(async () => {
    try {
      setError(null)
      const data = await getCourses()
      setCourses(data.map(toUiCourse))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'データの取得に失敗しました')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchCourses()
  }, [fetchCourses])

  // コース追加
  const handleAddCourse = async (data: {
    title: string
    description: string
    status: CourseStatus
  }) => {
    try {
      await createCourse(data)
      await fetchCourses()
      setDialog({ type: 'none' })
    } catch (e) {
      alert(formatApiError(e, 'コースの追加に失敗しました'))
    }
  }

  // セクション追加
  const handleAddSection = async (data: { title: string }) => {
    if (dialog.type !== 'addSection') return
    const { courseId } = dialog

    try {
      await createSection({ title: data.title, courseId })
      await fetchCourses()
      setDialog({ type: 'none' })
    } catch (e) {
      alert(formatApiError(e, 'セクションの追加に失敗しました'))
    }
  }

  // レッスン追加
  const handleAddLesson = async (data: ItemDialogResult) => {
    if (dialog.type !== 'addLesson') return
    const { sectionId } = dialog

    try {
      await createLesson({
        title: data.title,
        kind: data.review ? 'review' : 'normal',
        heartCost: data.heartCost ?? null,
        sectionId,
      })
      await fetchCourses()
      setDialog({ type: 'none' })
    } catch (e) {
      alert(formatApiError(e, 'レッスンの追加に失敗しました'))
    }
  }

  // コース編集
  const handleEditCourse = async (data: {
    title: string
    description: string
    status: CourseStatus
  }) => {
    if (dialog.type !== 'editCourse') return
    const { courseId } = dialog

    try {
      await updateCourse(courseId, data)
      await fetchCourses()
      setDialog({ type: 'none' })
    } catch (e) {
      alert(formatApiError(e, 'コースの更新に失敗しました'))
    }
  }

  // セクション編集
  const handleEditSection = async (data: { title: string }) => {
    if (dialog.type !== 'editSection') return
    const { sectionId } = dialog

    try {
      await updateSection(sectionId, data)
      await fetchCourses()
      setDialog({ type: 'none' })
    } catch (e) {
      alert(formatApiError(e, 'セクションの更新に失敗しました'))
    }
  }

  // レッスン編集
  const handleEditLesson = async (data: ItemDialogResult) => {
    if (dialog.type !== 'editLesson') return
    const { lessonId } = dialog

    try {
      await updateLesson(lessonId, {
        title: data.title,
        kind: data.review ? 'review' : 'normal',
        heartCost: data.heartCost ?? null,
      })
      await fetchCourses()
      setDialog({ type: 'none' })
    } catch (e) {
      alert(formatApiError(e, 'レッスンの更新に失敗しました'))
    }
  }

  // 削除（影響を出すダイアログを開く。消す・下書き・アーカイブはダイアログから）
  const handleDeleteLesson = (lessonId: string) => {
    const lesson = findSectionByLesson(lessonId)?.lessons.find((l) => l.id === lessonId)
    setDialog({ type: 'delete', target: 'lesson', id: lessonId, title: lesson?.title ?? '' })
  }

  const handleDeleteSection = (sectionId: string, sectionName: string) => {
    setDialog({ type: 'delete', target: 'section', id: sectionId, title: sectionName })
  }

  const handleDeleteCourse = (courseId: string, courseName: string) => {
    setDialog({ type: 'delete', target: 'course', id: courseId, title: courseName })
  }

  /** ダイアログで「削除する」を押したとき */
  const executeDelete = async (target: 'course' | 'section' | 'lesson', id: string) => {
    if (target === 'course') await deleteCourse(id)
    else if (target === 'section') await deleteSection(id)
    else await deleteLesson(id)
    await fetchCourses()
  }

  /** 消す代わりに、コースを下書き・アーカイブにする */
  const changeCourseStatus = async (courseId: string, status: CourseStatus) => {
    await updateCourse(courseId, { status })
    await fetchCourses()
  }

  // セクションを含むコースを検索
  const findCourseBySection = (sectionId: string) =>
    courses.find((c) => c.sections.some((s) => s.id === sectionId))

  // レッスンを含むセクションを検索
  const findSectionByLesson = (lessonId: string): UiSection | undefined => {
    for (const course of courses) {
      for (const section of course.sections) {
        if (section.lessons.some((l) => l.id === lessonId)) {
          return section
        }
      }
    }
    return undefined
  }

  // 並び替え実行（共通処理）
  const executeReorder = async (reorderFn: () => Promise<void>) => {
    try {
      await reorderFn()
      await fetchCourses()
    } catch (e) {
      alert(formatApiError(e, '並び替えに失敗しました'))
    }
  }

  // コース並び替え
  const handleMoveCourseUp = (courseId: string) => {
    const orderedIds = swapItem(courses, courseId, 'up')
    if (orderedIds) executeReorder(() => reorderCourses(orderedIds))
  }

  const handleMoveCourseDown = (courseId: string) => {
    const orderedIds = swapItem(courses, courseId, 'down')
    if (orderedIds) executeReorder(() => reorderCourses(orderedIds))
  }

  // セクション並び替え
  const handleMoveSectionUp = (sectionId: string) => {
    const course = findCourseBySection(sectionId)
    if (!course) return
    const orderedIds = swapItem(course.sections, sectionId, 'up')
    if (orderedIds) executeReorder(() => reorderSections(course.id, orderedIds))
  }

  const handleMoveSectionDown = (sectionId: string) => {
    const course = findCourseBySection(sectionId)
    if (!course) return
    const orderedIds = swapItem(course.sections, sectionId, 'down')
    if (orderedIds) executeReorder(() => reorderSections(course.id, orderedIds))
  }

  // レッスン並び替え
  const handleMoveLessonUp = (lessonId: string) => {
    const section = findSectionByLesson(lessonId)
    if (!section) return
    const orderedIds = swapItem(section.lessons, lessonId, 'up')
    if (orderedIds) executeReorder(() => reorderLessons(section.id, orderedIds))
  }

  const handleMoveLessonDown = (lessonId: string) => {
    const section = findSectionByLesson(lessonId)
    if (!section) return
    const orderedIds = swapItem(section.lessons, lessonId, 'down')
    if (orderedIds) executeReorder(() => reorderLessons(section.id, orderedIds))
  }

  // ローディング中
  if (loading) {
    return (
      <div className="p-8 max-w-6xl mx-auto">
        <div className="flex items-center justify-center py-16">
          <div className="text-slate-500">読み込み中...</div>
        </div>
      </div>
    )
  }

  // エラー時
  if (error) {
    return (
      <div className="p-8 max-w-6xl mx-auto">
        <div className="flex flex-col items-center justify-center py-16">
          <div className="text-red-500 mb-4">{error}</div>
          <button
            onClick={() => {
              setLoading(true)
              fetchCourses()
            }}
            className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark"
          >
            再読み込み
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* ヘッダー */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">レッスン管理</h1>
          <p className="mt-1 text-sm text-slate-500">
            コース・セクション・レッスンの追加・編集・並び替え
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/lessons/overview"
            className="px-4 py-2.5 border border-slate-300 bg-white text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors shadow-sm"
          >
            駒塾の中身を見る
          </Link>
          <button
            onClick={() => setDialog({ type: 'addCourse' })}
            className="flex items-center gap-2 px-4 py-2.5 bg-primary text-white text-sm font-medium rounded-lg hover:bg-primary-dark transition-colors shadow-sm"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 4v16m8-8H4"
              />
            </svg>
            コース追加
          </button>
        </div>
      </div>

      {/* コース一覧 */}
      <div className="space-y-4">
        {courses.map((course, i) => (
          <CourseRow
            key={course.id}
            course={course}
            index={i}
            total={courses.length}
            onEditCourse={(courseId, title, description, status) =>
              setDialog({ type: 'editCourse', courseId, title, description, status })
            }
            onEditSection={(sectionId, title, courseName) =>
              setDialog({ type: 'editSection', sectionId, title, courseName })
            }
            onEditLesson={(lesson, sectionName) =>
              setDialog({
                type: 'editLesson',
                lessonId: lesson.id,
                title: lesson.title,
                sectionName,
                kind: normalizeLessonKind(lesson.kind),
                heartCost: lesson.heartCost ?? null,
                steps: lesson.problems.map((p) => ({ type: normalizeLessonStepType(p.type) })),
              })
            }
            onAddSection={(courseId, courseName) =>
              setDialog({ type: 'addSection', courseId, courseName })
            }
            onAddLesson={(sectionId, sectionName) =>
              setDialog({ type: 'addLesson', sectionId, sectionName })
            }
            onDeleteLesson={handleDeleteLesson}
            onDeleteSection={handleDeleteSection}
            onDeleteCourse={handleDeleteCourse}
            onMoveSectionUp={handleMoveSectionUp}
            onMoveSectionDown={handleMoveSectionDown}
            onMoveCourseUp={handleMoveCourseUp}
            onMoveCourseDown={handleMoveCourseDown}
            onMoveLessonUp={handleMoveLessonUp}
            onMoveLessonDown={handleMoveLessonDown}
          />
        ))}
        {courses.length === 0 && (
          <div className="py-16 text-center bg-white rounded-xl border border-dashed border-slate-200">
            <div className="w-12 h-12 mx-auto mb-4 bg-slate-100 rounded-full flex items-center justify-center">
              <svg
                className="w-6 h-6 text-slate-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 6v6m0 0v6m0-6h6m-6 0H6"
                />
              </svg>
            </div>
            <p className="text-slate-500">コースがありません</p>
            <p className="mt-1 text-sm text-slate-400">
              「+ コース追加」ボタンから追加してください
            </p>
          </div>
        )}
      </div>

      {/* ダイアログ */}
      {dialog.type === 'addCourse' && (
        <CourseDialog onSubmit={handleAddCourse} onCancel={() => setDialog({ type: 'none' })} />
      )}
      {dialog.type === 'editCourse' && (
        <CourseDialog
          initialValues={{
            title: dialog.title,
            description: dialog.description,
            status: dialog.status,
          }}
          onSubmit={handleEditCourse}
          onCancel={() => setDialog({ type: 'none' })}
        />
      )}
      {dialog.type === 'delete' && (
        <DeleteImpactDialog
          key={`${dialog.target}-${dialog.id}`}
          target={dialog.target}
          id={dialog.id}
          title={dialog.title}
          onDelete={() => executeDelete(dialog.target, dialog.id)}
          onChangeStatus={
            dialog.target === 'course'
              ? (status) => changeCourseStatus(dialog.id, status)
              : undefined
          }
          onClose={() => setDialog({ type: 'none' })}
        />
      )}
      {dialog.type === 'addSection' && (
        <ItemDialog
          addTitle="セクションを追加"
          editTitle="セクションを編集"
          parentName={dialog.courseName}
          inputLabel="セクション名"
          placeholder="例: 歩の動かし方"
          onSubmit={handleAddSection}
          onCancel={() => setDialog({ type: 'none' })}
        />
      )}
      {dialog.type === 'editSection' && (
        <ItemDialog
          addTitle="セクションを追加"
          editTitle="セクションを編集"
          parentName={dialog.courseName}
          inputLabel="セクション名"
          placeholder="例: 歩の動かし方"
          initialValue={dialog.title}
          onSubmit={handleEditSection}
          onCancel={() => setDialog({ type: 'none' })}
        />
      )}
      {dialog.type === 'addLesson' && (
        <ItemDialog
          addTitle="レッスンを追加"
          editTitle="レッスンを編集"
          parentName={dialog.sectionName}
          inputLabel="レッスン名"
          placeholder="例: 歩の動き方"
          reviewOption={{ initial: false }}
          heartOption={{ initial: null, steps: [] }}
          onSubmit={handleAddLesson}
          onCancel={() => setDialog({ type: 'none' })}
        />
      )}
      {dialog.type === 'editLesson' && (
        <ItemDialog
          addTitle="レッスンを追加"
          editTitle="レッスンを編集"
          parentName={dialog.sectionName}
          inputLabel="レッスン名"
          placeholder="例: 歩の動き方"
          initialValue={dialog.title}
          reviewOption={{ initial: dialog.kind === 'review' }}
          heartOption={{ initial: dialog.heartCost, steps: dialog.steps }}
          onSubmit={handleEditLesson}
          onCancel={() => setDialog({ type: 'none' })}
        />
      )}
    </div>
  )
}
