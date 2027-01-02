/**
 * 駒塾の中身（読むだけ）
 *
 * コースを選ぶと、そのコースの全セクション・全レッスン・全ステップを、アプリの見た目に近いプレビューで
 * 1ページに出す。上の見出しはスクロールしても残り、左の目次は今見ている位置を強調する。
 * 文字の検索はブラウザの検索（⌘F / Ctrl+F）を使う。
 * データは管理用のコース一覧 API（GET /api/admin/lesson/courses）。中身まで入っている。
 *
 * 「くらべる相手」に前のコース（バックアップのファイルか、lessonFullExport の JSON）を選ぶと、
 * その相手にないレッスンとステップに NEW の印を付ける（くらべ方は lib/lesson/compare.ts）。
 * 取り込む前にバックアップを書き出しておき、取り込んだあとにそれを選ぶと、増えたものが分かる。
 * 各レッスンの「解いて確かめる」・各ステップの「ここから解く」で、アプリと同じ画面で解ける（LessonPlayer）。
 */

import type { LessonStepType } from '@komaneko/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { type BackupFileInfo, getBackupFiles, readBackupFileJson } from '../../api/backup'
import { type ApiCourse, type CourseStatus, getCourses } from '../../api/lesson'
import { NewBadge, StepPreview } from '../../components/lesson/overview/StepPreview'
import { koma, newMark, roundedFont, stepAccents } from '../../components/lesson/overview/theme'
import { type CompareCourse, compareCourse, readLessonExport } from '../../lib/lesson/compare'
import { summarizeLesson } from '../../lib/lesson/overview'
import { lessonPlayPath } from '../../lib/lesson/player'

/** くらべる相手（前のコース） */
interface Baseline {
  /** 表示名（ファイル名） */
  name: string
  courses: CompareCourse[]
}

/** くらべる相手を覚えておく場所（ページを開き直しても残す） */
const BASELINE_STORAGE = 'lessonOverview.baseline'

function loadBaseline(): Baseline | null {
  try {
    const raw = localStorage.getItem(BASELINE_STORAGE)
    if (!raw) return null
    const data = JSON.parse(raw) as { name?: unknown; items?: unknown }
    const courses = readLessonExport(data)
    return courses && typeof data.name === 'string' ? { name: data.name, courses } : null
  } catch {
    return null
  }
}

function saveBaseline(baseline: Baseline | null) {
  try {
    if (baseline) {
      localStorage.setItem(
        BASELINE_STORAGE,
        JSON.stringify({ name: baseline.name, items: baseline.courses }),
      )
    } else {
      localStorage.removeItem(BASELINE_STORAGE)
    }
  } catch {
    // 大きすぎて覚えられないときは、開いている間だけ使う
  }
}

/** 上の見出しの高さ（目次の sticky の位置と、飛び先の余白に使う） */
const HEADER_HEIGHT = 72
const STEP_TYPES: LessonStepType[] = ['slide', 'quiz', 'move', 'match']

function sectionAnchor(id: string) {
  return `section-${id}`
}

function lessonAnchor(id: string) {
  return `lesson-${id}`
}

/** 種類ごとの数を色の点で（0 の種類は出さない） */
function TypeDots({
  counts,
  size = 'sm',
}: {
  counts: Record<LessonStepType, number>
  size?: 'sm' | 'md'
}) {
  return (
    <span className="inline-flex items-center gap-2">
      {STEP_TYPES.filter((t) => counts[t] > 0).map((t) => (
        <span
          key={t}
          className={`inline-flex items-center gap-1 font-bold tabular-nums ${
            size === 'md' ? 'text-[12.5px]' : 'text-[11.5px]'
          }`}
          style={{ color: stepAccents[t].ink }}
          title={stepAccents[t].label}
        >
          <span
            className="inline-block w-2 h-2 rounded-full"
            style={{ background: stepAccents[t].main, printColorAdjust: 'exact' }}
          />
          {size === 'md' && <span>{stepAccents[t].label}</span>}
          {counts[t]}
        </span>
      ))}
    </span>
  )
}

function StatusPill({ status }: { status: CourseStatus }) {
  const published = status === 'published'
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-[1px] text-[10.5px] font-bold"
      style={{
        background: published ? koma.greenSoft : '#FFF4D6',
        color: published ? koma.greenInk : '#8A6400',
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{ background: published ? koma.green : '#D9A400' }}
      />
      {published ? '公開中' : '下書き'}
    </span>
  )
}

