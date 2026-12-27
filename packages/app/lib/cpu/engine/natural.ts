/**
 * 人間が考えそうな手か（弱い段の気まぐれで選ぶ候補を絞るため）
 *
 * 弱い段は最善手のほかに少し悪い手も選ぶが、何でも選ぶと「目的のない手」
 * （用もない玉の移動、飛車や金銀の横・後ろへのうろうろ、何も狙っていない駒打ち）が増える。
 * そこで、最善手以外の候補は次のような手に絞る。
 * - 王手、駒を取る手、成る手
 * - 当たっている駒を動かす手（逃げる）、王手されているときの手
 * - 玉と香以外の駒が前に出る手（香をただ上がる手は、序盤の端でよく出る目的のない手なので外す）
 * - 相手の駒の近く（2マス以内）か敵陣への駒打ち
 */

import {
  DROP_BASE,
  KY,
  OU,
  SENTE,
  type SearchPosition,
  colOf,
  inEnemyZone,
  moveFrom,
  movePromote,
  moveTo,
  rowOf,
} from './position'

export function isNaturalMove(pos: SearchPosition, m: number): boolean {
  const side = pos.side
  const from = moveFrom(m)
  const to = moveTo(m)
  if (pos.inCheck()) return true
  if (pos.givesDirectCheck(m)) return true
  if (from >= DROP_BASE) return inEnemyZone(to, side) || nearEnemy(pos, to)
  if (pos.board[to] !== 0 || movePromote(m)) return true
  if (pos.isAttacked(from, side ^ 1)) return true
  const type = pos.board[from] & 15
  if (type === OU || type === KY) return false
  return side === SENTE ? rowOf(to) < rowOf(from) : rowOf(to) > rowOf(from)
}

/** to から2マス以内に相手の駒があるか */
function nearEnemy(pos: SearchPosition, to: number): boolean {
  const enemyBit = pos.side === SENTE ? 16 : 0
  const r0 = rowOf(to)
  const c0 = colOf(to)
  for (let r = Math.max(0, r0 - 2); r <= Math.min(8, r0 + 2); r++) {
    for (let c = Math.max(0, c0 - 2); c <= Math.min(8, c0 + 2); c++) {
      const p = pos.board[r * 9 + c]
      if (p !== 0 && (p & 16) === enemyBit) return true
    }
  }
  return false
}
