/**
 * 駒猫 文字・角丸・影・余白の決まり（2026-12 新デザイン）
 *
 * 色は constants/Colors.ts。ここは色以外のトークン。
 */

import type { TextStyle } from 'react-native'

/**
 * 書体: Zen Maru Gothic（500 / 700 / 900）
 * キーは app/_layout.tsx の useFonts に渡す名前と同じ。
 * カスタムフォントでは fontWeight ではなく fontFamily で太さを切り替える
 * （iOS で fontWeight を併用すると別の書体に置き換わることがあるため）。
 */
export const fontFamily = {
  medium: 'ZenMaruGothic_500Medium',
  bold: 'ZenMaruGothic_700Bold',
  black: 'ZenMaruGothic_900Black',
} as const

export type FontWeightName = keyof typeof fontFamily

/** fontWeight の値を、読み込んでいる3つの太さのどれかに寄せる */
export function fontFamilyForWeight(weight: TextStyle['fontWeight'] | undefined): string {
  switch (weight) {
    case '800':
    case '900':
    case 800:
    case 900:
    case 'heavy':
    case 'black':
      return fontFamily.black
    case '600':
    case '700':
    case 600:
    case 700:
    case 'bold':
    case 'semibold':
      return fontFamily.bold
    default:
      return fontFamily.medium
  }
}

/** 文字の6段階 */
export const typography = {
  /** ロゴ・大きな数字 */
  display: { fontFamily: fontFamily.black, fontSize: 32, lineHeight: 40 },
  /** 画面の見出し、カードの主題 */
  title: { fontFamily: fontFamily.black, fontSize: 24, lineHeight: 30 },
  /** 主ボタン */
  button: { fontFamily: fontFamily.black, fontSize: 19, letterSpacing: 1 },
  /** 小さいボタン */
  buttonSmall: { fontFamily: fontFamily.black, fontSize: 16, letterSpacing: 1 },
  /** カードの題、駒猫のセリフ */
  heading: { fontFamily: fontFamily.black, fontSize: 16, lineHeight: 22 },
  /** 本文・説明 */
  body: { fontFamily: fontFamily.medium, fontSize: 14, lineHeight: 22 },
  /** ラベル・補足・タブのラベル */
  label: { fontFamily: fontFamily.bold, fontSize: 12, lineHeight: 16 },
} as const satisfies Record<string, TextStyle>

/** 角丸は3つ（＋タイル 18、シートの上 28） */
export const radius = {
  /** 小さい箱・アイコンの地・行 */
  small: 12,
  /** タイル、吹き出し */
  tile: 18,
  /** カード */
  card: 22,
  /** シートの上の角 */
  sheet: 28,
  /** ボタン・チップ・バッジ・進捗バー */
  pill: 999,
} as const

/** 影は「ぼかさない下の段」の高さ */
export const step = {
  primary: 5,
  card: 4,
  tile: 3,
  segment: 2,
} as const

/** 余白（4 の倍数） */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  /** 画面の左右 */
  screen: 16,
  /** 見出し行の左右 */
  header: 20,
} as const

/** ふちの太さ */
export const borderWidth = {
  card: 1.5,
  button: 2,
} as const

/** 押せるものの最小の高さ */
export const MIN_TOUCH = 44
