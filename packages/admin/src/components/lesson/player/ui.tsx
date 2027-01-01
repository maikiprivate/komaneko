/**
 * 「駒塾を解いて確かめる」の部品（アプリの components/ui を、管理画面の DOM で描き直したもの）
 *
 * 色・大きさはアプリの値（constants/Colors.ts・constants/Theme.ts・components/ui/*）に合わせる。
 * 色はアプリの Colors をそのまま読み込む。
 */

import type { CSSProperties, ReactNode } from 'react'
import { useState } from 'react'

import Colors from '../../../../../app/constants/Colors'

export const palette = Colors.palette
export const shogiColors = Colors.light.shogi

/** アプリの書体（Zen Maru Gothic。fonts.css で読み込む。なければヒラギノ丸ゴ） */
export const appFont =
  '"Zen Maru Gothic App", "Zen Maru Gothic", "Hiragino Maru Gothic ProN", "ヒラギノ丸ゴ ProN", sans-serif'

/** アプリの文字の段（constants/Theme.ts の typography） */
export const typography = {
  title: { fontWeight: 900, fontSize: 24, lineHeight: '30px' },
  button: { fontWeight: 900, fontSize: 19, letterSpacing: 1 },
  buttonSmall: { fontWeight: 900, fontSize: 16, letterSpacing: 1 },
  heading: { fontWeight: 900, fontSize: 16, lineHeight: '22px' },
  body: { fontWeight: 500, fontSize: 14, lineHeight: '22px' },
  label: { fontWeight: 700, fontSize: 12, lineHeight: '16px' },
} as const satisfies Record<string, CSSProperties>

// =============================================================================
// 下に段のある土台（components/ui/Raised）
// =============================================================================

interface RaisedProps {
  children: ReactNode
  stepColor: string
  step: number
  borderRadius: number
  faceStyle?: CSSProperties
  style?: CSSProperties
  pressed?: boolean
}

export function Raised({
  children,
  stepColor,
  step,
  borderRadius,
  faceStyle,
  style,
  pressed = false,
}: RaisedProps) {
  return (
    <div style={{ position: 'relative', paddingBottom: step, ...style }}>
      {step > 0 && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            top: step,
            borderRadius,
            background: stepColor,
            pointerEvents: 'none',
          }}
        />
      )}
      <div
        style={{
          position: 'relative',
          borderRadius,
          ...faceStyle,
          transform: pressed && step > 0 ? `translateY(${step}px)` : undefined,
        }}
      >
        {children}
      </div>
    </div>
  )
}

/** 押しているあいだ true（アプリの Pressable の pressed） */
function usePressed() {
  const [pressed, setPressed] = useState(false)
  return {
    pressed,
    handlers: {
      onPointerDown: () => setPressed(true),
      onPointerUp: () => setPressed(false),
      onPointerLeave: () => setPressed(false),
      onPointerCancel: () => setPressed(false),
    },
  }
}

// =============================================================================
// ボタン（components/ui/Button）
// =============================================================================

interface PrimaryButtonProps {
  label: string
  onPress?: () => void
  size?: 'large' | 'small'
  disabled?: boolean
  style?: CSSProperties
}

export function PrimaryButton({
  label,
  onPress,
  size = 'large',
  disabled = false,
  style,
}: PrimaryButtonProps) {
  const { pressed, handlers } = usePressed()
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled}
      {...handlers}
      style={{ display: 'block', width: '100%', ...style }}
    >
      <Raised
        step={5}
        stepColor={palette.orangeDeep}
        borderRadius={999}
        pressed={pressed && !disabled}
        style={disabled ? { opacity: 0.5 } : undefined}
        faceStyle={{
          height: size === 'large' ? 58 : 46,
          background: palette.orange,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          padding: '0 20px',
        }}
      >
        <span
          style={{
            ...(size === 'large' ? typography.button : typography.buttonSmall),
            color: palette.white,
            whiteSpace: 'nowrap',
          }}
        >
          {label}
        </span>
      </Raised>
    </button>
  )
}

interface SecondaryButtonProps {
  label: string
  onPress?: () => void
  icon?: ReactNode
  disabled?: boolean
  style?: CSSProperties
}

