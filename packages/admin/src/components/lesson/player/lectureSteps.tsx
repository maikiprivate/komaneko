/**
 * 「駒塾を解いて確かめる」の説明・クイズのステップ
 * （アプリの components/lesson/LectureSlideStep・LectureQuizStep・SlideLayouts を DOM で描き直したもの）
 */

import {
  DEFAULT_CHART_NOTE,
  type QuizStepContent,
  type SlideChart,
  type SlidePointIcon,
  type SlidePoints,
  type SlideStepContent,
  resolveSlideLayout,
} from '@komaneko/shared'
import { type ReactNode, useEffect, useRef, useState } from 'react'

import peekImage from '../../../../../app/assets/images/character/peek.png'
import sittingImage from '../../../../../app/assets/images/character/sitting.png'
import { DiagramBoard } from './boards'
import { CheckIcon, CloseIcon, PrimaryButton, SpeechBubble, palette, typography } from './ui'

/** アプリの画面の大きさ（盤の図の高さの上限に使う） */
interface ScreenSize {
  width: number
  height: number
}

const DIAGRAM_MAX_CELL = 84

function Heading({ label, title }: { label: string; title: string }) {
  return (
    <div style={{ padding: '8px 24px 0', display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ ...typography.label, color: palette.orangeInk }}>{label}</span>
      <h2 style={{ ...typography.title, color: palette.ink }}>{title}</h2>
    </div>
  )
}

// =============================================================================
// 説明
// =============================================================================

interface SlideStepProps {
  content: SlideStepContent
  label: string
  isLast: boolean
  onNext: () => void
  screen: ScreenSize
}

export function SlideStep({ content, label, isLast, onNext, screen }: SlideStepProps) {
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          paddingBottom: 16,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Heading label={label} title={content.title} />
        {content.diagram ? (
          <>
            <div style={{ paddingTop: 16, display: 'flex', justifyContent: 'center' }}>
              <DiagramBoard
                diagram={content.diagram}
                maxWidth={screen.width - 32}
                maxHeight={screen.height * 0.46}
                maxCell={DIAGRAM_MAX_CELL}
              />
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                gap: 8,
                padding: '16px 20px 0',
              }}
            >
              <img
                src={sittingImage}
                alt=""
                style={{ width: 76, height: 76, objectFit: 'contain' }}
              />
              <SpeechBubble
                style={{ flex: 1 }}
                textStyle={{ fontSize: 15, fontWeight: 500, lineHeight: '25px' }}
              >
                {content.body}
              </SpeechBubble>
            </div>
          </>
        ) : (
          <NoDiagram content={content} />
        )}
      </div>
      <div style={{ padding: '8px 20px 16px' }}>
        <PrimaryButton label={isLast ? '完了' : '次へ'} onPress={onNext} />
      </div>
    </div>
  )
}

function NoDiagram({ content }: { content: SlideStepContent }) {
  const layout = resolveSlideLayout(content)
  if (layout === 'points' && content.points) {
    return <PointsLayout points={content.points} body={content.body} />
  }
  if (layout === 'chart' && content.chart) {
    return <ChartLayout chart={content.chart} body={content.body} />
  }
  return <CharacterLayout body={content.body} />
}

