/**
 * 盤のマスの表示状態（選択・移動先・最後の手・ヒント）を決める
 *
 * ShogiBoard はマスを1つずつ memo したコンポーネントにしていて、マスに渡すのは
 * ここで決めた真偽値だけにする。そうすると、1手指したときに描き直すのは
 * 表示が変わったマスだけになる。
 */

import type { Perspective, Position } from './types'

/** ハイライトに使う手（移動元は駒打ちのときない） */
export interface MoveHighlight {
  from?: Position
  to: Position
  /** ヒントで見る場所として光らせるマス（ヒントのときだけ） */
  area?: Position[]
}

export interface BoardHighlights {
  selectedPosition?: Position | null
  possibleMoves?: Position[]
  lastMove?: MoveHighlight | null
  hintHighlight?: MoveHighlight | null
}

export interface CellHighlight {
  selected: boolean
  possible: boolean
  lastFrom: boolean
  lastTo: boolean
  hint: boolean
}

/** 表示の座標から元の盤面の座標にする（後手視点は180度回す） */
export function toOriginalCoord(
  displayRow: number,
  displayCol: number,
  perspective: Perspective,
): Position {
  if (perspective === 'gote') {
    return { row: 8 - displayRow, col: 8 - displayCol }
  }
  return { row: displayRow, col: displayCol }
}

function samePosition(a: Position | null | undefined, b: Position): boolean {
  return !!a && a.row === b.row && a.col === b.col
}

/** 表示の座標のマスのハイライト */
export function getCellHighlight(
  displayRow: number,
  displayCol: number,
  perspective: Perspective,
  highlights: BoardHighlights,
): CellHighlight {
  const orig = toOriginalCoord(displayRow, displayCol, perspective)
  const { selectedPosition, possibleMoves = [], lastMove, hintHighlight } = highlights
  return {
    selected: samePosition(selectedPosition, orig),
    possible: possibleMoves.some((p) => samePosition(p, orig)),
    lastFrom: samePosition(lastMove?.from, orig),
    lastTo: samePosition(lastMove?.to, orig),
    hint:
      samePosition(hintHighlight?.from, orig) ||
      (hintHighlight?.area ?? []).some((p) => samePosition(p, orig)),
  }
}