export function SecondaryButton({
  label,
  onPress,
  icon,
  disabled = false,
  style,
}: SecondaryButtonProps) {
  const { pressed, handlers } = usePressed()
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled}
      {...handlers}
      style={{ display: 'block', minWidth: 0, ...style }}
    >
      <Raised
        step={4}
        stepColor={palette.cardStep}
        borderRadius={999}
        pressed={pressed && !disabled}
        style={disabled ? { opacity: 0.5 } : undefined}
        faceStyle={{
          height: 52,
          background: palette.white,
          border: `2px solid ${palette.line}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          padding: '0 16px',
        }}
      >
        {icon}
        <span style={{ ...typography.heading, fontSize: 15, color: palette.ink }}>{label}</span>
      </Raised>
    </button>
  )
}

export function TextButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string
  onPress?: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled}
      style={{
        minHeight: 44,
        padding: '0 12px',
        fontSize: 14,
        fontWeight: 700,
        color: palette.inkSub,
        textDecoration: 'underline',
        opacity: disabled ? 0.5 : 1,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </button>
  )
}

// =============================================================================
// 吹き出し・進捗（components/ui/SpeechBubble・ProgressBar）
// =============================================================================

export function SpeechBubble({
  children,
  style,
  textStyle,
}: {
  children: ReactNode
  style?: CSSProperties
  textStyle?: CSSProperties
}) {
  return (
    <div
      style={{
        background: palette.white,
        border: `1.5px solid ${palette.line}`,
        borderRadius: '18px 18px 18px 4px',
        padding: '12px 16px',
        ...style,
      }}
    >
      <div
        style={{
          fontSize: 15,
          fontWeight: 700,
          lineHeight: '22px',
          color: palette.ink,
          whiteSpace: 'pre-wrap',
          ...textStyle,
        }}
      >
        {children}
      </div>
    </div>
  )
}

/** 区切った進捗バー（レッスンの上）。終わった区切りは orange、いまの区切りは半分まで orangeMid */
export function SegmentedProgress({ total, completed }: { total: number; completed: number }) {
  const count = Math.max(1, total)
  return (
    // biome-ignore lint/a11y/useFocusableInteractive: アプリと同じく読むだけの進捗バー（押せない）
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={count}
      aria-valuenow={Math.min(completed, count)}
      style={{ display: 'flex', gap: 6, flex: 1 }}
    >
      {Array.from({ length: count }).map((_, i) => {
        const ratio = i < completed ? 1 : i === completed ? 0.5 : 0
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: 区切りは位置だけで決まる
            key={i}
            style={{
              flex: 1,
              height: 12,
              borderRadius: 999,
              background: palette.track,
              overflow: 'hidden',
            }}
          >
            {ratio > 0 && (
              <div
                style={{
                  width: `${ratio * 100}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: i < completed ? palette.orange : palette.orangeMid,
                }}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

// =============================================================================
// アイコン（components/icons/AppIcons）
// =============================================================================

interface IconProps {
  size?: number
  color?: string
  strokeWidth?: number
}

function LineIcon({
  size,
  color,
  strokeWidth,
  children,
}: Required<IconProps> & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function CloseIcon({ size = 22, color = palette.inkMute, strokeWidth = 2.6 }: IconProps) {
  return (
    <LineIcon size={size} color={color} strokeWidth={strokeWidth}>
      <path d="M6 6l12 12M18 6L6 18" />
    </LineIcon>
  )
}

export function CheckIcon({ size = 16, color = palette.white, strokeWidth = 3 }: IconProps) {
  return (
    <LineIcon size={size} color={color} strokeWidth={strokeWidth}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </LineIcon>
  )
}

export function RetryIcon({ size = 18, color = palette.ink, strokeWidth = 2.4 }: IconProps) {
  return (
    <LineIcon size={size} color={color} strokeWidth={strokeWidth}>
      <path d="M4 12a8 8 0 1 0 2.4-5.7" />
      <path d="M4 4v5h5" />
    </LineIcon>
  )
}

export function HintIcon({ size = 18, color = palette.ink, strokeWidth = 2.2 }: IconProps) {
  return (
    <LineIcon size={size} color={color} strokeWidth={strokeWidth}>
      <path d="M9 18h6M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z" />
    </LineIcon>
  )
}

export function ReviewIcon({ size = 18, color = palette.ink, strokeWidth = 2.4 }: IconProps) {
  return (
    <LineIcon size={size} color={color} strokeWidth={strokeWidth}>
      <path d="M19.5 9.5A8 8 0 0 0 5.2 7.4" />
      <path d="M4.5 14.5a8 8 0 0 0 14.3 2.1" />
      <path d="M20 4.5v5h-5" />
      <path d="M4 19.5v-5h5" />
    </LineIcon>
  )
}

export function BookIcon({ size = 24, color = palette.inkMute, strokeWidth = 2.2 }: IconProps) {
  return (
    <LineIcon size={size} color={color} strokeWidth={strokeWidth}>
      <path d="M3 5.5h6a3 3 0 0 1 3 3V20a2.5 2.5 0 0 0-2.5-2.5H3zM21 5.5h-6a3 3 0 0 0-3 3V20a2.5 2.5 0 0 1 2.5-2.5H21z" />
    </LineIcon>
  )
}

export function HeartIcon({ size = 18, color = palette.red }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
      <path d="M12 21s-8-5-8-11.2A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8C20 16 12 21 12 21z" />
    </svg>
  )
}
