/**
 * 「駒塾を解いて確かめる」のスマホの中の画面（アプリの app/lesson/[courseId]/[lessonId].tsx に合わせる）
 *
 * 動き（正解の判定・相手の応手・間違えた手をとがめる手・ヒント・答えの再生・次へ）はアプリの
 * useLessonGame をそのまま使う。ここは見た目だけ。ハートは減らさず、記録もしない（onComplete を渡さない）。
 */

import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'

import peekImage from '../../../../../app/assets/images/character/peek.png'
import type { useLessonGame } from '../../../../../app/hooks/useLessonGame'
// lib/dialogue の index は React Native のフックも読むので、セリフを選ぶ関数だけを読む
import { getDialogueMessage } from '../../../../../app/lib/dialogue/getDialogueMessage'
import { computeBoardLayout } from '../../../../../app/lib/shogi/boardLayout'
import { getPieceStandOrder } from '../../../../../app/lib/shogi/perspective'
import { PIECE_STAND_HEIGHT, PieceStand, PlayBoard } from './boards'
import { QuizStep, SlideStep } from './lectureSteps'
import { MatchStep } from './matchStep'
import { ExplanationSheet, FeedbackOverlay, KomanekoCutIn, PromotionDialog } from './overlays'
import {
  BookIcon,
  CloseIcon,
  HeartIcon,
  HintIcon,
  PrimaryButton,
  RetryIcon,
  ReviewIcon,
  SecondaryButton,
  SegmentedProgress,
  SpeechBubble,
  TextButton,
  palette,
} from './ui'

export type LessonGame = ReturnType<typeof useLessonGame>

/** スマホの画面の大きさ（iPhone 15 と同じ。安全領域は上 54・下 34） */
export const SCREEN = { width: 393, height: 852, topInset: 54, bottomInset: 34 } as const

interface LessonScreenProps {
  game: LessonGame
  lessonTitle: string
  heartCost: number
  isReview: boolean
  hasMoveSteps: boolean
  onClose: () => void
}

export function LessonScreen({
  game,
  lessonTitle,
  heartCost,
  isReview,
  hasMoveSteps,
  onClose,
}: LessonScreenProps) {
  const stepLabel = `${lessonTitle} · ${game.problem.index + 1} / ${game.problem.total}`
  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: palette.cream,
      }}
    >
      {/* ヘッダー */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          minHeight: 56,
          padding: `${SCREEN.topInset + 8}px 12px 0`,
          gap: 8,
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          style={{
            width: 44,
            height: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <CloseIcon />
        </button>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}>
          <SegmentedProgress total={game.problem.total} completed={game.problem.index} />
          <LessonChip heartCost={heartCost} isReview={isReview} hasMoveSteps={hasMoveSteps} />
        </div>
      </div>

      {game.step.kind === 'slide' && game.step.slide ? (
        <SlideStep
          key={game.problem.current?.id}
          content={game.step.slide}
          label={stepLabel}
          isLast={game.step.isLast}
          onNext={game.step.onNext}
          screen={SCREEN}
        />
      ) : game.step.kind === 'match' && game.step.match ? (
        <MatchStep
          key={game.problem.current?.id}
          sfen={game.step.match.sfen}
          content={game.step.match.content}
          label={`駒猫と対局 · ${game.problem.index + 1} / ${game.problem.total}`}
          onFinish={game.step.onMatchFinish}
          screen={SCREEN}
        />
      ) : game.step.kind === 'quiz' && game.step.quiz ? (
        <QuizStep
          key={game.problem.current?.id}
          content={game.step.quiz}
          label={stepLabel}
          isLast={game.step.isLast}
          onNext={game.step.onNext}
          screen={SCREEN}
        />
      ) : (
        <MoveStep game={game} />
      )}
      <div style={{ height: SCREEN.bottomInset, flexShrink: 0 }} />
    </div>
  )
}

