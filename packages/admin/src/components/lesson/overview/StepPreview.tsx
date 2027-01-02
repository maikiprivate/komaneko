/**
 * 「駒塾の中身」の1ステップ（読むだけ）。アプリの画面の見た目に寄せて描く
 *
 * - 説明: 駒猫の吹き出し（character）、ポイントカード（points）、図解（chart）、盤の図
 * - クイズ: ボタン風の選択肢（正解を緑）、控えめな解説
 * - 指す問題: 指示の吹き出し、盤（持ち駒つき）、正解手順のチップ、ヒント・解説
 *
 * 内部の値（見せ方の名前・範囲・強調マス）は「詳細」に畳む。
 */

import {
  type BoardDiagram,
  DEFAULT_CHART_NOTE,
  type QuizStepContent,
  type SlideChart,
  type SlidePointIcon,
  type SlidePoints,
  type SlideStepContent,
  describeMatchGoal,
  moveStepHint,
  normalizeLessonStepType,
  parseMatchContent,
  resolveSlideLayout,
} from '@komaneko/shared'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { matchRules } from '../../../../../app/lib/lesson/match/text'
import type { ApiProblem } from '../../../api/lesson'
import {
  type KifuMove,
  describeDiagramRange,
  describeHint,
  formatMoveTree,
  formatSquares,
  listAnswerExplanations,
} from '../../../lib/lesson/overview'
import { lessonPlayPath } from '../../../lib/lesson/player'
import { PreviewBoard } from './PreviewBoard'
import { koma, newMark, stepAccents } from './theme'

const CAT_IMAGE = '/character/sitting.png'

const LAYOUT_LABELS = {
  character: '駒猫が主役',
  points: 'ポイントカード',
  chart: '図解つき',
} as const

// =============================================================================
// 小さな部品
// =============================================================================

