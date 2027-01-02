/**
 * 「駒塾の中身」ページの色（アプリ packages/app/constants/colors.ts の値に合わせる）
 *
 * このページはアプリの見え方に近いプレビューなので、管理画面の slate ではなくアプリの色を使う。
 */

import type { LessonStepType } from '@komaneko/shared'

export const koma = {
  orange: '#E8691E',
  orangeDeep: '#B84E10',
  orangeInk: '#B4520F',
  orangeSoft: '#FFE7D1',
  orangeTint: '#FFF0DC',
  orangeMid: '#F6B27E',
  orangeText: '#8A3D0A',
  cream: '#FFF7EC',
  white: '#FFFFFF',
  line: '#F0E0C8',
  cardStep: '#EBD5B5',
  track: '#F5E8D6',
  ink: '#4A2E1F',
  inkSub: '#7D5D47',
  inkMute: '#8E7462',
  inkFaint: '#B49680',
  green: '#3F9B4B',
  greenInk: '#2B6E34',
  greenSoft: '#E6F4E1',
  red: '#E5534B',
} as const

/** 新しいものの印（くらべる相手にないレッスン・ステップ）。アプリの色とかぶらない青 */
export const newMark = {
  main: '#2F6FDE',
  soft: '#EEF4FF',
  ink: '#1D4FA8',
} as const

/** 盤（アプリの shogi の色） */
export const boardColors = {
  board: '#F0CD92',
  frame: '#E2B577',
  frameStep: '#C1915A',
  line: '#A77B4A',
  mark: '#6E4A26',
  strong: koma.orangeMid,
  soft: koma.orangeSoft,
  arrow: koma.orange,
} as const

/** 種類ごとのアクセント（印・番号・チップのふち） */
export const stepAccents: Record<
  LessonStepType,
  { label: string; main: string; soft: string; ink: string }
> = {
  slide: { label: '説明', main: koma.orange, soft: koma.orangeSoft, ink: koma.orangeText },
  quiz: { label: 'クイズ', main: '#8456CF', soft: '#EFE7FB', ink: '#5B3596' },
  move: { label: '指す問題', main: '#2E7DB8', soft: '#E2EFF8', ink: '#1D5682' },
  match: { label: '対局', main: '#3F9B4B', soft: '#E6F4E1', ink: '#2B6E34' },
}

/** 丸ゴシック（アプリの Zen Maru Gothic。なければ macOS のヒラギノ丸ゴ） */
export const roundedFont =
  '"Zen Maru Gothic", "Hiragino Maru Gothic ProN", "ヒラギノ丸ゴ ProN", "BIZ UDPGothic", "Hiragino Sans", sans-serif'
