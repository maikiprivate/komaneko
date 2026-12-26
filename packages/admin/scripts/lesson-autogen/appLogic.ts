/**
 * アプリ側（packages/app）の純粋なロジックを読み込むための橋渡し
 *
 * packages/app は "type": "module" ではないため、tsx（Node）から ESM として import すると
 * CommonJS 扱いになり、名前付き export が default の下に入る。
 * Vitest（Vite）では名前付きのまま読めるので、両方に対応させる。
 */

import * as judgeNs from '../../../app/lib/lesson/moveJudge'
import * as moveGenNs from '../../../app/lib/shogi/moveGenerator'

function unwrap<T extends object>(ns: T, key: string): T {
  return key in ns ? ns : (ns as unknown as { default: T }).default
}

const judge = unwrap(judgeNs, 'parseSfenMove')
const moveGen = unwrap(moveGenNs, 'getPossibleMoves')

/** アプリの moveTree パーサー（レッスン画面で使っているもの） */
export const parseSfenMove = judge.parseSfenMove
/** アプリの正誤判定（useLessonGame で使っているもの） */
export const movesMatch = judge.movesMatch
/** アプリの盤面で駒を選んだときに出る移動先 */
export const appGetPossibleMoves = moveGen.getPossibleMoves
/** アプリの盤面で持ち駒を選んだときに出る打てる先 */
export const appGetDropPositions = moveGen.getDropPositions
export const appGetPromotionOptions = moveGen.getPromotionOptions
/** アプリの盤面で手を指したときの盤面の更新（駒を取ると持ち駒に入る） */
export const appMakeMove = moveGen.makeMove
export const appMakeDrop = moveGen.makeDrop