function HeartPill({ heartCost }: { heartCost: number }) {
  const usesHearts = heartCost > 0
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-[1px] text-[10.5px] font-bold"
      style={{
        background: usesHearts ? '#FDE8E6' : koma.track,
        color: usesHearts ? '#B3332C' : koma.inkMute,
      }}
    >
      <svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 21s-7.5-4.6-9.6-9.2C1 8.6 3 5 6.6 5c2.1 0 3.6 1.2 5.4 3 1.8-1.8 3.3-3 5.4-3C21 5 23 8.6 21.6 11.8 19.5 16.4 12 21 12 21z"
          fill={usesHearts ? koma.red : 'none'}
          stroke={usesHearts ? koma.red : koma.inkFaint}
          strokeWidth="2"
        />
      </svg>
      {usesHearts ? `ハート ${heartCost}` : 'ハートなし'}
    </span>
  )
}

export function LessonOverview() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [courses, setCourses] = useState<ApiCourse[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const tocRef = useRef<HTMLElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [baseline, setBaselineState] = useState<Baseline | null>(loadBaseline)
  const [baselineError, setBaselineError] = useState<string | null>(null)
  const [backupFiles, setBackupFiles] = useState<BackupFileInfo[]>([])

  const setBaseline = useCallback((next: Baseline | null) => {
    setBaselineState(next)
    saveBaseline(next)
    setBaselineError(null)
  }, [])

  useEffect(() => {
    getBackupFiles()
      .then((files) => setBackupFiles(files.filter((f) => f.type === 'lesson')))
      .catch(() => setBackupFiles([]))
  }, [])

  /** くらべる相手を JSON から作る（形が違えばエラーを出す） */
  const applyBaselineData = useCallback(
    (name: string, data: unknown) => {
      const courses = readLessonExport(data)
      if (!courses) {
        setBaselineError(`${name} はレッスンの書き出し（lessonFullExport）の形ではありません`)
        return
      }
      setBaseline({ name, courses })
    },
    [setBaseline],
  )

  const chooseBaseline = (value: string) => {
    if (value === '') setBaseline(null)
    else if (value === '__file__') fileInputRef.current?.click()
    else if (value.startsWith('backup:')) {
      const filename = value.slice('backup:'.length)
      readBackupFileJson(filename)
        .then((data) => applyBaselineData(filename, data))
        .catch((e) => setBaselineError(e instanceof Error ? e.message : '読めませんでした'))
    }
  }

  const onBaselineFile = (file: File | undefined) => {
    if (!file) return
    file
      .text()
      .then((text) => applyBaselineData(file.name, JSON.parse(text)))
      .catch(() => setBaselineError(`${file.name} を JSON として読めませんでした`))
  }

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

  /** くらべる相手とくらべた結果（くらべる相手がなければ null） */
  const comparison = useMemo(
    () => (course && baseline ? compareCourse(course, baseline.courses) : null),
    [course, baseline],
  )
  /** レッスンの ID → 新しいレッスンか・足したステップの ID */
  const newByLesson = useMemo(() => {
    const out = new Map<string, { isNew: boolean; added: Set<string> }>()
    for (const l of comparison?.lessons ?? []) {
      if (!l.lesson.id) continue
      out.set(l.lesson.id, {
        isNew: l.isNew,
        added: new Set(l.added.flatMap((a) => (a.problem.id ? [a.problem.id] : []))),
      })
    }
    return out
  }, [comparison])

  /** レイアウトのスクロールする要素（管理画面の main） */
  const getScroller = useCallback(
    () => (rootRef.current?.closest('main') as HTMLElement | null) ?? null,
    [],
  )

  // 今見ているレッスン（見出しのすぐ下を通り過ぎた最後のレッスン）
  useEffect(() => {
    const scroller = getScroller()
    if (!scroller || !course) return
    const lessonIds = course.sections.flatMap((s) => s.lessons.map((l) => l.id))
    let frame = 0
    const update = () => {
      frame = 0
      const top = scroller.getBoundingClientRect().top + HEADER_HEIGHT + 24
      let current: string | null = lessonIds[0] ?? null
      for (const id of lessonIds) {
        const el = document.getElementById(lessonAnchor(id))
        if (el && el.getBoundingClientRect().top <= top) current = id
      }
      setActiveLessonId(current)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [course, getScroller])

  // 目次の強調している項目が見えるように目次だけをスクロールする
  // biome-ignore lint/correctness/useExhaustiveDependencies: 強調が変わったときに動かす（DOM から読む）
  useEffect(() => {
    const toc = tocRef.current
    const item = toc?.querySelector<HTMLElement>('[data-active="true"]')
    if (!toc || !item) return
    const itemTop = item.offsetTop
    if (itemTop < toc.scrollTop + 40 || itemTop > toc.scrollTop + toc.clientHeight - 60) {
      toc.scrollTop = itemTop - toc.clientHeight / 3
    }
  }, [activeLessonId])

  const scrollToAnchor = (anchor: string) => {
    const scroller = getScroller()
    const el = document.getElementById(anchor)
    if (!scroller || !el) return
    const offset = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    scroller.scrollTo({ top: scroller.scrollTop + offset - HEADER_HEIGHT - 12, behavior: 'smooth' })
  }

  const pageStyle = { background: koma.cream, fontFamily: roundedFont, color: koma.ink }

  if (error) {
    return <div className="p-8 text-red-600">{error}</div>
  }
  if (!courses) {
    return (
      <div className="p-8 min-h-full" style={pageStyle}>
        読み込み中...
      </div>
    )
  }
  if (!course || !totals) {
    return (
      <div className="p-8 min-h-full" style={pageStyle}>
        コースがありません
      </div>
    )
  }

  const activeSectionId = course.sections.find((s) =>
    s.lessons.some((l) => l.id === activeLessonId),
  )?.id

  return (
    <div ref={rootRef} className="min-h-full print:bg-white" style={pageStyle}>
      {/* 上の見出し（スクロールしても残る） */}
      <header
        className="sticky top-0 z-20 flex items-center gap-4 px-6 border-b backdrop-blur print:static print:border-b-2 print:px-0"
        style={{
          height: HEADER_HEIGHT,
          background: 'rgba(255, 247, 236, 0.92)',
          borderColor: koma.line,
        }}
      >
        <Link
          to="/lessons"
          className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center border bg-white hover:brightness-95 print:hidden"
          style={{ borderColor: koma.line, color: koma.inkSub }}
          title="レッスン管理へ戻る"
        >
          ‹
        </Link>
        <div className="min-w-0">
          <div className="text-[11px] font-bold" style={{ color: koma.orangeInk }}>
            駒塾の中身
          </div>
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-[20px] font-extrabold truncate leading-tight">{course.title}</h1>
            <StatusPill status={course.status} />
          </div>
        </div>
        <div
          className="hidden xl:flex items-center gap-3 text-[12px] font-bold pl-4 border-l"
          style={{ color: koma.inkSub, borderColor: koma.line }}
        >
          <span className="tabular-nums">
            {totals.sections}セクション・{totals.lessons}レッスン・{totals.total}ステップ
          </span>
          <TypeDots counts={totals.counts} size="md" />
        </div>
        <div className="ml-auto flex items-center gap-2 print:hidden">
          <select
            value={course.id}
            onChange={(e) => {
              setSearchParams({ course: e.target.value })
              getScroller()?.scrollTo({ top: 0 })
            }}
            className="h-9 pl-3 pr-8 rounded-full border bg-white text-[13px] font-bold max-w-[16rem]"
            style={{ borderColor: koma.line, color: koma.ink }}
            aria-label="コース"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <select
            value={baseline ? '__current__' : ''}
            onChange={(e) => chooseBaseline(e.target.value)}
            className="h-9 pl-3 pr-8 rounded-full border bg-white text-[13px] font-bold w-[9.5rem]"
            style={{
              borderColor: baseline ? newMark.main : koma.line,
              color: baseline ? newMark.ink : koma.ink,
            }}
            aria-label="くらべる相手"
            title="前のコースとくらべて、新しいレッスン・ステップに NEW の印を付ける"
          >
            <option value="">くらべない</option>
            {baseline && (
              <option value="__current__" disabled>
                NEW: {baseline.name}
              </option>
            )}
            {backupFiles.map((f) => (
              <option key={f.filename} value={`backup:${f.filename}`}>
                バックアップ: {f.filename}
              </option>
            ))}
            <option value="__file__">ファイルを選ぶ…</option>
          </select>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              onBaselineFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-4 rounded-full text-[13px] font-extrabold text-white hover:brightness-105 whitespace-nowrap shrink-0"
            style={{ background: koma.orange, boxShadow: `0 3px 0 ${koma.orangeDeep}` }}
          >
            印刷・PDF
          </button>
        </div>
      </header>

      <div className="flex print:block">
        {/* 目次 */}
        <nav
          ref={tocRef}
          className="w-60 shrink-0 sticky overflow-y-auto px-3 py-5 print:hidden"
          style={{ top: HEADER_HEIGHT, height: `calc(100vh - ${HEADER_HEIGHT}px)` }}
          aria-label="目次"
        >
          <ol className="space-y-4">
            {course.sections.map((section, si) => {
              const sectionActive = section.id === activeSectionId
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    onClick={() => scrollToAnchor(sectionAnchor(section.id))}
                    className="w-full flex items-center gap-2 px-2 text-left text-[13px] font-extrabold"
                    style={{ color: sectionActive ? koma.orangeText : koma.ink }}
                  >
                    <span
                      className="shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[10.5px]"
                      style={{
                        background: sectionActive ? koma.orange : koma.track,
                        color: sectionActive ? koma.white : koma.inkSub,
                      }}
                    >
                      {si + 1}
                    </span>
                    <span className="truncate">{section.title}</span>
                  </button>
                  <ol
                    className="mt-1 ml-[18px] border-l pl-2 space-y-px"
                    style={{ borderColor: koma.line }}
                  >
                    {section.lessons.map((lesson, li) => {
                      const active = lesson.id === activeLessonId
                      return (
                        <li key={lesson.id}>
                          <button
                            type="button"
                            data-active={active}
                            onClick={() => scrollToAnchor(lessonAnchor(lesson.id))}
                            className="w-full text-left text-[12.5px] px-2 py-1 rounded-lg transition-colors"
                            style={{
                              background: active ? koma.orangeSoft : undefined,
                              color: active ? koma.orangeText : koma.inkSub,
                              fontWeight: active ? 800 : 600,
                            }}
                          >
                            <span className="tabular-nums mr-1.5" style={{ color: koma.inkFaint }}>
                              {si + 1}-{li + 1}
                            </span>
                            {lesson.title}
                            {lesson.kind === 'review' && (
                              <span className="ml-1" style={{ color: koma.orangeText }}>
                                ↻
                              </span>
                            )}
                            {newByLesson.get(lesson.id)?.isNew && (
                              <span className="ml-1.5 align-middle">
                                <NewBadge />
                              </span>
                            )}
                            {(newByLesson.get(lesson.id)?.added.size ?? 0) > 0 && (
                              <span
                                className="ml-1.5 text-[11px] font-extrabold tabular-nums"
                                style={{ color: newMark.ink }}
                                title="足したステップの数"
                              >
                                +{newByLesson.get(lesson.id)?.added.size}
                              </span>
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ol>
                </li>
              )
            })}
          </ol>
        </nav>

        {/* 本文 */}
        <div className="flex-1 min-w-0 px-6 xl:px-10 pt-6 pb-24 print:p-0">
          {course.description && (
            <p
              className="max-w-3xl text-[13.5px] leading-relaxed mb-2 whitespace-pre-wrap"
              style={{ color: koma.inkSub }}
            >
              {course.description}
            </p>
          )}
          <p className="text-[11px] mb-8 print:hidden" style={{ color: koma.inkFaint }}>
            文字の検索はブラウザの検索（⌘F / Ctrl+F）で。公開状態はコース単位です。
          </p>
          {baselineError && (
            <p className="mb-6 text-[13px] font-bold text-red-600">{baselineError}</p>
          )}
          {baseline && comparison && (
            <div
              className="mb-8 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] border-2 px-4 py-3 text-[13px] font-bold"
              style={{ borderColor: newMark.main, background: newMark.soft, color: newMark.ink }}
            >
              <NewBadge />
              <span>くらべる相手: {baseline.name}</span>
              {comparison.baselineFound ? (
                <span className="tabular-nums">
                  新しいレッスン {comparison.newLessonCount}・前からあるレッスンに足したステップ{' '}
                  {comparison.addedStepCount}
                  {comparison.removedLessons.length > 0 &&
                    `・なくなったレッスン ${comparison.removedLessons.length}`}
                </span>
              ) : (
                <span>くらべる相手にこのコースがありません</span>
              )}
              <button
                type="button"
                onClick={() => setBaseline(null)}
                className="ml-auto rounded-full border bg-white px-3 py-0.5 text-[12px] print:hidden"
                style={{ borderColor: newMark.main }}
              >
                くらべるのをやめる
              </button>
            </div>
          )}

          {course.sections.length === 0 && (
            <p className="text-sm" style={{ color: koma.inkMute }}>
              セクションがありません
            </p>
          )}

          <div className="space-y-14">
            {course.sections.map((section, si) => (
              <section key={section.id} id={sectionAnchor(section.id)}>
                {/* セクションの帯（アプリのセクションの帯の色） */}
                <div
                  className="flex items-center gap-3 rounded-[18px] px-5 py-3 mb-5 break-after-avoid"
                  style={{
                    background: koma.orangeSoft,
                    color: koma.orangeText,
                    printColorAdjust: 'exact',
                  }}
                >
                  <span className="text-[12px] font-extrabold tabular-nums opacity-80">
                    セクション {si + 1}
                  </span>
                  <h2 className="text-[19px] font-extrabold">{section.title}</h2>
                  <span className="ml-auto text-[12px] font-bold opacity-80">
                    {section.lessons.length}レッスン
                  </span>
                </div>
                {section.lessons.length === 0 && (
                  <p className="text-sm" style={{ color: koma.inkMute }}>
                    レッスンがありません
                  </p>
                )}
                <div className="space-y-6">
                  {section.lessons.map((lesson, li) => {
                    const summary = summarizeLesson(lesson.problems, lesson.kind, lesson.heartCost)
                    const fresh = newByLesson.get(lesson.id)
                    return (
                      <div
                        key={lesson.id}
                        id={lessonAnchor(lesson.id)}
                        className="rounded-[22px] bg-white border p-5"
                        style={{
                          borderColor: fresh?.isNew ? newMark.main : koma.line,
                          borderWidth: fresh?.isNew ? 2 : 1,
                          boxShadow: `0 4px 0 ${koma.cardStep}`,
                        }}
                      >
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4 break-after-avoid">
                          <span
                            className="rounded-full px-2.5 py-0.5 text-[12px] font-extrabold tabular-nums"
                            style={{
                              background: koma.ink,
                              color: koma.white,
                              printColorAdjust: 'exact',
                            }}
                          >
                            {si + 1}-{li + 1}
                          </span>
                          <h3 className="text-[17px] font-extrabold">{lesson.title}</h3>
                          {fresh?.isNew && <NewBadge label="NEW レッスン" />}
                          {fresh && fresh.added.size > 0 && (
                            <NewBadge label={`ステップを ${fresh.added.size} つ足した`} />
                          )}
                          {lesson.kind === 'review' && (
                            <span
                              className="rounded-full px-2.5 py-0.5 text-[11.5px] font-extrabold"
                              style={{
                                background: koma.orangeSoft,
                                color: koma.orangeText,
                                printColorAdjust: 'exact',
                              }}
                            >
                              おさらい
                            </span>
                          )}
                          <span
                            className="text-[11.5px] font-bold tabular-nums"
                            style={{ color: koma.inkMute }}
                          >
                            {summary.total}ステップ
                          </span>
                          <TypeDots counts={summary.counts} />
                          <span className="flex items-center gap-1.5">
                            <HeartPill heartCost={summary.heartCost} />
                            <StatusPill status={course.status} />
                          </span>
                          <span className="ml-auto flex items-center gap-2 print:hidden">
                            {lesson.problems.length > 0 && (
                              <Link
                                to={lessonPlayPath(lesson.id)}
                                className="rounded-full px-3 py-1 text-[12px] font-extrabold text-white hover:brightness-105"
                                style={{
                                  background: koma.orange,
                                  boxShadow: `0 2px 0 ${koma.orangeDeep}`,
                                }}
                                title="アプリと同じ画面で解いて確かめる（ハート・記録なし）"
                              >
                                ▶ 解いて確かめる
                              </Link>
                            )}
                            <Link
                              to={`/lessons/problems/${lesson.id}`}
                              className="rounded-full border px-3 py-1 text-[12px] font-bold hover:brightness-95 bg-white"
                              style={{ borderColor: koma.line, color: koma.orangeInk }}
                            >
                              問題編集へ →
                            </Link>
                          </span>
                        </div>
                        {lesson.problems.length === 0 ? (
                          <p className="text-sm" style={{ color: koma.inkMute }}>
                            ステップがありません
                          </p>
                        ) : (
                          <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,360px),1fr))] print:grid-cols-2">
                            {lesson.problems.map((problem, pi) => (
                              <StepPreview
                                key={problem.id}
                                problem={problem}
                                index={pi}
                                lessonId={lesson.id}
                                isNew={fresh?.added.has(problem.id) ?? false}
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
    </div>
  )
}
