/**
 * 盤の大きさの計算
 *
 * 盤はふつう画面の幅いっぱい（左右 24 ずつ空ける）。ただし小さい画面では、
 * 盤・上下の駒台が下のボタンにぶつからないよう、盤を置く領域の高さに収まる大きさまで小さくする。
 */

/** 左右の余白の合計 */
const HORIZONTAL_MARGIN = 48
/** 盤の横幅のうちマス以外（枠の余白・段の数字） */
const BOARD_HORIZONTAL_OVERHEAD = 20
/** 盤の高さのうちマス以外（枠の段 5、上下の余白 2+6、筋の数字 12） */
export const BOARD_VERTICAL_OVERHEAD = 25
/** 盤と駒台のすき間（content の gap） */
const STAND_GAP = 4
/** これより小さいマスにはしない */
const MIN_CELL_SIZE = 24

/** マスの大きさから盤の高さを求める */
export function getBoardHeight(cellSize: number): number {
  return cellSize * 9 + BOARD_VERTICAL_OVERHEAD
}

interface BoardLayoutInput {
  windowWidth: number
  /** 盤と駒台を置く領域の高さ（測れていなければ null） */
  areaHeight: number | null
  /** 駒台1つの高さ */
  standHeight: number
  /** 同じ領域で、盤と駒台のほかに使う高さ */
  reservedHeight?: number
}

export interface BoardLayout {
  cellSize: number
  /** 駒台の幅（盤の横幅と同じ） */
  boardWidth: number
}

export function computeBoardLayout({
  windowWidth,
  areaHeight,
  standHeight,
  reservedHeight = 0,
}: BoardLayoutInput): BoardLayout {
  let cellSize = Math.floor((windowWidth - HORIZONTAL_MARGIN) / 9)
  if (areaHeight !== null) {
    const available =
      areaHeight - reservedHeight - standHeight * 2 - STAND_GAP * 2 - BOARD_VERTICAL_OVERHEAD
    cellSize = Math.min(cellSize, Math.floor(available / 9))
  }
  cellSize = Math.max(cellSize, MIN_CELL_SIZE)
  return { cellSize, boardWidth: cellSize * 9 + BOARD_HORIZONTAL_OVERHEAD }
}
