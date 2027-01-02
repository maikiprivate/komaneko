/**
 * 「駒塾を解いて確かめる」の対局のステップ（アプリの components/lesson/MatchStep.tsx に合わせる）
 *
 * 動き（途中の局面から始める・駒猫の手のしぼり・目的の判定・ヒント・お手本・とばす）は、
 * アプリの useMatchGame をそのまま使う。ここは見た目だけ。
 */

import type { MatchStepContent } from '@komaneko/shared'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import peekImage from '../../../../../app/assets/images/character/peek.png'
import sittingImage from '../../../../../app/assets/images/character/sitting.png'
import { type MatchFinish, useMatchGame } from '../../../../../app/hooks/useMatchGame'
import {
  matchClearText,
  matchFailText,
  matchGoalText,
  matchNextHelp,
  matchProgressText,
  matchRules,
} from '../../../../../app/lib/lesson/match/text'
import { computeBoardLayout } from '../../../../../app/lib/shogi/boardLayout'
import { getPieceStandOrder } from '../../../../../app/lib/shogi/perspective'
import { DiagramBoard, PIECE_STAND_HEIGHT, PieceStand, PlayBoard } from './boards'
import { PromotionDialog } from './overlays'
import { PrimaryButton, RetryIcon, SecondaryButton, SpeechBubble, TextButton, palette } from './ui'

type Match = ReturnType<typeof useMatchGame>

interface MatchStepProps {
  sfen: string
  content: MatchStepContent
  label: string
  onFinish: (result: MatchFinish) => void
  screen: { width: number; height: number }
}

export function MatchStep({ sfen, content, label, onFinish, screen }: MatchStepProps) {
  const m = useMatchGame({ sfen, content, onFinish })
  if (m.phase === 'intro') return <MatchIntro m={m} sfen={sfen} label={label} screen={screen} />
  return <MatchBoard m={m} screen={screen} />
}

function Comment({
  message,
  image = peekImage,
  label,
}: { message: string; image?: string; label?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', padding: '0 16px', gap: 6 }}>
      <img src={image} alt="" style={{ width: 72, height: 85, objectFit: 'contain' }} />
      <div style={{ flex: 1, minWidth: 0, marginBottom: 8 }}>
        {label && (
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: palette.orangeInk,
              margin: '0 0 4px 4px',
            }}
          >
            {label}
          </div>
        )}
        <SpeechBubble textStyle={{ fontSize: 15, fontWeight: 900, lineHeight: '23px' }}>
          <span data-testid="match-message">{message}</span>
        </SpeechBubble>
      </div>
    </div>
  )
}

function MatchIntro({
  m,
  sfen,
  label,
  screen,
}: {
  m: Match
  sfen: string
  label: string
  screen: { width: number; height: number }
}) {
  const content = m.content
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, overflow: 'auto', paddingTop: 12 }}>
        <Comment message={content.intro} image={sittingImage} />
        <div
          style={{
            margin: '12px 16px',
            background: palette.white,
            border: `1.5px solid ${palette.line}`,
            borderBottomWidth: 5,
            borderRadius: 22,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: palette.orangeInk }}>{label}</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: palette.ink }}>{content.title}</div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: palette.orangeTint,
              borderRadius: 12,
              padding: '10px 12px',
            }}
          >
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: palette.white,
                background: palette.orange,
                borderRadius: 999,
                padding: '2px 8px',
              }}
            >
              目的
            </span>
            <span style={{ fontSize: 16, fontWeight: 900, color: palette.orangeText }}>
              {matchGoalText(content)}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div style={{ width: Math.min(150, screen.width * 0.38), flexShrink: 0 }}>
              <DiagramBoard
                diagram={{ sfen }}
                maxWidth={Math.min(150, screen.width * 0.38)}
                maxCell={20}
              />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {matchRules(sfen, content).map((rule) => (
                <div key={rule} style={{ display: 'flex', gap: 6 }}>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      background: palette.green,
                      marginTop: 7,
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontSize: 13,
                      lineHeight: '20px',
                      fontWeight: 500,
                      color: palette.ink,
                    }}
                  >
                    {rule}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div style={{ padding: '12px 16px' }}>
        <PrimaryButton label="対局をはじめる" onPress={m.start} />
      </div>
    </div>
  )
}

