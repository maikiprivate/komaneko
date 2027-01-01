/**
 * 「駒塾を解いて確かめる」の重ねて出すもの（アプリの同じ名前の部品を DOM で描き直したもの）
 *
 * - FeedbackOverlay: 盤の上の ○×（1秒出して消え、消えたら onComplete）
 * - PromotionDialog: 「成りますか？」
 * - KomanekoCutIn: 答えを見るときの駒猫のカットイン
 * - ExplanationSheet: 正解のあとの下からのシート（正解！・ワンポイント・つぎの問題へ）
 *
 * 時間はアプリと同じ（○× 表示 200ms → 1000ms 後に 200ms で消える）。
 */

import { useEffect, useRef, useState } from 'react'

import peekImage from '../../../../../app/assets/images/character/peek.png'
import {
  type OnePointDiagram,
  buildOnePointDiagram,
} from '../../../../../app/lib/lesson/onePointDiagram'
import type { PieceType } from '../../../../../app/lib/shogi/types'
import { CheckIcon, PrimaryButton, SecondaryButton, palette, shogiColors } from './ui'

// =============================================================================
// ○×
// =============================================================================

export function FeedbackOverlay({
  type,
  onComplete,
}: {
  type: 'none' | 'correct' | 'incorrect'
  onComplete?: () => void
}) {
  const [phase, setPhase] = useState<'in' | 'shown' | 'out'>('in')
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    if (type === 'none') return
    setPhase('in')
    const frame = requestAnimationFrame(() => setPhase('shown'))
    const hide = setTimeout(() => setPhase('out'), 1000)
    const done = setTimeout(() => onCompleteRef.current?.(), 1200)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(hide)
      clearTimeout(done)
    }
  }, [type])

  if (type === 'none') return null
  return (
    <div
      data-testid="feedback"
      data-feedback={type}
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
        pointerEvents: 'none',
        opacity: phase === 'shown' ? 1 : 0,
        transition: 'opacity 200ms',
      }}
    >
      <span
        style={{
          fontSize: 280,
          fontWeight: 700,
          lineHeight: 1,
          color: type === 'correct' ? palette.green : palette.red,
          transform: phase === 'in' ? 'scale(0.5)' : 'scale(1)',
          transition: 'transform 320ms cubic-bezier(.34,1.56,.64,1)',
        }}
      >
        {type === 'correct' ? '○' : '×'}
      </span>
    </div>
  )
}

// =============================================================================
// 成り
// =============================================================================

export function PromotionDialog({
  visible,
  onSelect,
}: {
  visible: boolean
  onSelect: (promote: boolean) => void
}) {
  if (!visible) return null
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: palette.scrim,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 300,
      }}
    >
      <dialog
        open
        aria-label="成りますか？"
        style={{
          background: palette.white,
          border: `1.5px solid ${palette.line}`,
          borderRadius: 22,
          padding: 24,
          minWidth: 280,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 16,
          position: 'static',
          margin: 0,
          color: palette.ink,
        }}
      >
        <span style={{ fontSize: 18, fontWeight: 900, color: palette.ink }}>成りますか？</span>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, width: '100%' }}>
          <PrimaryButton
            label="成る"
            size="small"
            onPress={() => onSelect(true)}
            style={{ flex: 1 }}
          />
          <SecondaryButton label="不成" onPress={() => onSelect(false)} style={{ flex: 1 }} />
        </div>
      </dialog>
    </div>
  )
}

// =============================================================================
// 駒猫のカットイン
// =============================================================================

export function KomanekoCutIn({ message, visible }: { message: string; visible: boolean }) {
  // 消えていくあいだにメッセージが空にならないよう、最後のメッセージを残す
  const [shown, setShown] = useState(message)
  useEffect(() => {
    if (message) setShown(message)
  }, [message])

  return (
    <div
      aria-hidden={!visible}
      style={{
        position: 'absolute',
        inset: 0,
        background: palette.scrim,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 150,
        opacity: visible ? 1 : 0,
        transition: 'opacity 150ms',
        pointerEvents: visible ? 'auto' : 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '0 20px',
          maxWidth: '95%',
          transform: visible ? 'translateX(0) scale(1)' : 'translateX(-300px) scale(0.8)',
          transition: visible ? 'transform 420ms cubic-bezier(.34,1.4,.64,1)' : 'none',
        }}
      >
        <img
          src={peekImage}
          alt=""
          style={{
            width: 120,
            height: 120,
            objectFit: 'contain',
            marginRight: -20,
            zIndex: 1,
            position: 'relative',
          }}
        />
        <div
          style={{
            position: 'relative',
            flex: 1,
            background: palette.white,
            padding: '20px 24px 20px 36px',
            borderRadius: 24,
            border: `1.5px solid ${palette.line}`,
          }}
        >
          <span
            style={{
              position: 'absolute',
              left: -12,
              top: '50%',
              marginTop: -12,
              width: 0,
              height: 0,
              borderTop: '12px solid transparent',
              borderBottom: '12px solid transparent',
              borderRight: `16px solid ${palette.white}`,
            }}
          />
          <p
            style={{
              fontSize: 17,
              fontWeight: 700,
              lineHeight: '24px',
              textAlign: 'center',
              color: palette.ink,
            }}
          >
            {shown}
          </p>
        </div>
      </div>
    </div>
  )
}