/** ヘッダーの右（ハート・おさらい・ハートなし・座学） */
function LessonChip({
  heartCost,
  isReview,
  hasMoveSteps,
}: {
  heartCost: number
  isReview: boolean
  hasMoveSteps: boolean
}) {
  if (heartCost > 0) {
    // 確かめるときはハートを減らさないので、数は出さない（アプリはいまのハートの数）
    return (
      <div
        title={`完了でハート ${heartCost} を使うレッスン（確かめるときは減らない）`}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          minWidth: 40,
          justifyContent: 'flex-end',
          paddingRight: 4,
        }}
      >
        <HeartIcon size={20} />
        <span style={{ fontSize: 16, fontWeight: 900, color: palette.ink }}>-</span>
      </div>
    )
  }
  const chip = (icon: ReactNode, text: string) => (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '5px 10px',
        borderRadius: 999,
        background: palette.orangeSoft,
      }}
    >
      {icon}
      <span style={{ fontSize: 12, fontWeight: 700, color: palette.orangeText }}>{text}</span>
    </div>
  )
  if (isReview) {
    return chip(<ReviewIcon size={14} color={palette.orangeText} strokeWidth={2.6} />, 'おさらい')
  }
  if (hasMoveSteps) return chip(null, 'ハートなし')
  return chip(<BookIcon size={14} color={palette.orangeText} strokeWidth={2.4} />, '座学')
}

// =============================================================================
// 指す問題
// =============================================================================

/** 吹き出しの高さ（アプリの KomanekoComment の peek: 4行 × 26 ＋ 上下の余白 24 ＋ ふち） */
const BUBBLE_HEIGHT = 26 * 4 + 24 + 3