function MatchBoard({ m, screen }: { m: Match; screen: { width: number; height: number } }) {
  const content = m.content
  const side = content.playerSide
  const cpu = m.cpu
  const playing = m.phase === 'playing'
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
    windowWidth: screen.width,
    areaHeight,
    standHeight: PIECE_STAND_HEIGHT,
  })
  const { top, bottom } = getPieceStandOrder(
    m.board.state.capturedPieces.sente,
    m.board.state.capturedPieces.gote,
    side,
  )
  const [thinkingLong, setThinkingLong] = useState(false)
  useEffect(() => {
    if (!cpu.isCpuThinking) {
      setThinkingLong(false)
      return
    }
    const t = setTimeout(() => setThinkingLong(true), 400)
    return () => clearTimeout(t)
  }, [cpu.isCpuThinking])
  const progress = matchProgressText(content, m.status)
  const message =
    m.phase === 'solution'
      ? m.solution.done
        ? 'これがお手本にゃ。もう一度やってみるにゃ'
        : 'お手本を見せるにゃ。よく見るにゃ'
      : m.hint.visible
        ? m.hint.text
        : m.status.outcome === 'cleared'
          ? 'にゃにゃっ、やられたにゃ！'
          : m.status.outcome === 'failed'
            ? 'にゃふふ、駒猫の勝ちにゃ'
            : cpu.isInCheck && cpu.isPlayerTurn
              ? '王手にゃ！よけるにゃ'
              : thinkingLong
                ? '駒猫が考え中…'
                : cpu.game.moves.length === 0
                  ? content.intro
                  : 'さあ、あなたの番にゃ'
  const pill = {
    background: palette.white,
    border: `1.5px solid ${palette.line}`,
    borderRadius: 12,
    padding: '6px 10px',
  }

  return (
    <div
      style={{
        position: 'relative',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={{ display: 'flex', gap: 8, padding: '8px 16px 0' }}>
        <div style={{ ...pill, flex: 1 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: palette.inkMute }}>目的</div>
          <div style={{ fontSize: 14, fontWeight: 900, color: palette.ink }}>
            {matchGoalText(content)}
          </div>
          {progress && (
            <div style={{ fontSize: 12, fontWeight: 700, color: palette.orangeInk }}>
              {progress}
            </div>
          )}
        </div>
        <div style={{ ...pill, minWidth: 84, textAlign: 'center' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: palette.inkMute }}>
            {m.phase === 'solution' ? 'お手本' : '残り'}
          </div>
          <div
            data-testid="match-moves-left"
            style={{ fontSize: 18, fontWeight: 900, color: palette.orangeInk }}
          >
            {m.phase === 'solution'
              ? `${m.solution.index} / ${m.solution.total}`
              : `${m.status.movesLeft}手`}
          </div>
        </div>
      </div>
      <div style={{ paddingTop: 6 }}>
        <Comment message={message} label={m.hint.visible ? 'ヒント' : undefined} />
      </div>
      <div ref={areaRef} style={{ flex: 1, minHeight: 0 }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 4,
            opacity: areaHeight === null ? 0 : 1,
          }}
        >
          <PieceStand pieces={top.pieces} isOpponent label="駒猫" width={boardWidth} />
          <PlayBoard
            board={m.board.state.board}
            perspective={side}
            cellSize={cellSize}
            onCellPress={playing ? cpu.handleCellPress : undefined}
            selectedPosition={playing ? cpu.selectedPosition : null}
            possibleMoves={playing ? cpu.possibleMoves : []}
            lastMove={m.board.lastMove}
            hintHighlight={
              m.hint.visible && m.hint.squares.length > 0 && playing
                ? { to: m.hint.squares[0], area: m.hint.squares }
                : null
            }
          />
          <PieceStand
            pieces={bottom.pieces}
            label={side === 'sente' ? 'あなた（先手）' : 'あなた（後手）'}
            width={boardWidth}
            onPiecePress={playing ? cpu.handleCapturedPress : undefined}
            selectedPiece={playing ? cpu.selectedCaptured : null}
          />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '8px 16px 12px' }}>
        {m.phase === 'solution' ? (
          <PrimaryButton
            label={m.solution.done ? '結果にもどる' : 'とちゅうでもどる'}
            onPress={m.solution.close}
            style={{ flex: 1 }}
          />
        ) : (
          <>
            <SecondaryButton
              label="待った"
              icon={<RetryIcon />}
              onPress={cpu.undo}
              disabled={!cpu.canUndo}
              style={{ flex: 1 }}
            />
            <SecondaryButton
              label="ヒント"
              onPress={m.hint.show}
              disabled={!m.hint.canShow || m.hint.visible}
              style={{ flex: 1 }}
            />
            <SecondaryButton label="やり直す" onPress={m.start} style={{ flex: 1 }} />
          </>
        )}
      </div>
      <PromotionDialog visible={!!cpu.pendingPromotion} onSelect={cpu.handlePromotionSelect} />
      {m.phase === 'result' && <MatchResult m={m} />}
    </div>
  )
}

