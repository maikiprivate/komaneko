/**
 * アプリ側（packages/app）の純粋なロジックを読み込むための橋渡し
 *
 * 詰将棋の問題を選ぶときは、アプリの詰将棋画面と同じルール（王手・詰み・玉方の応手）で確かめたい。
 * そのためアプリのコードをそのまま読み込む（packages/admin/scripts/lesson-autogen/appLogic.ts と同じやり方）。
 *
 * packages/app は "type": "module" ではないため、tsx（Node）から ESM として import すると
 * CommonJS 扱いになり、名前付き export が default の下に入る。Vitest では名前付きのまま読めるので、両方に対応させる。
 */

import * as positionNs from '../../../app/lib/cpu/engine/position'
import * as aiNs from '../../../app/lib/shogi/ai'
import * as moveGenNs from '../../../app/lib/shogi/moveGenerator'
import * as rulesNs from '../../../app/lib/shogi/rules'
import * as sfenNs from '../../../app/lib/shogi/sfen'
import * as defenseNs from '../../../app/lib/tsumeshogi/defense'
import * as judgeNs from '../../../app/lib/tsumeshogi/judge'
import * as solverNs from '../../../app/lib/tsumeshogi/mateSolver'

export type { BoardState, Move, PieceType, Player } from '../../../app/lib/shogi/types'

function unwrap<T extends object>(ns: T, key: string): T {
  return key in ns ? ns : (ns as unknown as { default: T }).default
}

const position = unwrap(positionNs, 'SearchPosition')
const ai = unwrap(aiNs, 'getBestEvasion')
const moveGen = unwrap(moveGenNs, 'makeMove')
const rules = unwrap(rulesNs, 'isCheckmate')
const sfen = unwrap(sfenNs, 'parseSfen')
const defense = unwrap(defenseNs, 'chooseDefense')
const judge = unwrap(judgeNs, 'judgePlayerMove')
const solver = unwrap(solverNs, 'MateSolver')

/** アプリの詰将棋ソルバー */
export const AppMateSolver = solver.MateSolver
export const SearchLimitError = solver.SearchLimitError
/** アプリの詰将棋画面で、玉方（相手）が指す手を選ぶ関数（ソルバーで最長の応手） */
export const appChooseDefense = defense.chooseDefense
/** アプリの詰将棋画面が、攻め方の手を判定する関数（王手か・打ち歩詰めか・詰みか） */
export const appJudgePlayerMove = judge.judgePlayerMove
/** 玉方の合法手を、アプリの優先順に並べる */
export const appSortEvasions = ai.sortEvasions

/** CPU 対局の探索用の局面（速い。指す・戻すで書き換える） */
export const SearchPosition = position.SearchPosition
export type SearchPosition = positionNs.SearchPosition
export const encodeMove = position.encodeMove
export const isDrop = position.isDrop
export const dropType = position.dropType
export const FU = position.FU
export const moveTo = position.moveTo
export const moveFrom = position.moveFrom

/** アプリが問題の SFEN を読むときのパーサー */
export const appParseSfen = sfen.parseSfen
/** アプリの詰将棋画面が「王手か」「詰みか」を決める関数 */
export const appIsCheck = rules.isCheck
export const appIsCheckmate = rules.isCheckmate
export const appGetAllLegalMoves = rules.getAllLegalMoves
/** 以前の玉方の応手（先を読まない優先順だけ） */
export const appGetBestEvasion = ai.getBestEvasion
/** アプリの盤面を1手進める関数 */
export const appMakeMove = moveGen.makeMove
export const appMakeDrop = moveGen.makeDrop
export const appApplyMove = moveGen.applyMove
