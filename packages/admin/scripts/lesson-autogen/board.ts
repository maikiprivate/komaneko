/**
 * 盤面ユーティリティ（生成スクリプト用）
 *
 * 駒の配置 → BoardState / SFEN、合法手の列挙、盤面図の文字列化など。
 * 将棋ロジックは管理画面の lib/shogi をそのまま使う（独自実装しない）。
 */

import { dropToSfenMove, positionToSfenMove } from '../../src/lib/lesson/moveTreeUtils'
import { getAllLegalMoves } from '../../src/lib/shogi/rules'
import { boardStateToSfen, createEmptyBoardState } from '../../src/lib/shogi/sfen'
import type {
  BoardState,
  CapturedPieces,
  Move,
  PieceType,
  Player,
  Position,
} from '../../src/lib/shogi/types'
import { PIECE_NAMES } from '../../src/lib/shogi/types'

/** 盤上に置く駒1つ */
export interface Placement {
  type: PieceType
  owner: Player
  pos: Position
}

/** 配置から盤面を作る（先手番） */
export function buildState(
  placements: Placement[],
  hand: CapturedPieces = {},
  goteHand: CapturedPieces = {},
): BoardState {
  const state = createEmptyBoardState()
  state.capturedPieces.sente = { ...hand }
  state.capturedPieces.gote = { ...goteHand }
  for (const p of placements) {
    if (state.board[p.pos.row][p.pos.col]) {
      throw new Error(`同じマスに2つ駒を置こうとした: ${squareName(p.pos)}`)
    }
    state.board[p.pos.row][p.pos.col] = { type: p.type, owner: p.owner }
  }
  state.turn = 'sente'
  return state
}

export function toSfen(state: BoardState): string {
  return boardStateToSfen(state)
}

/** Move → SFEN形式の手（"5e5d" / "G*5e"） */
export function moveToSfen(move: Move): string {
  if (move.type === 'drop') return dropToSfenMove(move.piece, move.to)
  return positionToSfenMove(move.from, move.to, move.promote)
}

/** 指定プレイヤーの合法手（Move と SFEN文字列の組） */
export function legalMoves(state: BoardState, player: Player): { move: Move; sfen: string }[] {
  return getAllLegalMoves(state, player).map((move) => ({ move, sfen: moveToSfen(move) }))
}

export function samePos(a: Position, b: Position): boolean {
  return a.row === b.row && a.col === b.col
}

/** 盤内か */
export function inBoard(pos: Position): boolean {
  return pos.row >= 0 && pos.row < 9 && pos.col >= 0 && pos.col < 9
}

const FILE_ZEN = ['９', '８', '７', '６', '５', '４', '３', '２', '１']
const RANK_KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

/** マスの日本語名（例: { row: 4, col: 4 } → "５五"） */
export function squareName(pos: Position): string {
  return `${FILE_ZEN[pos.col]}${RANK_KANJI[pos.row]}`
}

/** 行き場のない駒（先手の歩・香が1段目、桂が1〜2段目など）があるか */
export function hasDeadPiece(placements: Placement[]): boolean {
  return placements.some(({ type, owner, pos }) => {
    const rankFromFront = owner === 'sente' ? pos.row : 8 - pos.row
    if (type === 'fu' || type === 'kyo') return rankFromFront === 0
    if (type === 'kei') return rankFromFront <= 1
    return false
  })
}

/** 同じ筋に同じ持ち主の歩が2枚ある（二歩の局面）か */
export function hasDoublePawn(placements: Placement[]): boolean {
  const seen = new Set<string>()
  for (const { type, owner, pos } of placements) {
    if (type !== 'fu') continue
    const key = `${owner}:${pos.col}`
    if (seen.has(key)) return true
    seen.add(key)
  }
  return false
}

/** 盤面図で成駒を1文字で区別する（KIF と同じ略字） */
const BOARD_CHAR: Partial<Record<PieceType, string>> = {
  narikyo: '杏',
  narikei: '圭',
  narigin: '全',
}

/**
 * 盤面図（KIF風）を文字列で返す
 * marks に入れたマス（正解の移動先）は、空マスなら "◎"、駒があれば先頭を "*" にする（取る手）
 */
export function renderBoard(state: BoardState, marks: Position[] = []): string {
  const lines: string[] = []
  lines.push('  ９ ８ ７ ６ ５ ４ ３ ２ １')
  lines.push('+---------------------------+')
  for (let row = 0; row < 9; row++) {
    let line = '|'
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      const marked = marks.some((m) => m.row === row && m.col === col)
      if (!piece) {
        line += marked ? ' ◎' : ' ・'
      } else {
        const prefix = marked ? '*' : piece.owner === 'gote' ? 'v' : ' '
        line += `${prefix}${BOARD_CHAR[piece.type] ?? PIECE_NAMES[piece.type].slice(-1)}`
      }
    }
    line += `|${RANK_KANJI[row]}`
    lines.push(line)
  }
  lines.push('+---------------------------+')
  return lines.join('\n')
}
