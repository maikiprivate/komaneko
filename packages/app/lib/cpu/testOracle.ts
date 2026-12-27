/**
 * テスト用の「駒のタダ取り」の判定（探索とは別の、単純な1手読み）
 *
 * CPU が駒をタダで取られる手を指していないかを、探索エンジンと独立に確かめるために使う
 * （chooseMove.test.ts）。アプリからは使わない。
 * 以前の CPU（559fe2b）の判定をそのまま移したもの。
 */

import {
  applyMove,
  getPossibleMoves,
  getPromotionOptions,
  promote,
  unpromote,
} from '../shogi/moveGenerator'
import { PIECE_VALUES } from '../shogi/pieceValue'
import { getAllLegalMoves, isCheck } from '../shogi/rules'
import type { Board, BoardState, Move, Piece, PieceType, Player, Position } from '../shogi/types'

interface ScoredMove {
  move: Move
  score: number
}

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

function opponentOf(player: Player): Player {
  return player === 'sente' ? 'gote' : 'sente'
}

/**
 * pos に by 側の駒が利いている駒の種類を返す
 * （pos に by 側以外の駒があるつもりで数える。自分の駒が乗っているマスの「ひも」も分かる）
 */
export function attackersOf(board: Board, pos: Position, by: Player): PieceType[] {
  const probe: Board = board.slice()
  probe[pos.row] = board[pos.row].slice()
  probe[pos.row][pos.col] = { type: 'fu', owner: opponentOf(by) }

  const attackers: PieceType[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = probe[row][col]
      if (!piece || piece.owner !== by) continue
      const targets = getPossibleMoves(probe, { row, col }, piece)
      if (targets.some((t) => t.row === pos.row && t.col === pos.col)) {
        attackers.push(piece.type)
      }
    }
  }
  return attackers
}

/** 取る駒の中でいちばん安いもの（取られたあと取り返されるときに失う駒） */
function cheapest(types: PieceType[]): PieceType | null {
  let best: PieceType | null = null
  for (const type of types) {
    if (type === 'ou') continue
    if (best === null || boardValue(type) < boardValue(best)) best = type
  }
  // 玉しか利いていなければ玉で取る（取り返されない前提で 0 点扱い）
  if (best === null && types.includes('ou')) return 'ou'
  return best
}

/**
 * 駒がいる pos を相手に取られたときの損（こちらから見て。0 以上）
 * 取り返せるなら、相手のいちばん安い駒と交換になったとみなす
 */
function hangingLoss(board: Board, pos: Position, piece: Piece): number {
  const enemy = opponentOf(piece.owner)
  const attackers = attackersOf(board, pos, enemy)
  if (attackers.length === 0) return 0
  const lost = captureSwing(piece.type)
  const defenders = attackersOf(board, pos, piece.owner)
  if (defenders.length === 0) return lost
  const attacker = cheapest(attackers)
  if (!attacker || attacker === 'ou') {
    // 玉では、ひものある駒は取れない
    return 0
  }
  return Math.max(0, lost - captureSwing(attacker))
}

/**
 * 手番の側（state.turn）が次の1手で得られるいちばん大きな得（0 以上）
 *
 * 駒を取る手と成る手を見る。取ったあと取り返されるなら、その分を引く。
 * 自玉が王手されている局面では合法手だけで数える。
 * 合法手がなければ（詰み） MATE_SCORE。
 */
export function bestReplyGain(state: BoardState): number {
  const side = state.turn
  const inCheck = isCheck(state.board, side)

  const candidates: ScoredMove[] = []
  const consider = (move: Move) => {
    if (move.type !== 'move') return
    const target = state.board[move.to.row][move.to.col]
    const piece = state.board[move.from.row][move.from.col]
    if (!piece) return
    const promoted = move.promote ? promote(piece.type) : piece.type
    let gain = boardValue(promoted) - boardValue(piece.type)
    if (target) gain += captureSwing(target.type)
    if (gain <= 0) return
    // 取ったあと（成ったあと）の駒が取り返されるか
    const after = applyMove(state, move)
    const loss = hangingLoss(after.board, move.to, { type: promoted, owner: side })
    const net = gain - loss
    if (net > 0) candidates.push({ move, score: net })
  }

  if (inCheck) {
    const legal = getAllLegalMoves(state, side)
    if (legal.length === 0) return MATE_SCORE
    for (const move of legal) consider(move)
    return candidates.reduce((max, c) => Math.max(max, c.score), 0)
  }

  // 王手されていなければ、盤上の駒の動きだけを見る（打つ手は駒得にならない）
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      if (!piece || piece.owner !== side) continue
      const from = { row, col }
      for (const to of getPossibleMoves(state.board, from, piece)) {
        for (const promoteOption of getPromotionOptions(piece.type, from, to, side)) {
          consider({ type: 'move', from, to, piece: piece.type, promote: promoteOption })
        }
      }
    }
  }

  // 得の大きい順に、自玉を王手にさらさない（合法な）手を探す
  candidates.sort((a, b) => b.score - a.score)
  for (const candidate of candidates) {
    const after = applyMove(state, candidate.move)
    if (!isCheck(after.board, side)) return candidate.score
  }
  return 0
}