/** アプリのカード（白地・ふち・下に一段の影） */
function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-[18px] bg-white border ${className}`}
      style={{ borderColor: koma.line, boxShadow: `0 3px 0 ${koma.cardStep}` }}
    >
      {children}
    </div>
  )
}

/** 駒猫と吹き出し（アプリの SpeechBubble: 角丸 18 18 18 4） */
function CatSays({ children, size = 'md' }: { children: ReactNode; size?: 'md' | 'lg' }) {
  const icon = size === 'lg' ? 52 : 38
  return (
    <div className="flex items-end gap-2">
      <div
        className="shrink-0 rounded-full flex items-center justify-center"
        style={{ width: icon, height: icon, background: koma.orangeSoft }}
      >
        <img src={CAT_IMAGE} alt="駒猫" style={{ width: icon * 0.82, height: icon * 0.82 }} />
      </div>
      <div
        className={`flex-1 bg-white border-[1.5px] px-3.5 py-2.5 whitespace-pre-wrap ${
          size === 'lg' ? 'text-[15px] leading-[1.75]' : 'text-[13.5px] leading-[1.7]'
        }`}
        style={{
          borderColor: koma.line,
          color: koma.ink,
          borderRadius: '18px 18px 18px 4px',
          fontWeight: 600,
        }}
      >
        {children || <Empty />}
      </div>
    </div>
  )
}

function Empty() {
  return <span style={{ color: koma.inkFaint }}>（なし）</span>
}

/** 内部の値の畳み（印刷では出さない） */
function Details({ items }: { items: [string, string][] }) {
  if (items.length === 0) return null
  return (
    <details className="group text-[11px] print:hidden" style={{ color: koma.inkMute }}>
      <summary className="cursor-pointer select-none list-none inline-flex items-center gap-1 hover:underline">
        <span className="transition-transform group-open:rotate-90">›</span>詳細
      </summary>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 pl-3">
        {items.map(([k, v]) => (
          <div key={k} className="contents">
            <dt style={{ color: koma.inkFaint }}>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

function diagramDetails(diagram: BoardDiagram | undefined): [string, string][] {
  if (!diagram) return []
  const strong = (diagram.highlights ?? []).filter((h) => h.tone === 'strong').map((h) => h.square)
  const soft = (diagram.highlights ?? []).filter((h) => h.tone === 'soft').map((h) => h.square)
  const arrows = diagram.arrows ?? []
  return [
    ['範囲', describeDiagramRange(diagram) ?? '盤全体'],
    ...(strong.length > 0 ? [['強調（濃い）', formatSquares(strong)] as [string, string]] : []),
    ...(soft.length > 0 ? [['強調（淡い）', formatSquares(soft)] as [string, string]] : []),
    ...(arrows.length > 0
      ? [
          [
            '矢印',
            arrows.map((a) => `${formatSquares([a.from])}→${formatSquares([a.to])}`).join('、'),
          ] as [string, string],
        ]
      : []),
  ]
}

function StepTitle({ children }: { children: ReactNode }) {
  return (
    <h4 className="text-[16px] font-extrabold leading-snug" style={{ color: koma.ink }}>
      {children || <Empty />}
    </h4>
  )
}

// =============================================================================
// 説明
// =============================================================================

function PointIcon({ icon }: { icon: SlidePointIcon }) {
  const common = {
    fill: 'none',
    stroke: koma.orangeInk,
    strokeWidth: 2.4,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" aria-hidden="true">
      {icon === 'bolt' && <path d="M13 4l-6 9h5l-1 7 6-9h-5z" {...common} />}
      {icon === 'shield' && <path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z" {...common} />}
      {icon === 'check' && <path d="M5 12.5l4.5 4.5L19 7.5" {...common} />}
      {icon === 'clock' && (
        <>
          <circle cx={12} cy={12} r={8} {...common} />
          <path d="M12 7.5V12l3 2" {...common} />
        </>
      )}
      {icon === 'star' && (
        <path
          d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z"
          {...common}
        />
      )}
    </svg>
  )
}

function PointsCard({ points }: { points: SlidePoints }) {
  return (
    <Card className="px-4 py-3.5">
      <span
        className="inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold"
        style={{ background: koma.orangeSoft, color: koma.orangeText }}
      >
        ポイント
      </span>
      <p className="mt-2 text-[17px] font-extrabold leading-snug" style={{ color: koma.ink }}>
        {points.headline}
      </p>
      <div className="my-2.5 h-px" style={{ background: koma.track }} />
      <ul className="space-y-2">
        {points.items.map((item) => (
          <li key={item.title} className="flex items-start gap-2.5">
            <span
              className="shrink-0 w-7 h-7 rounded-[10px] flex items-center justify-center"
              style={{ background: koma.orangeTint }}
            >
              <PointIcon icon={item.icon ?? 'check'} />
            </span>
            <span className="text-[13.5px] leading-snug pt-1" style={{ color: koma.ink }}>
              <span className="font-extrabold">{item.title}</span>
              <span className="block text-[12.5px]" style={{ color: koma.inkSub }}>
                {item.text}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function ChartCard({ chart }: { chart: SlideChart }) {
  const max = Math.max(1, ...chart.bars.map((b) => b.value))
  return (
    <Card className="px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[14px] font-extrabold" style={{ color: koma.ink }}>
          {chart.title}
        </span>
        <span className="text-[10.5px] font-bold" style={{ color: koma.inkMute }}>
          {chart.note || DEFAULT_CHART_NOTE}
        </span>
      </div>
      <div className="mt-2.5 space-y-1.5">
        {chart.bars.map((bar) => (
          <div key={bar.label} className="flex items-center gap-2">
            <span
              className="w-16 shrink-0 truncate text-[12px] font-bold"
              style={{ color: koma.ink }}
            >
              {bar.label}
            </span>
            <div className="flex-1 h-2.5 rounded-full" style={{ background: koma.track }}>
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(0, Math.min(100, bar.value))}%`,
                  background: bar.value >= max * 0.6 ? koma.orangeInk : koma.orange,
                  printColorAdjust: 'exact',
                }}
              />
            </div>
          </div>
        ))}
      </div>
      <div
        className="mt-1 flex justify-between pl-[4.5rem] text-[10.5px]"
        style={{ color: koma.inkMute }}
      >
        <span>{chart.minLabel}</span>
        <span>{chart.maxLabel}</span>
      </div>
    </Card>
  )
}

