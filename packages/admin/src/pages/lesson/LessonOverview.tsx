/**
 * 駒塾の中身（読むだけ）
 *
 * コースを選ぶと、そのコースの全セクション・全レッスン・全ステップを上から順に1ページで出す。
 * 左の目次からセクション・レッスンへ飛べる。文字の検索はブラウザの検索（⌘F / Ctrl+F）を使う。
 * データは管理用のコース一覧 API（GET /api/admin/lesson/courses）。中身まで入っている。
 */

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { type ApiCourse, getCourses } from '../../api/lesson'
import { StatusBadge } from '../../components/common'
import { OverviewStep } from '../../components/lesson/OverviewStep'
import { summarizeLesson } from '../../lib/lesson/overview'

function sectionAnchor(id: string) {
  return `section-${id}`
}

function lessonAnchor(id: string) {
  return `lesson-${id}`
}

function scrollToAnchor(anchor: string) {
  document.getElementById(anchor)?.scrollIntoView({ block: 'start' })
}

export function LessonOverview() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [courses, setCourses] = useState<ApiCourse[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getCourses()
      .then(setCourses)
      .catch((e) => setError(e instanceof Error ? e.message : 'データの取得に失敗しました'))
  }, [])

  const courseId = searchParams.get('course')
  const course = useMemo(() => {
    if (!courses || courses.length === 0) return null
    return courses.find((c) => c.id === courseId) ?? courses[0]
  }, [courses, courseId])

  const totals = useMemo(() => {
    if (!course) return null
    const lessons = course.sections.flatMap((s) => s.lessons)
    return {
      sections: course.sections.length,
      lessons: lessons.length,
      ...summarizeLesson(lessons.flatMap((l) => l.problems)),
    }
  }, [course])

  if (error) {
    return <div className="p-8 text-red-600">{error}</div>
  }
  if (!courses) {
    return <div className="p-8 text-slate-500">読み込み中...</div>
  }
  if (!course || !totals) {
    return <div className="p-8 text-slate-500">コースがありません</div>
  }

  return (
    <div className="flex min-h-full print:block">
      {/* 目次 */}
      <nav className="w-60 shrink-0 border-r border-slate-200 bg-white print:hidden">
        <div className="sticky top-0 max-h-screen overflow-y-auto p-4 text-sm">
          <div className="text-xs font-medium text-slate-400 mb-2">目次</div>
          <ol className="space-y-3">
            {course.sections.map((section, si) => (
              <li key={section.id}>
                <button
                  type="button"
                  onClick={() => scrollToAnchor(sectionAnchor(section.id))}
                  className="text-left font-semibold text-slate-700 hover:text-primary"
                >
                  {si + 1}. {section.title}
                </button>
                <ol className="mt-1 ml-3 space-y-0.5">
                  {section.lessons.map((lesson, li) => (
                    <li key={lesson.id}>
                      <button
                        type="button"
                        onClick={() => scrollToAnchor(lessonAnchor(lesson.id))}
                        className="text-left text-slate-500 hover:text-primary"
                      >
                        {si + 1}-{li + 1} {lesson.title}
                      </button>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        </div>
      </nav>

      {/* 本文 */}
      <div className="flex-1 min-w-0 p-8 max-w-4xl print:p-0 print:max-w-none">
        <div className="flex flex-wrap items-center gap-3 mb-2 print:hidden">
          <Link to="/lessons" className="text-sm text-slate-500 hover:text-primary">
            ← レッスン管理
          </Link>
          <select
            value={course.id}
            onChange={(e) => setSearchParams({ course: e.target.value })}
            className="ml-auto px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white"
            aria-label="コース"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white hover:bg-slate-50"
          >
            印刷・PDF
          </button>
        </div>

        <header className="mb-8">
          <div className="text-xs text-slate-400">駒塾の中身</div>
          <div className="flex items-center gap-3 mt-1">
            <h1 className="text-2xl font-bold text-slate-800">{course.title}</h1>
            <StatusBadge status={course.status} />
          </div>
          {course.description && (
            <p className="mt-2 text-sm text-slate-600 whitespace-pre-wrap">{course.description}</p>
          )}
          <p className="mt-2 text-sm text-slate-500">
            {totals.sections}セクション・{totals.lessons}レッスン・{totals.total}ステップ
            {totals.countsText && `（${totals.countsText}）`}
          </p>
          <p className="mt-1 text-xs text-slate-400 print:hidden">
            文字の検索はブラウザの検索（⌘F / Ctrl+F）で。公開状態はコース単位です。
          </p>
        </header>

        {course.sections.length === 0 && (
          <p className="text-sm text-slate-400">セクションがありません</p>
        )}

        <div className="space-y-12">
          {course.sections.map((section, si) => (
            <section key={section.id} id={sectionAnchor(section.id)} className="scroll-mt-4">
              <h2 className="text-xl font-bold text-slate-800 border-b-2 border-slate-300 pb-1 mb-6 break-after-avoid">
                {si + 1}. {section.title}
              </h2>
              {section.lessons.length === 0 && (
                <p className="text-sm text-slate-400">レッスンがありません</p>
              )}
              <div className="space-y-10">
                {section.lessons.map((lesson, li) => {
                  const summary = summarizeLesson(lesson.problems)
                  return (
                    <div key={lesson.id} id={lessonAnchor(lesson.id)} className="scroll-mt-4">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3 break-after-avoid">
                        <h3 className="text-lg font-semibold text-slate-800">
                          {si + 1}-{li + 1} {lesson.title}
                        </h3>
                        <span className="text-xs text-slate-500">
                          {summary.total}ステップ
                          {summary.countsText && `（${summary.countsText}）`}
                        </span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full border ${
                            summary.usesHearts
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : 'border-slate-200 bg-slate-50 text-slate-500'
                          }`}
                        >
                          {summary.usesHearts ? 'ハートを使う' : 'ハートなし'}
                        </span>
                        <StatusBadge status={course.status} />
                        <Link
                          to={`/lessons/problems/${lesson.id}`}
                          className="ml-auto text-sm text-primary hover:text-primary-dark print:hidden"
                        >
                          問題編集へ →
                        </Link>
                      </div>
                      {lesson.problems.length === 0 ? (
                        <p className="text-sm text-slate-400">ステップがありません</p>
                      ) : (
                        <div className="space-y-3">
                          {lesson.problems.map((problem, pi) => (
                            <OverviewStep
                              key={problem.id}
                              problem={problem}
                              index={pi}
                              lessonId={lesson.id}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