function MoveStep({ game }: { game: LessonGame }) {
  const perspective = 'sente' as const
  const areaRef = useRef<HTMLDivElement>(null)
  const [areaHeight, setAreaHeight] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = areaRef.current
    if (!el) return
    const measure = () => setAreaHeight(el.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const { cellSize, boardWidth } = computeBoardLayout({
    windowWidth: SCREEN.width,
    areaHeight,
    standHeight: PIECE_STAND_HEIGHT,
  })
  const { top, bottom } = getPieceStandOrder(
    game.board.state.capturedPieces.sente,
    game.board.state.capturedPieces.gote,
    perspective,
  )
  // ヒントのボタンのあと、問題にヒントの文があれば駒猫が言う（アプリと同じ）
  const showsHintText = !!game.hint.message && !game.refutationMessage && !game.isOpponentThinking
  const message =
    game.refutationMessage ??
    (game.isOpponentThinking
      ? getDialogueMessage('lesson_opponent')
      : (game.hint.message ?? game.instruction))

  return (
    <>
      {/* 駒猫の指示 */}
      <div style={{ paddingTop: 18, paddingBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', padding: '0 16px', gap: 6 }}>
          <img src={peekImage} alt="" style={{ width: 84, height: 99, objectFit: 'contain' }} />
          <div style={{ flex: 1, minWidth: 0, marginBottom: 8 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: palette.orangeInk,
                margin: '0 0 6px 4px',
              }}
            >
              問題 {game.problem.index + 1} / {game.problem.total}
              {showsHintText ? '・ヒント' : ''}
            </div>
            <SpeechBubble
              style={{
                height: BUBBLE_HEIGHT,
                display: 'flex',
                alignItems: 'center',
                overflow: 'hidden',
              }}
              textStyle={fitMessageStyle(message)}
            >
              <span data-testid="instruction">{message}</span>
            </SpeechBubble>
          </div>
        </div>
      </div>

      {/* 盤（下のボタンまでの領域に収まる大きさ） */}
      <div ref={areaRef} style={{ flex: 1, minHeight: 0 }}>
        <div style={{ position: 'relative', opacity: areaHeight === null ? 0 : 1 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <PieceStand
              pieces={top.pieces}
              isOpponent={top.isOpponent}
              label={top.label}
              width={boardWidth}
            />
            <PlayBoard
              board={game.board.state.board}
              perspective={perspective}
              cellSize={cellSize}
              onCellPress={game.board.onCellPress}
              selectedPosition={game.board.selectedPosition}
              possibleMoves={game.board.possibleMoves}
              hintHighlight={game.hint.highlight}
              lastMove={game.board.lastMove ?? game.solutionPlayback.lastMove}
            />
            <PieceStand
              pieces={bottom.pieces}
              isOpponent={bottom.isOpponent}
              label="あなた"
              width={boardWidth}
              onPiecePress={game.board.onCapturedPress}
              selectedPiece={game.board.selectedCaptured}
              hintPiece={game.hint.highlight?.piece}
            />
          </div>
          <FeedbackOverlay type={game.feedback.type} onComplete={game.feedback.onComplete} />
        </div>
      </div>

      <PromotionDialog visible={!!game.promotion.pending} onSelect={game.promotion.onSelect} />
      <KomanekoCutIn
        message={game.solutionPlayback.cutInMessage}
        visible={game.solutionPlayback.isCutInVisible}
      />
      <ExplanationSheet
        visible={game.explanation.visible}
        explanation={game.explanation.text}
        onNext={game.explanation.onDismiss}
        isLastProblem={game.explanation.isLastProblem}
        progress={{ current: game.problem.index + 1, total: game.problem.total }}
        pieceType={game.explanation.pieceType}
        bottomInset={SCREEN.bottomInset}
      />

      {/* フッター（やり直し・ヒント・答えを見る） */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '8px 16px 12px',
          gap: 10,
        }}
      >
        <SecondaryButton
          label="やり直し"
          icon={<RetryIcon />}
          onPress={game.footer.onReset}
          disabled={game.footer.disabled}
          style={{ flex: 1 }}
        />
        <SecondaryButton
          label="ヒント"
          icon={<HintIcon />}
          onPress={game.footer.onHint}
          disabled={game.footer.disabled}
          style={{ flex: 1 }}
        />
        <TextButton
          label="答えを見る"
          onPress={game.footer.onSolution}
          disabled={game.footer.disabled}
        />
      </div>
    </>
  )
}

/**
 * 吹き出しの文字（17px・4行）。アプリは4行に入らないと文字を小さくして収める（最小 0.7 倍）。
 * 管理画面では文字数でおおよそ同じにする（1行はおよそ14文字）
 */
function fitMessageStyle(message: string) {
  const lines = Math.ceil(message.length / 14) + (message.match(/\n/g)?.length ?? 0)
  const scale = lines <= 4 ? 1 : Math.max(0.7, 4 / lines)
  return {
    fontSize: Math.round(17 * scale),
    fontWeight: 900,
    lineHeight: `${Math.round(26 * scale)}px`,
  }
}

/** レッスンを終えたときの画面（アプリの結果画面の代わり。記録はしない） */
export function LessonDoneScreen({
  correct,
  total,
  time,
  matchWon = false,
  hasNext,
  onRestart,
  onNextLesson,
  onClose,
}: {
  correct: number
  total: number
  time: string
  /** 対局のステップで目的を果たした（アプリの結果画面の「駒猫に勝った！」） */
  matchWon?: boolean
  hasNext: boolean
  onRestart: () => void
  onNextLesson: () => void
  onClose: () => void
}) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <div
      data-testid="lesson-done"
      style={{
        height: '100%',
        background: palette.cream,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: `${SCREEN.topInset}px 24px ${SCREEN.bottomInset + 16}px`,
        gap: 16,
        opacity: shown ? 1 : 0,
        transition: 'opacity 200ms',
      }}
    >
      <img src={peekImage} alt="" style={{ width: 120, height: 141, objectFit: 'contain' }} />
      <div style={{ fontSize: 26, fontWeight: 900, color: palette.ink }}>レッスン完了！</div>
      {matchWon && (
        <div
          data-testid="lesson-done-match-won"
          style={{
            background: palette.orangeSoft,
            color: palette.orangeText,
            fontSize: 14,
            fontWeight: 900,
            borderRadius: 999,
            padding: '5px 14px',
          }}
        >
          駒猫に勝った！
        </div>
      )}
      <div
        style={{
          width: '100%',
          background: palette.white,
          border: `1.5px solid ${palette.line}`,
          borderRadius: 22,
          padding: '16px 20px',
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 8,
          textAlign: 'center',
        }}
      >
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: palette.inkSub }}>正解</div>
          <div style={{ fontSize: 24, fontWeight: 900, color: palette.ink }}>
            {total > 0 ? `${correct} / ${total}` : '—'}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: palette.inkSub }}>時間</div>
          <div style={{ fontSize: 24, fontWeight: 900, color: palette.ink }}>{time}</div>
        </div>
      </div>
      <p style={{ fontSize: 12, fontWeight: 700, color: palette.inkSub, textAlign: 'center' }}>
        確かめ用なので、ハートは減らず、記録も残っていません。
        <br />
        正解は「ヒント・答えを見る・間違い」なしで解いた数（アプリと同じ数え方）。
      </p>
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {hasNext ? (
          <>
            <PrimaryButton label="次のレッスンへ" onPress={onNextLesson} />
            <SecondaryButton label="もう一度解く" onPress={onRestart} />
          </>
        ) : (
          <>
            <PrimaryButton label="もう一度解く" onPress={onRestart} />
            <SecondaryButton label="終了する" onPress={onClose} />
          </>
        )}
      </div>
    </div>
  )
}
