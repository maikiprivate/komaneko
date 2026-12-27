/**
 * レッスンの手の判定ロジック（純粋関数）
 *
 * - parseSfenMove: moveTree の SFEN 手文字列 → SequenceMove
 * - movesMatch: ユーザーの手と正解の手が一致するか
 *
 * React / Expo に依存しないため、Vitest や管理画面側のスクリプトからも利用できる。
 * 相対パスで import しているのは、他パッケージ（admin のスクリプト）から読み込むため。
 */

import type { SequenceMove } from '../../mocks/lessonData'
import { SFEN_TO_PIECE } from '../shogi/types'

/**
 * SFEN形式の手を SequenceMove 形式に変換
 *
 * 移動の例:
 *   "5e5d" → { type: 'move', from: {row: 4, col: 4}, to: {row: 3, col: 4} }
 *   "5c5b+" → { type: 'move', from: {row: 2, col: 4}, to: {row: 1, col: 4}, promote: true }
 *
 * 駒打ちの例:
 *   "P*5e" → { type: 'drop', to: {row: 4, col: 4}, piece: 'fu' }
 *   "G*3c" → { type: 'drop', to: {row: 2, col: 6}, piece: 'kin' }
 */
export function parseSfenMove(move: string): SequenceMove | null {
  if (!move || move.length < 4) return null

  // 駒打ち判定: "X*YZ" 形式 (例: "P*5e")
  if (move[1] === '*') {
    const pieceChar = move[0].toUpperCase()
    const pieceType = SFEN_TO_PIECE[pieceChar]
    if (!pieceType) return null

    const toCol = 9 - Number.parseInt(move[2], 10)
    const toRow = move.charCodeAt(3) - 'a'.charCodeAt(0)

    // 範囲チェック
    if (toCol < 0 || toCol > 8 || toRow < 0 || toRow > 8 || Number.isNaN(toCol)) {
      return null
    }

    return { type: 'drop', to: { row: toRow, col: toCol }, piece: pieceType }
  }

  // 通常移動: "XaYb" または "XaYb+" 形式
  const promote = move.endsWith('+')
  const cleanMove = promote ? move.slice(0, -1) : move

  // SFEN列: 1-9 (9が左端、1が右端) → col: 0-8 (0が右端相当)
  // SFEN行: a-i (aが上端) → row: 0-8
  const fromCol = 9 - Number.parseInt(cleanMove[0], 10)
  const fromRow = cleanMove.charCodeAt(1) - 'a'.charCodeAt(0)
  const toCol = 9 - Number.parseInt(cleanMove[2], 10)
  const toRow = cleanMove.charCodeAt(3) - 'a'.charCodeAt(0)

  // 範囲チェック（列・行ともに0-8の範囲内）
  if (
    Number.isNaN(fromCol) ||
    Number.isNaN(toCol) ||
    fromCol < 0 ||
    fromCol > 8 ||
    toCol < 0 ||
    toCol > 8 ||
    fromRow < 0 ||
    fromRow > 8 ||
    toRow < 0 ||
    toRow > 8
  ) {
    return null
  }

  return {
    type: 'move',
    from: { row: fromRow, col: fromCol },
    to: { row: toRow, col: toCol },
    ...(promote && { promote: true }),
  }
}

/**
 * 2つのSequenceMoveが一致するか判定
 */
export function movesMatch(a: SequenceMove, b: SequenceMove): boolean {
  if (a.type !== b.type) return false
  if (a.to.row !== b.to.row || a.to.col !== b.to.col) return false

  if (a.type === 'drop' && b.type === 'drop') {
    return a.piece === b.piece
  }

  if (a.type === 'move' && b.type === 'move') {
    if (!a.from || !b.from) return false
    if (a.from.row !== b.from.row || a.from.col !== b.from.col) return false
    // promote は undefined と false を同一視
    return (a.promote ?? false) === (b.promote ?? false)
  }

  return false
}