function MatchResult({ m }: { m: Match }) {
  const cleared = m.status.outcome === 'cleared'
  const help = matchNextHelp(m.fails)
  const box = {
    background: palette.cream,
    borderRadius: 12,
    padding: 12,
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 4,
  }
  return (
    <div
      data-testid={cleared ? 'match-cleared' : 'match-failed'}
      style={{
        position: 'absolute',
        inset: 0,
        background: 'rgba(74, 46, 31, 0.55)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        padding: 16,
      }}
    >
      <div
        style={{
          background: palette.white,
          borderRadius: 22,
          border: `1.5px solid ${palette.line}`,
          borderBottomWidth: 5,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          marginBottom: 12,
        }}
      >
        <div
          style={{
            fontSize: 28,
            fontWeight: 900,
            textAlign: 'center',
            color: cleared ? palette.orange : palette.orangeText,
          }}
        >
          {cleared ? '目的たっせい！' : 'あと一歩にゃ'}
        </div>
        <div style={{ fontSize: 14, fontWeight: 500, textAlign: 'center', color: palette.inkSub }}>
          {cleared
            ? matchClearText(m.status, m.fails + 1)
            : matchFailText(m.status.reason, m.content.maxMoves)}
        </div>
        {cleared && m.content.review && (
          <div style={box}>
            <div style={{ fontSize: 12, fontWeight: 700, color: palette.orangeInk }}>
              ふりかえり
            </div>
            <div style={{ fontSize: 14, fontWeight: 500, color: palette.ink, lineHeight: '22px' }}>
              {m.content.review}
            </div>
          </div>
        )}
        {!cleared && (
          <div style={box}>
            <div style={{ fontSize: 12, fontWeight: 700, color: palette.orangeInk }}>ヒント</div>
            <div style={{ fontSize: 14, fontWeight: 500, color: palette.ink, lineHeight: '22px' }}>
              {m.content.hint.text}
            </div>
            {help && (
              <div style={{ fontSize: 12, fontWeight: 700, color: palette.inkSub }}>{help}</div>
            )}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {cleared ? (
            <PrimaryButton label="つづける" onPress={m.proceed} />
          ) : (
            <>
              <PrimaryButton
                label="もう一度たいきょく"
                onPress={() => {
                  m.start()
                  m.hint.show()
                }}
              />
              {m.solution.canWatch && (
                <SecondaryButton
                  label="お手本を見る（合格にはならない）"
                  onPress={m.solution.watch}
                />
              )}
              {m.canSkip && <TextButton label="とばして先へ進む" onPress={m.skip} />}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