function SlidePreview({ content }: { content: SlideStepContent }) {
  const layout = resolveSlideLayout(content)
  return (
    <div className="space-y-3">
      <StepTitle>{content.title}</StepTitle>
      {content.diagram ? (
        <>
          <div className="flex justify-center">
            <PreviewBoard sfen={content.diagram.sfen} diagram={content.diagram} />
          </div>
          <CatSays>{content.body}</CatSays>
        </>
      ) : layout === 'points' && content.points ? (
        <>
          <PointsCard points={content.points} />
          <CatSays>{content.body}</CatSays>
        </>
      ) : layout === 'chart' && content.chart ? (
        <>
          <ChartCard chart={content.chart} />
          <CatSays>{content.body}</CatSays>
        </>
      ) : (
        <CatSays size="lg">{content.body}</CatSays>
      )}
      <Details
        items={[
          [
            '見せ方',
            content.diagram
              ? '盤の図と吹き出し'
              : `${LAYOUT_LABELS[layout ?? 'character']}（${layout}）`,
          ],
          ...diagramDetails(content.diagram),
        ]}
      />
    </div>
  )
}

// =============================================================================
// クイズ
// =============================================================================

function QuizPreview({ content }: { content: QuizStepContent }) {
  return (
    <div className="space-y-3">
      <StepTitle>{content.question}</StepTitle>
      {content.diagram && (
        <div className="flex justify-center">
          <PreviewBoard sfen={content.diagram.sfen} diagram={content.diagram} />
        </div>
      )}
      <ol className="space-y-2">
        {(content.choices ?? []).map((choice, i) => {
          const correct = i === content.answerIndex
          return (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: 選択肢の番号そのものがキー
              key={i}
              className="flex items-center gap-2.5 rounded-[14px] border-2 px-3 py-2"
              style={{
                borderColor: correct ? koma.green : koma.line,
                background: correct ? koma.greenSoft : koma.white,
                boxShadow: `0 2px 0 ${correct ? '#BFE0B5' : koma.cardStep}`,
              }}
            >
              <span
                className="shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-[12px] font-extrabold"
                style={{
                  background: correct ? koma.green : koma.track,
                  color: correct ? koma.white : koma.inkSub,
                }}
              >
                {correct ? '✓' : i + 1}
              </span>
              <span
                className="flex-1 text-[14px] font-bold"
                style={{ color: correct ? koma.greenInk : koma.ink }}
              >
                {choice}
              </span>
              {correct && (
                <span className="text-[10.5px] font-bold" style={{ color: koma.greenInk }}>
                  正解
                </span>
              )}
            </li>
          )
        })}
      </ol>
      <Explanation>{content.explanation}</Explanation>
      <Details items={diagramDetails(content.diagram)} />
    </div>
  )
}

/** 控えめな解説 */
function Explanation({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p
      className="text-[12.5px] leading-relaxed border-l-2 pl-2.5 whitespace-pre-wrap"
      style={{ borderColor: koma.line, color: koma.inkSub }}
    >
      <span className="font-bold mr-1.5" style={{ color: koma.inkMute }}>
        解説
      </span>
      {children}
    </p>
  )
}

// =============================================================================
// 指す問題
// =============================================================================

function MoveChip({ move }: { move: KifuMove }) {
  const accent = stepAccents.move
  const style = move.invalid
    ? { borderColor: koma.red, color: koma.red, background: koma.white }
    : move.isPlayer
      ? { borderColor: accent.main, color: accent.ink, background: koma.white }
      : { borderColor: koma.track, color: koma.inkSub, background: koma.track }
  return (
    <span
      className="inline-flex items-center rounded-full border-[1.5px] px-2 py-[1px] text-[12.5px] font-bold whitespace-nowrap"
      style={style}
      title={move.invalid ? '盤に合わない手' : undefined}
    >
      {move.label}
    </span>
  )
}