/** 白いカード（下に段がつく） */
function Card({ children }: { children: ReactNode }) {
  return (
    <div style={{ borderRadius: 22, background: palette.cardStep, paddingBottom: 4 }}>
      <div
        style={{
          borderRadius: 22,
          border: `2px solid ${palette.line}`,
          background: palette.white,
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        {children}
      </div>
    </div>
  )
}

function CatSays({ body }: { body: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <img src={sittingImage} alt="" style={{ width: 64, height: 64, objectFit: 'contain' }} />
      <SpeechBubble
        style={{ flex: 1 }}
        textStyle={{ fontSize: 15, fontWeight: 500, lineHeight: '25px' }}
      >
        {body}
      </SpeechBubble>
    </div>
  )
}

/** 案A: 駒猫が主役 */
function CharacterLayout({ body }: { body: string }) {
  return (
    <div
      style={{
        flexGrow: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px 24px',
      }}
    >
      <div
        style={{
          width: 168,
          height: 168,
          borderRadius: 84,
          background: palette.orangeSoft,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <img src={sittingImage} alt="" style={{ width: 136, height: 136, objectFit: 'contain' }} />
      </div>
      <div style={{ position: 'relative', marginTop: 12, width: 24, height: 14, marginBottom: -2 }}>
        <span
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            borderLeft: '12px solid transparent',
            borderRight: '12px solid transparent',
            borderBottom: `14px solid ${palette.line}`,
          }}
        />
        <span
          style={{
            position: 'absolute',
            top: 3,
            left: 3,
            zIndex: 1,
            borderLeft: '9px solid transparent',
            borderRight: '9px solid transparent',
            borderBottom: `12px solid ${palette.white}`,
          }}
        />
      </div>
      <div
        style={{
          alignSelf: 'stretch',
          borderRadius: 22,
          background: palette.cardStep,
          paddingBottom: 4,
        }}
      >
        <div
          style={{
            borderRadius: 22,
            border: `2px solid ${palette.line}`,
            background: palette.white,
            padding: '20px 22px',
          }}
        >
          <p
            style={{
              fontSize: 17,
              fontWeight: 500,
              lineHeight: '30px',
              color: palette.ink,
              whiteSpace: 'pre-wrap',
            }}
          >
            {body}
          </p>
        </div>
      </div>
    </div>
  )
}

function PointIcon({ icon }: { icon: SlidePointIcon }) {
  const common = {
    fill: 'none',
    stroke: palette.orangeInk,
    strokeWidth: 2.4,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" aria-hidden="true">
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

/** 案B: ポイントカード */
function PointsLayout({ points, body }: { points: SlidePoints; body: string }) {
  return (
    <div style={{ padding: '20px 20px 0', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card>
        <span
          style={{
            alignSelf: 'flex-start',
            borderRadius: 999,
            background: palette.orangeSoft,
            padding: '4px 12px',
            fontSize: 12,
            fontWeight: 700,
            color: palette.orangeText,
          }}
        >
          ポイント
        </span>
        <p style={{ fontSize: 21, fontWeight: 800, lineHeight: '32px', color: palette.ink }}>
          {points.headline}
        </p>
        <div style={{ height: 2, background: palette.track }} />
        {points.items.map((item) => (
          <div key={item.title} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <span
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                background: palette.orangeTint,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 2,
                flexShrink: 0,
              }}
            >
              <PointIcon icon={item.icon ?? 'check'} />
            </span>
            <div style={{ flex: 1 }}>
              <div
                style={{ fontSize: 15, fontWeight: 800, lineHeight: '24px', color: palette.ink }}
              >
                {item.title}
              </div>
              <div
                style={{ fontSize: 15, fontWeight: 500, lineHeight: '24px', color: palette.ink }}
              >
                {item.text}
              </div>
            </div>
          </div>
        ))}
      </Card>
      <CatSays body={body} />
    </div>
  )
}

/** 案C: 図解つき */
function ChartLayout({ chart, body }: { chart: SlideChart; body: string }) {
  const max = Math.max(...chart.bars.map((b) => b.value), 1)
  return (
    <div style={{ padding: '20px 20px 0', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Card>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: 8,
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 800, color: palette.ink }}>{chart.title}</span>
          <span style={{ fontSize: 12, fontWeight: 500, color: palette.inkSub }}>
            {chart.note ?? DEFAULT_CHART_NOTE}
          </span>
        </div>
        {chart.bars.map((bar) => (
          <div key={bar.label} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 72,
                flexShrink: 0,
                fontSize: 14,
                fontWeight: 700,
                color: palette.ink,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {bar.label}
            </span>
            <div
              style={{
                flex: 1,
                height: 22,
                borderRadius: 999,
                background: palette.track,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.max(4, bar.value)}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: bar.value >= max * 0.6 ? palette.orangeInk : palette.orange,
                }}
              />
            </div>
          </div>
        ))}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            paddingLeft: 82,
            marginTop: -8,
            fontSize: 12,
            fontWeight: 500,
            color: palette.inkSub,
          }}
        >
          <span>{chart.minLabel}</span>
          <span>{chart.maxLabel}</span>
        </div>
      </Card>
      <CatSays body={body} />
    </div>
  )
}

// =============================================================================
// クイズ
// =============================================================================

const CHOICE_MARKS = ['A', 'B', 'C', 'D']
type ChoiceState = 'idle' | 'correct' | 'wrong' | 'dimmed'

interface QuizStepProps {
  content: QuizStepContent
  label: string
  isLast: boolean
  onNext: () => void
  screen: ScreenSize
}

export function QuizStep({ content, label, isLast, onNext, screen }: QuizStepProps) {
  const [picked, setPicked] = useState<number | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const answered = picked !== null
  const isRight = picked === content.answerIndex
  const answerText = content.choices[content.answerIndex] ?? ''

  // 答えたら下までスクロールする（アプリと同じ）
  useEffect(() => {
    if (!answered) return
    const timer = setTimeout(() => {
      const el = scrollRef.current
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    }, 50)
    return () => clearTimeout(timer)
  }, [answered])

  const stateOf = (index: number): ChoiceState => {
    if (!answered) return 'idle'
    if (index === content.answerIndex) return 'correct'
    if (index === picked) return 'wrong'
    return 'dimmed'
  }

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div
        ref={scrollRef}
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          paddingBottom: 16,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Heading label={label} title={content.question} />
        {content.diagram ? (
          <div style={{ paddingTop: 16, display: 'flex', justifyContent: 'center' }}>
            <DiagramBoard
              diagram={content.diagram}
              maxWidth={screen.width - 32}
              maxHeight={screen.height * 0.34}
              maxCell={DIAGRAM_MAX_CELL}
            />
          </div>
        ) : null}
        <div
          style={
            content.diagram
              ? undefined
              : { flexGrow: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }
          }
        >
          <div
            style={{ padding: '16px 20px 0', display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            {content.choices.map((choice, index) => (
              <ChoiceButton
                // biome-ignore lint/suspicious/noArrayIndexKey: 選択肢の番号そのものがキー
                key={index}
                mark={CHOICE_MARKS[index] ?? String(index + 1)}
                text={choice}
                state={stateOf(index)}
                disabled={answered}
                onPress={() => setPicked(index)}
              />
            ))}
          </div>
          {!answered && (
            <div
              style={{ display: 'flex', alignItems: 'flex-end', gap: 8, padding: '16px 20px 0' }}
            >
              <img
                src={sittingImage}
                alt=""
                style={{ width: 64, height: 64, objectFit: 'contain' }}
              />
              <SpeechBubble
                style={{ flex: 1 }}
                textStyle={{
                  fontSize: 14,
                  fontWeight: 500,
                  lineHeight: '22px',
                  color: palette.inkSub,
                }}
              >
                答えを選ぶと、駒猫が解説するにゃ。間違えてもハートは減らないにゃ。
              </SpeechBubble>
            </div>
          )}
        </div>
      </div>

      {answered && (
        <div
          data-testid="quiz-sheet"
          style={{
            borderRadius: '28px 28px 0 0',
            borderTop: `2px solid ${isRight ? palette.greenLine : palette.orangeMid}`,
            background: isRight ? palette.greenTint : palette.orangeTint,
            padding: 16,
            paddingLeft: 20,
            paddingRight: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              minHeight: 44,
              paddingRight: 84,
            }}
          >
            <span
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: isRight ? palette.green : palette.orangeInk,
              }}
            >
              {isRight ? (
                <CheckIcon size={22} strokeWidth={3.2} />
              ) : (
                <CloseIcon size={20} strokeWidth={3.2} color={palette.white} />
              )}
            </span>
            <span
              style={{
                flex: 1,
                fontSize: 20,
                fontWeight: 900,
                lineHeight: '26px',
                color: isRight ? palette.greenInk : palette.orangeText,
              }}
            >
              {isRight ? '正解！' : `おしい！正解は「${answerText}」`}
            </span>
            <img
              src={peekImage}
              alt=""
              style={{
                position: 'absolute',
                right: 0,
                bottom: -4,
                width: 76,
                height: 90,
                objectFit: 'contain',
              }}
            />
          </div>
          {content.explanation ? (
            <p
              style={{
                ...typography.body,
                fontSize: 15,
                lineHeight: '24px',
                color: palette.ink,
                whiteSpace: 'pre-wrap',
              }}
            >
              {content.explanation}
            </p>
          ) : null}
          <PrimaryButton label={isLast ? '完了' : '次へ'} onPress={onNext} />
        </div>
      )}
    </div>
  )
}

