/**
 * 「駒塾の中身」ページの1ステップ（読むだけ）
 *
 * - 説明: タイトル・本文・見せ方（character / points / chart）・盤の図
 * - クイズ: 問い・選択肢（正解の印）・解説・盤の図
 * - 指す問題: 指示文・初期局面・正解の手順（棋譜）・ヒント・解説
 */

import {
  type BoardDiagram,
  DEFAULT_CHART_NOTE,
  type LessonStepType,
  type QuizStepContent,
  type SlideStepContent,
  normalizeLessonStepType,
  resolveSlideLayout,
} from '@komaneko/shared'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import type { ApiProblem } from '../../api/lesson'
import {
  STEP_TYPE_LABELS,
  describeDiagramRange,
  describeHint,
  diagramToOverlay,
  formatMoveTree,
  formatSquares,
} from '../../lib/lesson/overview'
import { parseSfen } from '../../lib/shogi/sfen'
import type { DiagramOverlay } from '../shogi/ShogiBoard'
import { ShogiBoard } from '../shogi/ShogiBoard'
import { ShogiBoardWithStands } from '../shogi/ShogiBoardWithStands'

const CELL_SIZE = 24

const TYPE_STYLES: Record<LessonStepType, string> = {
  slide: 'bg-sky-50 text-sky-700 border-sky-200',
  quiz: 'bg-violet-50 text-violet-700 border-violet-200',
  move: 'bg-orange-50 text-orange-700 border-orange-200',
}

const LAYOUT_LABELS = {
  character: '駒猫が主役',
  points: 'ポイントカード',
  chart: '図解つき',
} as const

const POINT_ICON_LABELS: Record<string, string> = {
  bolt: '⚡',
  shield: '🛡',
  check: '✓',
  clock: '⏱',
  star: '★',
}

/**
 * 小さな盤
 *
 * showHands のとき、持ち駒があれば駒台も出す（盤の図はアプリでも持ち駒を出さないので出さない）
 */
function MiniBoard({
  sfen,
  perspective = 'sente',
  overlay,
  showHands = false,
}: {
  sfen: string
  perspective?: 'sente' | 'gote'
  overlay?: DiagramOverlay | null
  showHands?: boolean
}) {
  let state: ReturnType<typeof parseSfen>
  try {
    state = parseSfen(sfen)
  } catch {
    return <p className="text-xs text-red-600">盤面を読めません: {sfen}</p>
  }
  const hasHand =
    showHands &&
    (Object.values(state.capturedPieces.sente).some((n) => (n ?? 0) > 0) ||
      Object.values(state.capturedPieces.gote).some((n) => (n ?? 0) > 0))
  return (
    <div className="inline-block break-inside-avoid">
      {hasHand ? (
        <ShogiBoardWithStands
          boardState={state}
          perspective={perspective}
          cellSize={CELL_SIZE}
          diagramOverlay={overlay}
        />
      ) : (
        <ShogiBoard
          board={state.board}
          perspective={perspective}
          cellSize={CELL_SIZE}
          diagramOverlay={overlay}
        />
      )}
    </div>
  )
}

