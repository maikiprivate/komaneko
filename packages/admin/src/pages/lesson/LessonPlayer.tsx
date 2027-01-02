/**
 * 駒塾を解いて確かめる（アプリと同じ画面で、好きなステップから順に解く）
 *
 * 左にスマホの枠（中はアプリのレッスン画面と同じ見た目・動き）、右に確かめるための操作
 * （前・次のステップ、解き直す、正解の手、ステップの一覧、前・次のレッスン）。
 *
 * - 動き（正解の判定・相手の応手・ヒント・答えの再生）はアプリの useLessonGame をそのまま使う
 * - ハートは減らさず、学習の記録も残さない（API はコース一覧を読むだけ）
 * - URL: /lessons/play/:lessonId?step=N（N は駒塾の中身・問題編集と同じステップ番号）
 *
 * 詳細: docs/designs/admin-lesson-player.md
 */

import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { useLessonGame } from '../../../../app/hooks/useLessonGame'
import type { LessonResultParams } from '../../../../app/hooks/useLessonGame'
import { type ApiCourse, type ApiProblem, getCourses } from '../../api/lesson'
import { koma, roundedFont, stepAccents } from '../../components/lesson/overview/theme'
import { LessonDoneScreen, LessonScreen } from '../../components/lesson/player/LessonScreen'
import { PhoneFrame } from '../../components/lesson/player/PhoneFrame'
import { formatMoveTree } from '../../lib/lesson/overview'
import {
  type LessonNeighbors,
  type PlayerLesson,
  buildPlayerLesson,
  findLesson,
  lessonPlayPath,
  parseStepParam,
  playIndexForStep,
  stepTypeOf,
} from '../../lib/lesson/player'