function ChoiceButton({
  mark,
  text,
  state,
  disabled,
  onPress,
}: {
  mark: string
  text: string
  state: ChoiceState
  disabled: boolean
  onPress: () => void
}) {
  const [pressed, setPressed] = useState(false)
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled}
      data-choice={mark}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      style={{
        display: 'block',
        width: '100%',
        textAlign: 'left',
        borderRadius: 18,
        background: palette.cardStep,
        paddingBottom: pressed && !disabled ? 0 : 3,
        marginTop: pressed && !disabled ? 3 : 0,
        cursor: disabled ? 'default' : 'pointer',
      }}
    >
      <div
        style={{
          minHeight: 54,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '8px 16px',
          borderRadius: 18,
          border: `2px solid ${
            state === 'correct' ? palette.green : state === 'wrong' ? palette.red : palette.line
          }`,
          background: state === 'correct' ? palette.greenSoft : palette.white,
        }}
      >
        <span
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            flexShrink: 0,
            background: state === 'correct' ? palette.green : palette.track,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            fontWeight: 900,
            color: palette.inkSub,
          }}
        >
          {state === 'correct' ? <CheckIcon size={16} strokeWidth={3.4} /> : mark}
        </span>
        <span
          style={{
            flex: 1,
            fontSize: 17,
            fontWeight: 700,
            color:
              state === 'correct'
                ? palette.greenInk
                : state === 'dimmed'
                  ? palette.inkMute
                  : palette.ink,
          }}
        >
          {text}
        </span>
      </div>
    </button>
  )
}