/** 盤の図と、その範囲・強調・矢印の文字での説明 */
function DiagramView({ diagram }: { diagram: BoardDiagram }) {
  const range = describeDiagramRange(diagram)
  const strong = (diagram.highlights ?? []).filter((h) => h.tone === 'strong').map((h) => h.square)
  const soft = (diagram.highlights ?? []).filter((h) => h.tone === 'soft').map((h) => h.square)
  const arrows = diagram.arrows ?? []
  return (
    <div className="flex flex-wrap items-start gap-4">
      <MiniBoard sfen={diagram.sfen} overlay={diagramToOverlay(diagram)} />
      <dl className="text-xs text-slate-600 space-y-1 min-w-[10rem]">
        <div>
          <dt className="inline text-slate-400">範囲: </dt>
          <dd className="inline">{range ?? '盤全体'}</dd>
        </div>
        {strong.length > 0 && (
          <div>
            <dt className="inline text-slate-400">強調（濃い）: </dt>
            <dd className="inline">{formatSquares(strong)}</dd>
          </div>
        )}
        {soft.length > 0 && (
          <div>
            <dt className="inline text-slate-400">強調（淡い）: </dt>
            <dd className="inline">{formatSquares(soft)}</dd>
          </div>
        )}
        {arrows.length > 0 && (
          <div>
            <dt className="inline text-slate-400">矢印: </dt>
            <dd className="inline">
              {arrows.map((a) => `${formatSquares([a.from])}→${formatSquares([a.to])}`).join('、')}
            </dd>
          </div>
        )}
      </dl>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-[11px] font-medium text-slate-400 mb-0.5">{label}</div>
      <div className="text-sm text-slate-800 whitespace-pre-wrap">{children}</div>
    </div>
  )
}