export function LessonPlayer() {
  const { lessonId = '' } = useParams<{ lessonId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const [courses, setCourses] = useState<ApiCourse[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(() => {
    setError(null)
    getCourses()
      .then(setCourses)
      .catch((e) => setError(e instanceof Error ? e.message : 'データの取得に失敗しました'))
  }, [])
  useEffect(() => {
    reload()
  }, [reload])

  const neighbors = useMemo(
    () => (courses ? findLesson(courses, lessonId) : null),
    [courses, lessonId],
  )
  const player = useMemo(
    () => (neighbors ? buildPlayerLesson(neighbors.place.lesson) : null),
    [neighbors],
  )

  // 解き始める位置。nonce を変えると最初から解き直す（画面を作り直す）
  const [session, setSession] = useState<{ lessonId: string; index: number; nonce: number } | null>(
    null,
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: レッスンが変わったときだけ URL の ?step= から始める
  useEffect(() => {
    if (!player || session?.lessonId === lessonId) return
    const stepNumber = parseStepParam(searchParams.get('step'))
    setSession({ lessonId, index: playIndexForStep(player.stepNumbers, stepNumber), nonce: 0 })
  }, [player, lessonId])

  const jumpTo = useCallback((index: number) => {
    setSession((s) => (s ? { ...s, index, nonce: s.nonce + 1 } : s))
  }, [])

  /** いまのステップを URL に残す（再読み込み・共有でそこから開く） */
  const onIndexChange = useCallback(
    (stepNumber: number) => {
      setSearchParams({ step: String(stepNumber) }, { replace: true })
    },
    [setSearchParams],
  )

  const pageStyle = { background: koma.cream, fontFamily: roundedFont, color: koma.ink }

  if (error) {
    return (
      <div className="p-8 min-h-full" style={pageStyle}>
        <p className="text-red-600 mb-3">{error}</p>
        <button type="button" onClick={reload} className="underline">
          もう一度読む
        </button>
      </div>
    )
  }
  if (!courses) {
    return (
      <div className="p-8 min-h-full" style={pageStyle}>
        読み込み中...
      </div>
    )
  }
  if (!neighbors || !player) {
    return (
      <div className="p-8 min-h-full" style={pageStyle}>
        <p className="mb-3">レッスンが見つかりません</p>
        <Link to="/lessons/overview" className="underline" style={{ color: koma.orangeInk }}>
          駒塾の中身へ
        </Link>
      </div>
    )
  }

  const overviewPath = `/lessons/overview?course=${neighbors.place.course.id}`

  return (
    <div className="min-h-full" style={pageStyle}>
      {!player.lesson ? (
        <div className="p-8">
          <PlayerHeader neighbors={neighbors} overviewPath={overviewPath} />
          <p className="mt-6 text-sm">
            このレッスンには、アプリに出るステップがありません（アプリでは「レッスンが見つかりません」）。
          </p>
        </div>
      ) : session && session.lessonId === lessonId ? (
        <PlayerSession
          key={`${lessonId}:${session.nonce}`}
          neighbors={neighbors}
          player={player}
          startIndex={session.index}
          overviewPath={overviewPath}
          onJump={jumpTo}
          onIndexChange={onIndexChange}
          onOpenLesson={(id) => navigate(lessonPlayPath(id))}
          onClose={() => navigate(overviewPath)}
        />
      ) : null}
    </div>
  )
}

// =============================================================================
// 見出し
// =============================================================================

function PlayerHeader({
  neighbors,
  overviewPath,
}: {
  neighbors: LessonNeighbors
  overviewPath: string
}) {
  const { place } = neighbors
  return (
    <div className="flex items-center gap-3 min-w-0">
      <Link
        to={overviewPath}
        className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center border bg-white hover:brightness-95"
        style={{ borderColor: koma.line, color: koma.inkSub }}
        title="駒塾の中身へ戻る"
      >
        ‹
      </Link>
      <div className="min-w-0">
        <div className="text-[11px] font-bold truncate" style={{ color: koma.orangeInk }}>
          駒塾を解いて確かめる · {place.course.title} · セクション {place.sectionNumber}「
          {place.section.title}」
        </div>
        <h1 className="text-[20px] font-extrabold leading-tight truncate">
          <span className="tabular-nums mr-2" style={{ color: koma.inkFaint }}>
            {place.label}
          </span>
          {place.lesson.title}
          {place.course.status !== 'published' && (
            <span
              className="ml-2 align-middle rounded-full px-2 py-[1px] text-[10.5px] font-bold"
              style={{ background: '#FFF4D6', color: '#8A6400' }}
            >
              {place.course.status === 'archived' ? 'アーカイブ' : '下書き'}
            </span>
          )}
        </h1>
      </div>
    </div>
  )
}

// =============================================================================
// 解く画面と操作
// =============================================================================

interface PlayerSessionProps {
  neighbors: LessonNeighbors
  player: PlayerLesson
  startIndex: number
  overviewPath: string
  onJump: (index: number) => void
  onIndexChange: (stepNumber: number) => void
  onOpenLesson: (lessonId: string) => void
  onClose: () => void
}

function PlayerSession({
  neighbors,
  player,
  startIndex,
  overviewPath,
  onJump,
  onIndexChange,
  onOpenLesson,
  onClose,
}: PlayerSessionProps) {
  const { place, prev, next } = neighbors
  const lesson = player.lesson ?? undefined
  const [result, setResult] = useState<LessonResultParams | null>(null)

  // アプリのレッスン画面と同じフック。onComplete を渡さないので、ハートも記録も使わない
  const game = useLessonGame({
    courseId: place.course.id,
    lessonId: place.lesson.id,
    lesson,
    startIndex,
    onShowResult: setResult,
  })

  const index = game.problem.index
  const total = game.problem.total
  const stepNumber = player.stepNumbers[index] ?? 1
  const apiProblem: ApiProblem | undefined = place.lesson.problems[stepNumber - 1]

  useEffect(() => {
    onIndexChange(stepNumber)
  }, [stepNumber, onIndexChange])

  // ← → で前・次のステップ、R で解き直す（入力中は使わない）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft' && index > 0) onJump(index - 1)
      else if (e.key === 'ArrowRight' && index < total - 1) onJump(index + 1)
      else if (e.key === 'r' || e.key === 'R') onJump(index)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, total, onJump])

  return (
    <div className="px-6 py-5">
      <PlayerHeader neighbors={neighbors} overviewPath={overviewPath} />
      <div className="mt-5 flex flex-wrap items-start gap-8">
        <PhoneFrame reserved={140}>
          {result ? (
            <LessonDoneScreen
              correct={Number(result.correct)}
              total={Number(result.total)}
              time={result.time}
              matchWon={result.matchWon === '1'}
              hasNext={!!next}
              onRestart={() => onJump(0)}
              onNextLesson={() => next && onOpenLesson(next.lesson.id)}
              onClose={onClose}
            />
          ) : (
            <LessonScreen
              game={game}
              lessonTitle={place.lesson.title}
              heartCost={player.heartCost}
              isReview={player.isReview}
              hasMoveSteps={player.hasMoveSteps}
              onClose={onClose}
            />
          )}
        </PhoneFrame>

        <aside className="flex-1 min-w-[320px] max-w-[560px] space-y-4">
          {/* いまの位置と操作 */}
          <section
            className="rounded-[18px] bg-white border p-4 space-y-3"
            style={{ borderColor: koma.line, boxShadow: `0 3px 0 ${koma.cardStep}` }}
          >
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-[12px] font-bold" style={{ color: koma.inkMute }}>
                いまのステップ
              </span>
              <span className="text-[22px] font-extrabold tabular-nums">
                {result ? '完了' : `${index + 1} / ${total}`}
              </span>
              {!result && apiProblem && (
                <span
                  className="text-[12px] font-bold"
                  style={{ color: stepAccents[stepTypeOf(apiProblem)].ink }}
                >
                  {stepAccents[stepTypeOf(apiProblem)].label}
                  {stepNumber !== index + 1 && `（問題編集ではステップ ${stepNumber}）`}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <PanelButton
                disabled={index <= 0 && !result}
                onClick={() => onJump(result ? index : Math.max(0, index - 1))}
              >
                ← 前のステップ
              </PanelButton>
              <PanelButton
                disabled={index >= total - 1 || !!result}
                onClick={() => onJump(index + 1)}
              >
                次のステップ →
              </PanelButton>
              <PanelButton onClick={() => onJump(index)}>↻ 解き直す</PanelButton>
              <PanelButton onClick={() => onJump(0)}>最初から</PanelButton>
              {apiProblem && (
                <Link
                  to={`/lessons/problems/${place.lesson.id}?step=${stepNumber}`}
                  className="h-9 px-3 rounded-full border bg-white text-[13px] font-bold inline-flex items-center hover:brightness-95"
                  style={{ borderColor: koma.line, color: koma.orangeInk }}
                >
                  このステップを編集 →
                </Link>
              )}
            </div>
            <p className="text-[11.5px]" style={{ color: koma.inkMute }}>
              確かめ用: ハートは減らず、学習の記録も残りません。キー操作: ← → 前・次のステップ、R
              解き直す。
              {player.heartCost > 0
                ? ` アプリではこのレッスンの完了でハート ${player.heartCost} を使います。`
                : ''}
            </p>
          </section>

          {/* 正解の手 */}
          {!result && apiProblem && stepTypeOf(apiProblem) === 'move' && (
            <AnswerPanel
              problem={apiProblem}
              onPlay={game.footer.onSolution}
              disabled={game.footer.disabled}
            />
          )}

          {/* ステップの一覧 */}
          <section
            className="rounded-[18px] bg-white border p-4"
            style={{ borderColor: koma.line, boxShadow: `0 3px 0 ${koma.cardStep}` }}
          >
            <h2 className="text-[13px] font-extrabold mb-2">ステップ（押すとそこから解く）</h2>
            <ol className="space-y-1">
              {place.lesson.problems.map((problem, i) => {
                const n = i + 1
                const playIndex = player.stepNumbers.indexOf(n)
                const skipped = playIndex === -1
                const active = !result && n === stepNumber
                const accent = stepAccents[stepTypeOf(problem)]
                return (
                  <li key={problem.id}>
                    <button
                      type="button"
                      disabled={skipped}
                      onClick={() => onJump(playIndex)}
                      className="w-full flex items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[12.5px] transition-colors disabled:cursor-not-allowed"
                      style={{
                        background: active ? koma.orangeSoft : undefined,
                        fontWeight: active ? 800 : 600,
                        color: skipped ? koma.inkFaint : koma.ink,
                      }}
                    >
                      <span
                        className="shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-extrabold tabular-nums"
                        style={{
                          background: skipped ? koma.track : accent.main,
                          color: koma.white,
                        }}
                      >
                        {n}
                      </span>
                      <span
                        className="shrink-0 text-[11px] font-bold"
                        style={{ color: accent.ink }}
                      >
                        {accent.label}
                      </span>
                      <span className="truncate">{stepSummary(problem)}</span>
                      {skipped && (
                        <span
                          className="ml-auto shrink-0 text-[11px] font-bold"
                          style={{ color: koma.red }}
                        >
                          アプリでは出ない
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ol>
            {player.skipped.length > 0 && (
              <p className="mt-2 text-[11.5px]" style={{ color: koma.red }}>
                中身が足りない・手順を読めないステップは、アプリでは飛ばされます（問題編集で直してください）。
              </p>
            )}
          </section>

          {/* 前・次のレッスン */}
          <section className="flex flex-wrap gap-2">
            <PanelButton disabled={!prev} onClick={() => prev && onOpenLesson(prev.lesson.id)}>
              ← 前のレッスン{prev ? `（${prev.label} ${prev.lesson.title}）` : ''}
            </PanelButton>
            <PanelButton disabled={!next} onClick={() => next && onOpenLesson(next.lesson.id)}>
              次のレッスン{next ? `（${next.label} ${next.lesson.title}）` : ''} →
            </PanelButton>
          </section>
        </aside>
      </div>
    </div>
  )
}

function PanelButton({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="h-9 px-3 rounded-full border bg-white text-[13px] font-bold hover:brightness-95 disabled:opacity-40 disabled:cursor-not-allowed"
      style={{ borderColor: koma.line, color: koma.ink }}
    >
      {children}
    </button>
  )
}

/** 一覧に出す一言（説明・対局は見出し、クイズは問い、指す問題は指示文） */
function stepSummary(problem: ApiProblem): string {
  const content = (problem.content ?? {}) as { title?: string; question?: string }
  const type = stepTypeOf(problem)
  const text =
    type === 'slide' || type === 'match'
      ? content.title
      : type === 'quiz'
        ? content.question
        : problem.instruction
  return (text ?? '').replace(/\s+/g, ' ') || '（なし）'
}

/** 正解の手（出すまで隠す）と、盤で答えを再生するボタン（アプリの「答えを見る」と同じ） */
function AnswerPanel({
  problem,
  onPlay,
  disabled,
}: {
  problem: ApiProblem
  onPlay: () => void
  disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const sequences = formatMoveTree(problem.sfen, problem.playerTurn, problem.moveTree)
  return (
    <section
      className="rounded-[18px] bg-white border p-4 space-y-2"
      style={{ borderColor: koma.line, boxShadow: `0 3px 0 ${koma.cardStep}` }}
    >
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className="text-[13px] font-extrabold">
          正解の手{sequences.length > 1 ? `（${sequences.length}通り）` : ''}
        </h2>
        <div className="ml-auto flex gap-2">
          <PanelButton onClick={() => setOpen((v) => !v)}>
            {open ? '隠す' : '正解の手を見る'}
          </PanelButton>
          <PanelButton onClick={onPlay} disabled={disabled}>
            盤で再生
          </PanelButton>
        </div>
      </div>
      {open && (
        <ol className="space-y-1.5" data-testid="answer-list">
          {sequences.map((seq, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 手順の番号そのものがキー
            <li key={i} className="flex flex-wrap items-center gap-1 text-[13px]">
              {sequences.length > 1 && (
                <span className="w-4 text-[11px] font-bold" style={{ color: koma.inkFaint }}>
                  {i + 1}
                </span>
              )}
              {seq.map((m, j) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: 手の番号そのものがキー
                  key={j}
                  className="rounded-full border px-2 py-[1px] font-bold whitespace-nowrap"
                  style={
                    m.invalid
                      ? { borderColor: koma.red, color: koma.red }
                      : m.isPlayer
                        ? { borderColor: stepAccents.move.main, color: stepAccents.move.ink }
                        : { borderColor: koma.track, color: koma.inkSub, background: koma.track }
                  }
                >
                  {m.label}
                </span>
              ))}
            </li>
          ))}
        </ol>
      )}
      <p className="text-[11.5px]" style={{ color: koma.inkMute }}>
        「盤で再生」はアプリの「答えを見る」と同じ（1つ目の手順を指して見せ、最初の局面に戻す）。
      </p>
    </section>
  )
}
