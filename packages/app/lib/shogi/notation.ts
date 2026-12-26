/**
 * 手の表記（「☗７六歩」など）
 */

import type { Move, Player } from './types'
import { PIECE_NAMES } from './types'

const FILE_LABELS = ['９', '８', '７', '６', '５', '４', '３', '２', '１']
const RANK_LABELS = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

/** 先手は ☗、後手は ☖ */
export function playerMark(player: Player): string {
  return player === 'sente' ? '☗' : '☖'
}

/** 手を日本語の表記にする（同・右・引などの区別はしない入門向けの簡易表記） */
export function formatMove(move: Move, player: Player): string {
  const square = `${FILE_LABELS[move.to.col]}${RANK_LABELS[move.to.row]}`
  const name = PIECE_NAMES[move.piece]
  if (move.type === 'drop') return `${playerMark(player)}${square}${name}打`
  return `${playerMark(player)}${square}${name}${move.promote ? '成' : ''}`
}
