/**
 * 将棋盤コンポーネント
 */

import { memo, useCallback, useRef } from 'react'
import { StyleSheet, View, TouchableOpacity } from 'react-native'
import { Text } from '@/components/ui/Text'

import { Raised } from '@/components/ui/Raised'
import Colors from '@/constants/Colors'
import {
  type CellHighlight,
  type MoveHighlight,
  getCellHighlight,
  toOriginalCoord,
} from '../../lib/shogi/boardCells'
import type { Board, Perspective, PieceType, Position } from '../../lib/shogi/types'
import {
  transformBoardForPerspective,
  getFileLabels,
  getRankLabels,
} from '../../lib/shogi/perspective'
import { Piece } from './Piece'

/** 将棋盤の色（constants/Colors.ts の shogi） */
const BOARD_COLORS = Colors.light.shogi

/** 盤の枠の角丸・下の段 */
const FRAME_RADIUS = 14
const FRAME_STEP = 5

interface ShogiBoardProps {
  board: Board
  perspective: Perspective
  cellSize?: number
  /** セルタップ時のコールバック（row, colは元の盤面座標） */
  onCellPress?: (row: number, col: number) => void
  /** 選択中のマス（元の盤面座標） */
  selectedPosition?: Position | null
  /** 移動可能なマス一覧（元の盤面座標） */
  possibleMoves?: Position[]
  /** 最後に指された手（ハイライト用） */
  lastMove?: MoveHighlight | null
  /** ヒントのハイライト */
  hintHighlight?: MoveHighlight | null
}

// 星の位置（罫線の交点）
// 将棋の座標: 3三、6三、3六、6六
// マスの右下角に配置（先手視点の場合）
const STAR_POSITIONS_SENTE = [
  { row: 2, col: 2 },  // 6三
  { row: 2, col: 5 },  // 3三
  { row: 5, col: 2 },  // 6六
  { row: 5, col: 5 },  // 3六
]

// 後手視点の場合（180度回転）
const STAR_POSITIONS_GOTE = [
  { row: 3, col: 3 },  // 6六 → 変換後
  { row: 3, col: 6 },  // 3六 → 変換後
  { row: 6, col: 3 },  // 6三 → 変換後
  { row: 6, col: 6 },  // 3三 → 変換後
]

function hasStarAtBottomRight(row: number, col: number, perspective: Perspective): boolean {
  const positions = perspective === 'sente' ? STAR_POSITIONS_SENTE : STAR_POSITIONS_GOTE
  return positions.some((pos) => pos.row === row && pos.col === col)
}

interface BoardCellProps extends CellHighlight {
  displayRow: number
  displayCol: number
  cellSize: number
  pieceType?: PieceType
  isOpponent: boolean
  star: boolean
  /** 表示の座標で呼ぶ（盤全体で同じ関数） */
  onPress: (displayRow: number, displayCol: number) => void
}

/**
 * 盤の1マス。props はすべて値なので、表示が変わったマスだけ描き直す
 * （1手指すたびに81マスと駒を全部描き直さない）
 */
const BoardCell = memo(function BoardCell({
  displayRow,
  displayCol,
  cellSize,
  pieceType,
  isOpponent,
  star,
  selected,
  possible,
  lastFrom,
  lastTo,
  hint,
  onPress,
}: BoardCellProps) {
  return (
    <TouchableOpacity
      style={[
        styles.cell,
        { width: cellSize, height: cellSize },
        lastFrom && styles.lastMoveFromCell,
        lastTo && styles.lastMoveToCell,
        hint && styles.hintCell,
        selected && styles.selectedCell,
        possible && styles.possibleCell,
      ]}
      onPress={() => onPress(displayRow, displayCol)}
      activeOpacity={0.7}
      // 表示の座標（左上が 0-0）。自動で画面を動かして確かめるときに使う
      testID={`board-cell-${displayRow}-${displayCol}`}
    >
      {possible && !pieceType && <View style={styles.possibleDot} />}
      {pieceType && <Piece type={pieceType} isOpponent={isOpponent} size={cellSize - 4} />}
      {star && <View style={styles.star} />}
    </TouchableOpacity>
  )
})

