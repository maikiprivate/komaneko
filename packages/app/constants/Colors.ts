/**
 * 駒猫 カラーテーマ（2026-12 新デザイン）
 *
 * すべての色はここで一元管理。コンポーネントで直接色コードを書かない。
 * 使用例: const { colors, palette } = useTheme(); colors.text.primary / palette.orange
 *
 * 決まり（docs: design-spec「2. 色」）:
 * - 基本は12色（orange 〜 red）。それ以外は12色から作った補助の値
 * - 背景はすべての画面で cream
 * - 小さいオレンジの文字は orange ではなく orangeInk（コントラストのため）
 * - 緑は「正解・解いた」だけ。進捗バーはどの画面でもオレンジ
 * - 赤は体力のハート（と入力エラー）だけ
 */

// 基本パレット（変更時はここだけ修正）
const palette = {
  // ===== 12色 =====
  /** 主ボタンの地、進捗バー、選択中のタブアイコン、ストリークの炎 */
  orange: '#E8691E',
  /** 主ボタンの「下の段」 */
  orangeDeep: '#B84E10',
  /** 小さいオレンジ文字（ラベル・選択中のタブのラベル） */
  orangeInk: '#B4520F',
  /** 選択中のタブアイコンの下地、セクションの帯 */
  orangeSoft: '#FFE7D1',
  /** すべての画面の背景 */
  cream: '#FFF7EC',
  /** カード、タブバー、シート */
  white: '#FFFFFF',
  /** カードのふち、区切り線、未選択チップのふち */
  line: '#F0E0C8',
  /** 本文・見出し（こげ茶）、選択中チップの地 */
  ink: '#4A2E1F',
  /** 補足の文字、ラベル */
  inkSub: '#7D5D47',
  /** 盤のマス */
  board: '#F0CD92',
  /** 正解・解いた */
  green: '#3F9B4B',
  /** 体力のハート */
  red: '#E5534B',

  // ===== 補助（12色から作った値） =====
  /** 未選択のアイコン線・タブのラベル */
  inkMute: '#8E7462',
  /** 右向きの › など、目立たせないアイコン */
  inkFaint: '#B49680',
  /** カード・副ボタンの下の段 */
  cardStep: '#EBD5B5',
  /** 進捗バーの溝、セグメントの溝 */
  track: '#F5E8D6',
  /** オレンジの淡い地（アイコンの箱、挑戦中のタイル） */
  orangeTint: '#FFF0DC',
  /** レッスンの進捗バーの「いまの問題」 */
  orangeMid: '#F6B27E',
  /** セクションの帯の文字、挑戦中の文字 */
  orangeText: '#8A3D0A',
  /** まだ来ていない日の点線 */
  dashed: '#E8C9A6',
  /** ロック中の丸 */
  lockFill: '#F3E6D3',
  lockLine: '#E6D3B8',
  /** 緑の文字・薄い地・ふち */
  greenInk: '#2B6E34',
  greenSoft: '#E6F4E1',
  greenTint: '#EDF7E9',
  greenLine: '#BFE0B5',
  greenStep: '#3B8547',
  /** 暗幕（モーダル・カットインの後ろ） */
  scrim: 'rgba(74, 46, 31, 0.55)',
  /** 終局の演出の後ろ（盤をうっすら残す cream） */
  creamVeil: 'rgba(255, 247, 236, 0.95)',
  /** 正解シートの上向きの影の色 */
  shadow: '#4A2E1F',
  transparent: 'transparent',
} as const

/** 将棋盤・駒台の色 */
const shogi = {
  board: palette.board,
  frame: '#E2B577',
  frameStep: '#C1915A',
  line: '#A77B4A',
  /** 筋・段の数字と星 */
  mark: '#6E4A26',
  /** 選んだ駒のマス */
  selected: '#FFD49A',
  /** 動けるマス */
  movable: '#F6D9A4',
  /** 動けるマスの中央の点 */
  movableDot: palette.orange,
  /** 直前の手：元のマス */
  lastFrom: '#F6DDB0',
  /** 直前の手：動いた先のマス */
  lastTo: '#CFEBC4',
  /** 駒台（持ち駒の行）の文字 */
  standText: palette.inkSub,
  /** 持ち駒の枚数バッジ */
  countBadge: palette.ink,
  countBadgeText: palette.white,
  /** 駒の影 */
  pieceShadow: 'rgba(110, 74, 38, 0.35)',
} as const

// ライトモードテーマ（意味ごとの色）
const lightTheme = {
  text: {
    primary: palette.ink,
    secondary: palette.inkSub,
    inverse: palette.white,
    accent: palette.orangeInk,
  },
  background: {
    primary: palette.cream,
    secondary: palette.cream,
  },
  card: {
    background: palette.white,
    border: palette.line,
    step: palette.cardStep,
  },
  button: {
    primary: palette.orange,
    primaryStep: palette.orangeDeep,
    primaryText: palette.white,
    secondary: palette.white,
    secondaryText: palette.ink,
  },
  border: palette.line,
  tabBar: {
    background: palette.white,
    active: palette.orange,
    activeLabel: palette.orangeInk,
    activeBackground: palette.orangeSoft,
    inactive: palette.inkMute,
  },
  gamification: {
    heart: palette.red,
    streak: palette.orange,
    success: palette.green,
    error: palette.red,
  },
  shogi,
} as const

// ダークモードは今回のデザインの対象外（app.json は userInterfaceStyle: light）。
// 型と呼び出しを壊さないよう、同じ値を返す。
const darkTheme = lightTheme

const Colors = {
  palette,
  light: lightTheme,
  dark: darkTheme,
} as const

export default Colors

// 型定義
export type ThemeColors = typeof lightTheme
export type ColorScheme = 'light' | 'dark'
