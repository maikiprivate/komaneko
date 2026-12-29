/**
 * アプリ共通の線画アイコン（react-native-svg）
 *
 * タブ・バッジ・ヘッダーで使うアイコンを1つのセットにそろえる。
 * 線画は 24x24 の viewBox、線 2.2（タブ）を基本にする。
 */

import Svg, { Circle, Path, Rect } from 'react-native-svg'

import Colors from '@/constants/Colors'

interface IconProps {
  size?: number
  color?: string
  strokeWidth?: number
}

const { palette } = Colors

/** ストリークの炎（塗り） */
export function FlameIcon({ size = 18, color = palette.orange }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d="M12 2c1.2 4.2 6 5.6 6 11a6 6 0 0 1-12 0c0-2.6 1.3-4 2.6-5 0 2.2 1.1 3.4 2.4 3.4 0-3.6-1-6 1-9.4z" />
    </Svg>
  )
}

/** 体力のハート（塗り） */
export function HeartIcon({ size = 18, color = palette.red }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d="M12 21s-8-5-8-11.2A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8C20 16 12 21 12 21z" />
    </Svg>
  )
}

/** 設定（歯車） */
export function GearIcon({ size = 22, color = palette.inkSub, strokeWidth = 2 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <Circle cx="12" cy="12" r="3" />
    </Svg>
  )
}

/** タブ: ホーム（家） */
export function HomeIcon({ size = 24, color = palette.inkMute, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
    >
      <Path d="M3.5 10.5L12 4l8.5 6.5V20h-5.5v-5.5h-6V20H3.5z" />
    </Svg>
  )
}

/** タブ: 駒塾（開いた本） */
export function BookIcon({ size = 24, color = palette.inkMute, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
    >
      <Path d="M3 5.5h6a3 3 0 0 1 3 3V20a2.5 2.5 0 0 0-2.5-2.5H3zM21 5.5h-6a3 3 0 0 0-3 3V20a2.5 2.5 0 0 1 2.5-2.5H21z" />
    </Svg>
  )
}

/** タブ: 詰将棋（駒の形に「王」の線） */
export function ShogiPieceIcon({
  size = 24,
  color = palette.inkMute,
  strokeWidth = 2.2,
}: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <Path d="M12 3l6 2.6L20 20H4L6 5.6z" />
      <Path d="M9.5 11h5M12 9v6M9.5 15h5" />
    </Svg>
  )
}

type ChevronDirection = 'right' | 'left' | 'down'

const CHEVRON_PATHS: Record<ChevronDirection, string> = {
  right: 'M9 5l7 7-7 7',
  left: 'M15 5l-7 7 7 7',
  down: 'M5 9l7 7 7-7',
}

/** › ‹ ⌄ */
export function ChevronIcon({
  size = 20,
  color = palette.inkFaint,
  strokeWidth = 2.6,
  direction = 'right',
}: IconProps & { direction?: ChevronDirection }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d={CHEVRON_PATHS[direction]} />
    </Svg>
  )
}

/** × */
export function CloseIcon({ size = 22, color = palette.inkMute, strokeWidth = 2.6 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
    >
      <Path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  )
}

/** ✓ */
export function CheckIcon({ size = 16, color = palette.white, strokeWidth = 3 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M5 12.5l4.5 4.5L19 7.5" />
    </Svg>
  )
}

/** 鍵 */
export function LockIcon({ size = 14, color = palette.white, strokeWidth = 2.6 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Rect x="4" y="11" width="16" height="10" rx="2" />
      <Path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </Svg>
  )
}

/** 時計（かかった時間） */
export function ClockIcon({ size = 18, color = palette.orange, strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M12 7.5V12l3 2" />
    </Svg>
  )
}

/** ↺（やり直し） */
export function RetryIcon({ size = 18, color = palette.ink, strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M4 12a8 8 0 1 0 2.4-5.7" />
      <Path d="M4 4v5h5" />
    </Svg>
  )
}

/** ぐるっと回る矢印2本（おさらいのレッスン） */
export function ReviewIcon({ size = 18, color = palette.ink, strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M19.5 9.5A8 8 0 0 0 5.2 7.4" />
      <Path d="M4.5 14.5a8 8 0 0 0 14.3 2.1" />
      <Path d="M20 4.5v5h-5" />
      <Path d="M4 19.5v-5h5" />
    </Svg>
  )
}

/** 電球（ヒント） */
export function HintIcon({ size = 18, color = palette.ink, strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M9 18h6M10 21h4" />
      <Path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z" />
    </Svg>
  )
}
