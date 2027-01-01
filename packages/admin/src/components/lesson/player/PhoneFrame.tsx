/**
 * スマホの枠（iPhone 15 の大きさ 393×852。上の島・時刻、下のホームバー）
 *
 * 画面が低いときは枠ごと縮める（中の大きさ・盤の計算は 393×852 のまま）。
 */

import { type ReactNode, useEffect, useState } from 'react'

import './fonts.css'
import { SCREEN } from './LessonScreen'
import { appFont, palette } from './ui'

const BEZEL = 12
const FRAME_RADIUS = 56

/** 枠の縮め方（ウィンドウの高さ − 上の見出しなど） */
function useFitScale(reserved: number) {
  const compute = () =>
    Math.min(1, Math.max(0.55, (window.innerHeight - reserved) / (SCREEN.height + BEZEL * 2)))
  const [scale, setScale] = useState(compute)
  // biome-ignore lint/correctness/useExhaustiveDependencies: ウィンドウの大きさが変わったときだけ計算し直す
  useEffect(() => {
    const onResize = () => setScale(compute())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return scale
}

export function PhoneFrame({
  children,
  reserved = 120,
}: { children: ReactNode; reserved?: number }) {
  const scale = useFitScale(reserved)
  const outerW = SCREEN.width + BEZEL * 2
  const outerH = SCREEN.height + BEZEL * 2
  return (
    <div style={{ width: outerW * scale, height: outerH * scale, flexShrink: 0 }}>
      <div
        style={{
          width: outerW,
          height: outerH,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          padding: BEZEL,
          borderRadius: FRAME_RADIUS + BEZEL,
          background: '#1d1a18',
          boxShadow: '0 20px 50px rgba(74, 46, 31, 0.28), inset 0 0 0 2px #3a3330',
        }}
      >
        <div
          data-testid="phone-screen"
          style={{
            position: 'relative',
            width: SCREEN.width,
            height: SCREEN.height,
            borderRadius: FRAME_RADIUS,
            overflow: 'hidden',
            background: palette.cream,
            fontFamily: appFont,
            color: palette.ink,
            // アプリの画面なので、管理画面の文字の選択・タップの色は出さない
            userSelect: 'none',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          {children}
          {/* 上の島と時刻 */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: SCREEN.topInset,
              pointerEvents: 'none',
              zIndex: 400,
            }}
          >
            <span
              style={{
                position: 'absolute',
                left: 44,
                top: 18,
                fontSize: 16,
                fontWeight: 700,
                fontFamily: '-apple-system, "Helvetica Neue", sans-serif',
                color: palette.ink,
              }}
            >
              9:41
            </span>
            <span
              style={{
                position: 'absolute',
                left: '50%',
                top: 11,
                width: 124,
                height: 36,
                marginLeft: -62,
                borderRadius: 18,
                background: '#000',
              }}
            />
          </div>
          {/* ホームバー */}
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 8,
              width: 136,
              height: 5,
              marginLeft: -68,
              borderRadius: 3,
              background: palette.ink,
              opacity: 0.85,
              pointerEvents: 'none',
              zIndex: 400,
            }}
          />
        </div>
      </div>
    </div>
  )
}
