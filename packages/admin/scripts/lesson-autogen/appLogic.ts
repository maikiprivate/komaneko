/**
 * アプリ側（packages/app）の純粋なロジックを読み込むための橋渡し
 *
 * packages/app は "type": "module" ではないため、tsx（Node）から ESM として import すると
 * CommonJS 扱いになり、名前付き export が default の下に入る。
 * Vitest（Vite）では名前付きのまま読めるので、両方に対応させる。
 */

import * as judgeNs from '../../../app/lib/lesson/moveJudge'
import * as moveGenNs from '../../../app/lib/shogi/moveGenerator'
import * as pieceValueNs from '../../../app/lib/shogi/pieceValue'
import * as rulesNs from '../../../app/lib/shogi/rules'
import * as sfenNs from '../../../app/lib/shogi/sfen'

export function unwrap<T extends object>(ns: T, key: string): T {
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

// 最小コースのテストで、アプリ側のルール（王手・詰み・合法手）を「生成とは別の実装」として使う

const rules = unwrap(rulesNs, 'getAllLegalMoves')
const sfen = unwrap(sfenNs, 'parseSfen')
const pieceValue = unwrap(pieceValueNs, 'PIECE_VALUES')

/** アプリのレッスン画面が問題の SFEN を読むときのパーサー */
export const appParseSfen = sfen.parseSfen
export const appGetAllLegalMoves = rules.getAllLegalMoves
export const appIsCheck = rules.isCheck
export const appIsCheckmate = rules.isCheckmate
export const appIsDropPawnMate = rules.isDropPawnMate
export const appPieceValues = pieceValue.PIECE_VALUES