export function ShogiBoard({
  board,
  perspective,
  cellSize = 36,
  onCellPress,
  selectedPosition,
  possibleMoves,
  lastMove,
  hintHighlight,
}: ShogiBoardProps) {
  const labelSize = 12
  const transformedBoard = transformBoardForPerspective(board, perspective)
  const fileLabels = getFileLabels(perspective)
  const rankLabels = getRankLabels(perspective)
  const highlights = { selectedPosition, possibleMoves, lastMove, hintHighlight }

  // マスに渡す関数は描き直しても同じものにして、マスの memo を効かせる。
  // 呼ばれたときに最新の onCellPress と perspective を使う
  const latest = useRef({ onCellPress, perspective })
  latest.current = { onCellPress, perspective }
  const handleCellPress = useCallback((displayRow: number, displayCol: number) => {
    const { onCellPress: press, perspective: p } = latest.current
    if (!press) return
    const orig = toOriginalCoord(displayRow, displayCol, p)
    press(orig.row, orig.col)
  }, [])

  return (
    <Raised
      step={FRAME_STEP}
      stepColor={BOARD_COLORS.frameStep}
      borderRadius={FRAME_RADIUS}
      faceStyle={styles.board}
    >
      {/* 筋の番号（上部） */}
      <View style={[styles.row, { height: labelSize }]}>
        {fileLabels.map((label, index) => (
          <Text key={index} style={[styles.label, { width: cellSize, height: labelSize, lineHeight: labelSize }]}>
            {label}
          </Text>
        ))}
        <View style={{ width: labelSize }} />
      </View>

      {/* 盤面 + 段の番号 */}
      {transformedBoard.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((piece, colIndex) => (
            <BoardCell
              key={`${rowIndex}-${colIndex}`}
              displayRow={rowIndex}
              displayCol={colIndex}
              cellSize={cellSize}
              pieceType={piece?.type}
              isOpponent={!!piece && piece.owner !== perspective}
              star={hasStarAtBottomRight(rowIndex, colIndex, perspective)}
              onPress={handleCellPress}
              {...getCellHighlight(rowIndex, colIndex, perspective, highlights)}
            />
          ))}
          {/* 段の番号（右側） */}
          <Text style={[styles.label, styles.rankLabel, { width: labelSize, height: cellSize, lineHeight: cellSize }]}>
            {rankLabels[rowIndex]}
          </Text>
        </View>
      ))}
    </Raised>
  )
}

const styles = StyleSheet.create({
  board: {
    backgroundColor: BOARD_COLORS.frame,
    paddingTop: 2,
    paddingBottom: 6,
    paddingHorizontal: 6,
  },
  row: {
    flexDirection: 'row',
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    color: BOARD_COLORS.mark,
    textAlign: 'center',
  },
  rankLabel: {
    paddingLeft: 2,
  },
  cell: {
    backgroundColor: BOARD_COLORS.board,
    borderWidth: 0.5,
    borderColor: BOARD_COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedCell: {
    backgroundColor: BOARD_COLORS.selected,
  },
  possibleCell: {
    backgroundColor: BOARD_COLORS.movable,
  },
  possibleDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: BOARD_COLORS.movableDot,
    opacity: 0.6,
  },
  lastMoveFromCell: {
    backgroundColor: BOARD_COLORS.lastFrom,
  },
  lastMoveToCell: {
    backgroundColor: BOARD_COLORS.lastTo,
  },
  hintCell: {
    backgroundColor: Colors.palette.orangeMid,
  },
  star: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginBottom: -0.5,
    marginRight: -0.5,
    backgroundColor: BOARD_COLORS.mark,
    zIndex: 10,
  },
})