// =============================================================================
// 正解のシート
// =============================================================================

interface ExplanationSheetProps {
  visible: boolean
  explanation: string
  onNext: () => void
  isLastProblem: boolean
  progress: { current: number; total: number }
  pieceType: PieceType | null
  /** 画面の下の余白（アプリの安全領域） */
  bottomInset: number
}

export function ExplanationSheet({
  visible,
  explanation,
  onNext,
  isLastProblem,
  progress,
  pieceType,
  bottomInset,
}: ExplanationSheetProps) {
  const [entered, setEntered] = useState(false)
  useEffect(() => {
    if (!visible) {
      setEntered(false)
      return
    }
    const frame = requestAnimationFrame(() => setEntered(true))
    return () => cancelAnimationFrame(frame)
  }, [visible])

  if (!visible) return null
  const diagram = pieceType ? buildOnePointDiagram(pieceType) : null

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        zIndex: 200,
      }}
    >
      <div
        data-testid="explanation-sheet"
        style={{
          background: palette.white,
          borderRadius: '28px 28px 0 0',
          boxShadow: '0 -6px 24px rgba(74, 46, 31, 0.14)',
          paddingBottom: bottomInset + 26,
          transform: entered ? 'translateY(0)' : 'translateY(400px)',
          transition: 'transform 380ms cubic-bezier(.22,1.2,.36,1)',
        }}
      >
        <div
          style={{
            position: 'relative',
            height: 76,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '0 20px',
            background: palette.greenSoft,
            borderRadius: '28px 28px 0 0',
          }}
        >
          <span
            style={{
              width: 42,
              height: 42,
              borderRadius: 21,
              background: palette.green,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CheckIcon size={24} strokeWidth={3.2} />
          </span>
          <div style={{ flex: 1 }}>
            <div
              style={{ fontSize: 26, fontWeight: 900, lineHeight: '32px', color: palette.greenInk }}
            >
              正解！
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: palette.greenInk }}>
              {progress.current} / {progress.total} クリア
            </div>
          </div>
          <img
            src={peekImage}
            alt=""
            style={{
              position: 'absolute',
              right: 20,
              bottom: 0,
              width: 92,
              height: 108,
              objectFit: 'contain',
            }}
          />
        </div>

        {explanation ? (
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: '16px 20px' }}>
            {diagram ? <OnePointBoard diagram={diagram} /> : null}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 13, fontWeight: 900, color: palette.orangeInk }}>
                駒猫のワンポイント
              </span>
              <p
                style={{
                  fontSize: 15,
                  fontWeight: 500,
                  lineHeight: '24px',
                  color: palette.ink,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {explanation}
              </p>
            </div>
          </div>
        ) : null}

        <div style={{ margin: '8px 16px 0' }}>
          <PrimaryButton label={isLastProblem ? '完了' : 'つぎの問題へ'} onPress={onNext} />
        </div>
      </div>
    </div>
  )
}

const DIAGRAM_CELL = 22

/** 3x3 の小さな図: 動けるマス・駒のマス・行けないマス（×） */
function OnePointBoard({ diagram }: { diagram: OnePointDiagram }) {
  return (
    <div
      style={{
        padding: 2,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        borderRadius: 10,
        background: shogiColors.frame,
        marginTop: 2,
      }}
    >
      {diagram.cells.map((row, r) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 3x3 の位置そのものがキー
        <div key={r} style={{ display: 'flex', gap: 2 }}>
          {row.map((cell, c) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: 3x3 の位置そのものがキー
              key={c}
              style={{
                width: DIAGRAM_CELL,
                height: DIAGRAM_CELL,
                borderRadius: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background:
                  cell === 'piece'
                    ? palette.white
                    : cell === 'movable'
                      ? shogiColors.selected
                      : palette.board,
              }}
            >
              {cell === 'piece' ? (
                <span style={{ fontSize: 12, fontWeight: 900, color: palette.ink }}>
                  {diagram.label}
                </span>
              ) : cell === 'blocked' ? (
                <span style={{ fontSize: 11, fontWeight: 700, color: palette.inkSub }}>×</span>
              ) : null}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
