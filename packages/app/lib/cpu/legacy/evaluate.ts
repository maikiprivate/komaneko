/**
 * 比較用: 以前の CPU（559fe2b「ねこと対局」を追加した時点）。アプリからは使わない
 * lib/cpu/strength.test.ts で、新しい段と勝率を比べるためだけに残している
 */

/**
 * CPU の局面評価（入門向けの最小限）
 *
 * 単位は「歩 = 100」。プラスなら指定した側が良い。
 * - 駒得: 盤上の駒（成駒は成ったあとの価値）と持ち駒（少し高め）
 * - 前進: 歩・銀・桂などが前に出ているほど少しだけ良い
 * - 王の安全: 玉の周りの金銀、玉の近くの相手の駒、玉が前に出すぎていないか
 */

import { unpromote } from '../../shogi/moveGenerator'
import { PIECE_VALUES } from '../../shogi/pieceValue'
import type { Board, BoardState, Piece, PieceType, Player, Position } from '../../shogi/types'
import { HAND_PIECE_TYPES } from '../../shogi/types'

/** 盤上の駒の価値（歩 = 100） */
export function boardValue(type: PieceType): number {
  return PIECE_VALUES[type] * 100
}

/** 持ち駒の価値（打てる自由があるので盤上より 1 割高い） */
export function handValue(type: PieceType): number {
  return PIECE_VALUES[type] * 110
}

/**
 * 駒を取ったときの損得の差（取った側から見て）
 * 相手は盤上の駒を失い、こちらは元の駒を持ち駒にする
 */
export function captureSwing(victim: PieceType): number {
  return boardValue(victim) + handValue(unpromote(victim))
}

/** 王の価値（評価に使う大きな数。詰みの点数と区別する） */
export const MATE_SCORE = 100000

/** 前に出ると少し良い駒 */
const ADVANCE_BONUS: Partial<Record<PieceType, number>> = {
  fu: 4,
  gin: 5,
  kei: 3,
}

/** 玉を守る駒 */
const GUARD_TYPES = new Set<PieceType>(['kin', 'gin', 'to', 'narikyo', 'narikei', 'narigin'])

const GUARD_BONUS = 25
const MAX_GUARDS = 3
const NEAR_ENEMY_PENALTY = 18
const KING_ADVANCE_PENALTY = 40

/** 自陣から何段前に出ているか（先手は九段目が 0） */
function ranksAdvanced(row: number, owner: Player): number {
  return owner === 'sente' ? 8 - row : row
}

function kingSafety(board: Board, king: Position, owner: Player): number {
  let guards = 0
  let nearEnemies = 0
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      if (dr === 0 && dc === 0) continue
      const r = king.row + dr
      const c = king.col + dc
      if (r < 0 || r > 8 || c < 0 || c > 8) continue
      const piece = board[r][c]
      if (!piece) continue
      const adjacent = Math.abs(dr) <= 1 && Math.abs(dc) <= 1
      if (piece.owner === owner) {
        if (adjacent && GUARD_TYPES.has(piece.type)) guards++
      } else if (piece.type !== 'ou') {
        nearEnemies++
      }
    }
  }
  // 玉は自陣（下3段）にいるほうが安全
  const advanced = Math.max(0, ranksAdvanced(king.row, owner) - 2)
  return (
    Math.min(guards, MAX_GUARDS) * GUARD_BONUS -
    nearEnemies * NEAR_ENEMY_PENALTY -
    advanced * KING_ADVANCE_PENALTY
  )
}

function pieceScore(piece: Piece, row: number): number {
  let score = boardValue(piece.type)
  const bonus = ADVANCE_BONUS[piece.type]
  if (bonus) {
    // 初期位置（歩は三段目、銀・桂は一段目）からの前進
    const start = piece.type === 'fu' ? 2 : 0
    score += Math.max(0, ranksAdvanced(row, piece.owner) - start) * bonus
  }
  return score
}

/**
 * 局面の評価（player から見た点数）
 */
export function evaluate(state: BoardState, player: Player): number {
  let sente = 0
  let senteKing: Position | null = null
  let goteKing: Position | null = null

  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      if (!piece) continue
      if (piece.type === 'ou') {
        if (piece.owner === 'sente') senteKing = { row, col }
        else goteKing = { row, col }
        continue
      }
      const s = pieceScore(piece, row)
      sente += piece.owner === 'sente' ? s : -s
    }
  }

  for (const type of HAND_PIECE_TYPES) {
    sente += (state.capturedPieces.sente[type] ?? 0) * handValue(type)
    sente -= (state.capturedPieces.gote[type] ?? 0) * handValue(type)
  }

  if (senteKing) sente += kingSafety(state.board, senteKing, 'sente')
  if (goteKing) sente -= kingSafety(state.board, goteKing, 'gote')

  return player === 'sente' ? sente : 0 - sente
}
