/**
 * 詰将棋画面で、攻め方（プレイヤー）が指した手を判定する
 *
 * - 王手でない手は指せない（not_check）
 * - 歩を打って詰ませる手は打ち歩詰めの反則なので指せない（drop_pawn_mate）。正解にしない
 * - 詰んでいれば正解（mate）。そうでなければ続ける（continue）
 */

import { isCheck, isCheckmate } from '../shogi/rules'
import type { BoardState, PieceType, Player } from '../shogi/types'

export type PlayerMoveJudgement = 'not_check' | 'drop_pawn_mate' | 'mate' | 'continue'

/**
 * @param afterMove 攻め方が指したあとの盤面
 * @param defender 玉方
 * @param droppedPiece 持ち駒を打った手なら、その駒
 */
export function judgePlayerMove(
  afterMove: BoardState,
  defender: Player,
  droppedPiece?: PieceType,
): PlayerMoveJudgement {
  if (!isCheck(afterMove.board, defender)) return 'not_check'
  if (!isCheckmate(afterMove, defender)) return 'continue'
  return droppedPiece === 'fu' ? 'drop_pawn_mate' : 'mate'
}