function SlideBody({ content }: { content: SlideStepContent }) {
  const layout = resolveSlideLayout(content)
  return (
    <div className="space-y-3">
      <Field label="タイトル">{content.title || <Empty />}</Field>
      <Field label="本文（駒猫のせりふ）">{content.body || <Empty />}</Field>
      {content.diagram ? (
        <DiagramView diagram={content.diagram} />
      ) : (
        <div className="text-xs text-slate-500">
          見せ方: {layout ? LAYOUT_LABELS[layout] : ''}（{layout}）
        </div>
      )}
      {layout === 'points' && content.points && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
          <div className="text-sm font-semibold text-slate-800">{content.points.headline}</div>
          <ul className="space-y-1">
            {content.points.items.map((item, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 読むだけの並び。番号そのものがキー
              <li key={i} className="text-sm text-slate-700">
                <span className="mr-1">{item.icon ? POINT_ICON_LABELS[item.icon] : '・'}</span>
                <span className="font-medium">{item.title}</span>
                <span className="text-slate-500"> — {item.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {layout === 'chart' && content.chart && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-slate-800">{content.chart.title}</span>
            <span className="text-[11px] text-slate-400">
              {content.chart.note || DEFAULT_CHART_NOTE}
            </span>
          </div>
          <div className="space-y-1">
            {content.chart.bars.map((bar, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 読むだけの並び。番号そのものがキー
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className="w-20 shrink-0 text-slate-700">{bar.label}</span>
                <div className="flex-1 h-3 bg-white border border-slate-200 rounded">
                  <div
                    className="h-full rounded bg-orange-300 print:bg-orange-300"
                    style={{ width: `${Math.max(0, Math.min(100, bar.value))}%` }}
                  />
                </div>
                <span className="w-8 text-right text-slate-400">{bar.value}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-between text-[11px] text-slate-400 pl-[5.5rem] pr-10">
            <span>{content.chart.minLabel}</span>
            <span>{content.chart.maxLabel}</span>
          </div>
        </div>
      )}
    </div>
  )
}

function QuizBody({ content }: { content: QuizStepContent }) {
  return (
    <div className="space-y-3">
      <Field label="問い">{content.question || <Empty />}</Field>
      {content.diagram && <DiagramView diagram={content.diagram} />}
      <div>
        <div className="text-[11px] font-medium text-slate-400 mb-1">選択肢</div>
        <ol className="space-y-1">
          {(content.choices ?? []).map((choice, i) => {
            const correct = i === content.answerIndex
            return (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: 読むだけの並び。番号そのものがキー
                key={i}
                className={`text-sm px-2 py-1 rounded border ${
                  correct
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 font-medium'
                    : 'border-slate-200 text-slate-700'
                }`}
              >
                {i + 1}. {choice}
                {correct && <span className="ml-2 text-xs">✓ 正解</span>}
              </li>
            )
          })}
        </ol>
      </div>
      <Field label="解説">{content.explanation || <Empty />}</Field>
    </div>
  )
}

function MoveBody({ problem }: { problem: ApiProblem }) {
  const sequences = formatMoveTree(problem.sfen, problem.playerTurn, problem.moveTree)
  const hint = describeHint(problem.sfen, problem.moveTree)
  return (
    <div className="space-y-3">
      <Field label="指示文">{problem.instruction || <Empty />}</Field>
      <div className="flex flex-wrap items-start gap-4">
        <MiniBoard
          sfen={problem.sfen}
          perspective={problem.playerTurn === 'white' ? 'gote' : 'sente'}
          showHands
        />
        <div className="space-y-2 min-w-[12rem] flex-1">
          <div>
            <div className="text-[11px] font-medium text-slate-400 mb-1">
              正解の手順{sequences.length > 1 ? `（${sequences.length}通り）` : ''}
            </div>
            {sequences.length === 0 ? (
              <p className="text-sm text-red-600">手順がありません</p>
            ) : sequences.length > 1 && sequences.every((seq) => seq.length === 1) ? (
              // 1手だけの正解がいくつもある（「どこへでも」の問題）は横に並べる
              <p className="text-sm text-slate-800 font-mono font-semibold leading-relaxed">
                {sequences.map((seq) => (
                  <span
                    key={seq[0].label}
                    className={`inline-block mr-3 ${seq[0].invalid ? 'text-red-600' : ''}`}
                  >
                    {seq[0].label}
                  </span>
                ))}
              </p>
            ) : (
              <ol className="space-y-1">
                {sequences.map((seq, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 読むだけの並び。番号そのものがキー
                  <li key={i} className="text-sm text-slate-800">
                    {sequences.length > 1 && <span className="text-slate-400 mr-1">{i + 1}.</span>}
                    {seq.map((m, j) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: 読むだけの並び。番号そのものがキー
                      <span key={j} className="mr-2">
                        <span
                          className={`font-mono ${
                            m.invalid
                              ? 'text-red-600'
                              : m.isPlayer
                                ? 'font-semibold'
                                : 'text-slate-500'
                          }`}
                          title={m.invalid ? '盤に合わない手' : undefined}
                        >
                          {m.label}
                        </span>
                        {m.instruction && j > 0 && (
                          <span className="text-xs text-slate-500">「{m.instruction}」</span>
                        )}
                      </span>
                    ))}
                  </li>
                ))}
              </ol>
            )}
          </div>
          <div className="text-xs text-slate-600">
            <span className="text-slate-400">ヒント（光る駒）: </span>
            {hint ?? '—'}
          </div>
        </div>
      </div>
      <Field label="解説">{problem.explanation || <Empty />}</Field>
    </div>
  )
}

function Empty() {
  return <span className="text-slate-300">（なし）</span>
}

interface OverviewStepProps {
  problem: ApiProblem
  index: number
  lessonId: string
}

export function OverviewStep({ problem, index, lessonId }: OverviewStepProps) {
  const type = normalizeLessonStepType(problem.type)
  const content = (problem.content ?? {}) as Partial<SlideStepContent & QuizStepContent>
  return (
    <article className="border border-slate-200 rounded-lg bg-white p-4 break-inside-avoid">
      <header className="flex items-center gap-2 mb-3">
        <span className="text-sm font-semibold text-slate-500 tabular-nums">{index + 1}</span>
        <span
          className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full border ${TYPE_STYLES[type]}`}
        >
          {STEP_TYPE_LABELS[type]}
        </span>
        <Link
          to={`/lessons/problems/${lessonId}?step=${index + 1}`}
          className="ml-auto text-xs text-slate-400 hover:text-primary print:hidden"
        >
          このステップを編集 →
        </Link>
      </header>
      {type === 'slide' && <SlideBody content={content as SlideStepContent} />}
      {type === 'quiz' && <QuizBody content={content as QuizStepContent} />}
      {type === 'move' && <MoveBody problem={problem} />}
    </article>
  )
}