/** 対局のステップ: 駒猫の一言・目的・決まり・はじめの局面 */
function MatchPreview({ problem }: { problem: ApiProblem }) {
  const content = parseMatchContent(problem.content)
  if (!content) {
    return (
      <p className="text-[13px] font-bold" style={{ color: koma.red }}>
        対局の中身が正しくありません（アプリには出ません）
      </p>
    )
  }
  return (
    <div className="space-y-3">
      <CatSays>{content.intro}</CatSays>
      <p
        className="rounded-[12px] px-3 py-2 text-[13px] font-extrabold"
        style={{ background: stepAccents.match.soft, color: stepAccents.match.ink }}
      >
        {content.title}：{describeMatchGoal(content.goal, content.maxMoves)}
      </p>
      <div className="flex justify-center">
        <PreviewBoard sfen={problem.sfen} perspective={content.playerSide} showHands />
      </div>
      <ul className="text-[12px] font-bold space-y-0.5" style={{ color: koma.inkSub }}>
        {matchRules(problem.sfen, content).map((rule) => (
          <li key={rule}>・{rule}</li>
        ))}
        <li>・お手本: {content.solution.join(' ')}</li>
      </ul>
    </div>
  )
}

function MovePreview({ problem }: { problem: ApiProblem }) {
  const sequences = formatMoveTree(problem.sfen, problem.playerTurn, problem.moveTree)
  // 問題にヒント（応用・実戦）があれば、アプリはそれを出す（答えの駒は光らせない）
  const moveHint = moveStepHint(problem.content)
  const hint = moveHint ? null : describeHint(problem.sfen, problem.moveTree)
  const answerExplanations = listAnswerExplanations(sequences)
  const singleMoves = sequences.length > 1 && sequences.every((seq) => seq.length === 1)
  return (
    <div className="space-y-3">
      <CatSays>{problem.instruction}</CatSays>
      <div className="flex justify-center">
        <PreviewBoard
          sfen={problem.sfen}
          perspective={problem.playerTurn === 'white' ? 'gote' : 'sente'}
          showHands
        />
      </div>
      <div>
        <div className="text-[11px] font-bold mb-1.5" style={{ color: koma.inkMute }}>
          正解{sequences.length > 1 ? `（${sequences.length}通り）` : ''}
        </div>
        {sequences.length === 0 ? (
          <p className="text-[13px] font-bold" style={{ color: koma.red }}>
            手順がありません
          </p>
        ) : singleMoves && sequences.length > 12 ? (
          // 「どこへでも」の問題で正解がとても多いときは、小さな文字で詰めて並べる
          <p
            className="rounded-[12px] px-3 py-2 text-[11.5px] font-bold leading-[1.9] flex flex-wrap gap-x-2.5"
            style={{ background: stepAccents.move.soft, color: stepAccents.move.ink }}
          >
            {sequences.map((seq) => (
              <span
                key={seq[0].label}
                className="whitespace-nowrap"
                style={seq[0].invalid ? { color: koma.red } : undefined}
              >
                {seq[0].label}
              </span>
            ))}
          </p>
        ) : singleMoves ? (
          <div className="flex flex-wrap gap-1">
            {sequences.map((seq) => (
              <MoveChip key={seq[0].label} move={seq[0]} />
            ))}
          </div>
        ) : (
          <ol className="space-y-1.5">
            {sequences.map((seq, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 手順の番号そのものがキー
              <li key={i} className="flex flex-wrap items-center gap-1">
                {sequences.length > 1 && (
                  <span className="text-[11px] font-bold w-4" style={{ color: koma.inkFaint }}>
                    {i + 1}
                  </span>
                )}
                {seq.map((m, j) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 手の番号そのものがキー
                  <span key={j} className="inline-flex items-center gap-1">
                    <MoveChip move={m} />
                    {m.instruction && j > 0 && (
                      <span className="text-[11px]" style={{ color: koma.inkSub }}>
                        「{m.instruction}」
                      </span>
                    )}
                  </span>
                ))}
              </li>
            ))}
          </ol>
        )}
      </div>
      {hint && (
        <p className="text-[12px]" style={{ color: koma.inkSub }}>
          <span className="font-bold mr-1.5" style={{ color: koma.inkMute }}>
            ヒント
          </span>
          {hint}が光る
        </p>
      )}
      {moveHint && (
        <p className="text-[12px]" style={{ color: koma.inkSub }}>
          <span className="font-bold mr-1.5" style={{ color: koma.inkMute }}>
            ヒント
          </span>
          「{moveHint.text}」
          {moveHint.squares && moveHint.squares.length > 0 && (
            <span style={{ color: koma.inkMute }}>
              （{formatSquares(moveHint.squares)} が光る）
            </span>
          )}
        </p>
      )}
      <Explanation>{problem.explanation}</Explanation>
      {answerExplanations.length > 0 && (
        <div className="space-y-1" data-testid="answer-explanations">
          <div className="text-[11px] font-bold" style={{ color: koma.inkMute }}>
            この正解だけの解説（この手で正解したときは、上の解説のかわりに出る）
          </div>
          {answerExplanations.map((a) => (
            <p
              key={a.moves}
              className="text-[12.5px] leading-relaxed border-l-2 pl-2.5 whitespace-pre-wrap"
              style={{ borderColor: koma.orangeMid, color: koma.inkSub }}
            >
              <span className="font-bold mr-1.5" style={{ color: koma.inkMute }}>
                {a.moves}
              </span>
              {a.text}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// ステップ
// =============================================================================

interface StepPreviewProps {
  problem: ApiProblem
  index: number
  lessonId: string
  /** くらべる相手にないステップ（NEW の印を出す） */
  isNew?: boolean
}

/** 新しいものの印（駒塾の中身で、くらべる相手にないレッスン・ステップに付ける） */
export function NewBadge({ label = 'NEW' }: { label?: string }) {
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-[1px] text-[10.5px] font-extrabold tracking-wide"
      style={{ background: newMark.main, color: koma.white, printColorAdjust: 'exact' }}
    >
      {label}
    </span>
  )
}

export function StepPreview({ problem, index, lessonId, isNew = false }: StepPreviewProps) {
  const type = normalizeLessonStepType(problem.type)
  const accent = stepAccents[type]
  const content = (problem.content ?? {}) as Partial<SlideStepContent & QuizStepContent>
  return (
    <article
      className="group/step relative rounded-[18px] p-4 break-inside-avoid border"
      style={{
        background: isNew ? newMark.soft : koma.cream,
        borderColor: isNew ? newMark.main : koma.line,
        borderWidth: isNew ? 2 : 1,
      }}
      data-new={isNew || undefined}
    >
      <header className="flex items-center gap-2 mb-3">
        <span
          className="w-6 h-6 rounded-full flex items-center justify-center text-[12px] font-extrabold tabular-nums"
          style={{ background: accent.main, color: koma.white, printColorAdjust: 'exact' }}
        >
          {index + 1}
        </span>
        <span className="text-[11.5px] font-bold" style={{ color: accent.ink }}>
          {accent.label}
        </span>
        {isNew && <NewBadge />}
        <span className="ml-auto flex items-center gap-3 opacity-0 group-hover/step:opacity-100 focus-within:opacity-100 transition-opacity print:hidden">
          <Link
            to={lessonPlayPath(lessonId, index + 1)}
            className="text-[11px] font-bold"
            style={{ color: koma.orangeInk }}
            title="アプリと同じ画面で、このステップから解く"
          >
            ▶ ここから解く
          </Link>
          <Link
            to={`/lessons/problems/${lessonId}?step=${index + 1}`}
            className="text-[11px] font-bold"
            style={{ color: koma.orangeInk }}
          >
            編集 →
          </Link>
        </span>
      </header>
      {type === 'slide' && <SlidePreview content={content as SlideStepContent} />}
      {type === 'quiz' && <QuizPreview content={content as QuizStepContent} />}
      {type === 'move' && <MovePreview problem={problem} />}
      {type === 'match' && <MatchPreview problem={problem} />}
    </article>
  )
}
