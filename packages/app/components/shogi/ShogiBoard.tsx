/**
 * 将棋盤コンポーネント
 */

import { StyleSheet, View, TouchableOpacity } from 'react-native'
import { Text } from '@/components/ui/Text'

import { Raised } from '@/components/ui/Raised'
import Colors from '@/constants/Colors'
import type { Board, Perspective, Position } from '../../lib/shogi/types'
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

/** 最後に指された手（ハイライト用） */
interface LastMoveHighlight {
  from?: Position
  to: Position
}

/** ヒントのハイライト情報 */
interface HintHighlight {
  from?: Position
  to: Position
}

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
  lastMove?: LastMoveHighlight | null
  /** ヒントのハイライト */
  hintHighlight?: HintHighlight | null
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

export function ShogiBoard({
  board,
  perspective,
  cellSize = 36,
  onCellPress,
  selectedPosition,
  possibleMoves = [],
  lastMove,
  hintHighlight,
}: ShogiBoardProps) {
  const labelSize = 12
  const transformedBoard = transformBoardForPerspective(board, perspective)
  const fileLabels = getFileLabels(perspective)
  const rankLabels = getRankLabels(perspective)

  // 表示座標から元の盤面座標に変換
  const toOriginalCoord = (displayRow: number, displayCol: number): { row: number; col: number } => {
    if (perspective === 'gote') {
      return { row: 8 - displayRow, col: 8 - displayCol }
    }
    return { row: displayRow, col: displayCol }
  }

  // 元の盤面座標が選択中かどうか
  const isSelected = (displayRow: number, displayCol: number): boolean => {
    if (!selectedPosition) return false
    const orig = toOriginalCoord(displayRow, displayCol)
    return orig.row === selectedPosition.row && orig.col === selectedPosition.col
  }

  // 元の盤面座標が移動可能かどうか
  const isPossibleMove = (displayRow: number, displayCol: number): boolean => {
    const orig = toOriginalCoord(displayRow, displayCol)
    return possibleMoves.some((p) => p.row === orig.row && p.col === orig.col)
  }

  // 最後に指された手のハイライト（移動元）
  const isLastMoveFrom = (displayRow: number, displayCol: number): boolean => {
    if (!lastMove?.from) return false
    const orig = toOriginalCoord(displayRow, displayCol)
    return orig.row === lastMove.from.row && orig.col === lastMove.from.col
  }

  // 最後に指された手のハイライト（移動先）
  const isLastMoveTo = (displayRow: number, displayCol: number): boolean => {
    if (!lastMove) return false
    const orig = toOriginalCoord(displayRow, displayCol)
    return orig.row === lastMove.to.row && orig.col === lastMove.to.col
  }

  // ヒントのハイライト（動かす駒）
  const isHint = (displayRow: number, displayCol: number): boolean => {
    if (!hintHighlight?.from) return false
    const orig = toOriginalCoord(displayRow, displayCol)
    return orig.row === hintHighlight.from.row && orig.col === hintHighlight.from.col
  }

  const handleCellPress = (displayRow: number, displayCol: number) => {
    if (!onCellPress) return
    const orig = toOriginalCoord(displayRow, displayCol)
    onCellPress(orig.row, orig.col)
  }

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
          {row.map((piece, colIndex) => {
            const selected = isSelected(rowIndex, colIndex)
            const possible = isPossibleMove(rowIndex, colIndex)
            const lastFrom = isLastMoveFrom(rowIndex, colIndex)
            const lastTo = isLastMoveTo(rowIndex, colIndex)
            const hint = isHint(rowIndex, colIndex)

            return (
              <TouchableOpacity
                key={`${rowIndex}-${colIndex}`}
                style={[
                  styles.cell,
                  { width: cellSize, height: cellSize },
                  lastFrom && styles.lastMoveFromCell,
                  lastTo && styles.lastMoveToCell,
                  hint && styles.hintCell,
                  selected && styles.selectedCell,
                  possible && styles.possibleCell,
                ]}
                onPress={() => handleCellPress(rowIndex, colIndex)}
                activeOpacity={0.7}
              >
                {possible && !piece && <View style={styles.possibleDot} />}
                {piece && (
                  <Piece
                    type={piece.type}
                    isOpponent={piece.owner !== perspective}
                    size={cellSize - 4}
                  />
                )}
                {hasStarAtBottomRight(rowIndex, colIndex, perspective) && (
                  <View style={styles.star} />
                )}
              </TouchableOpacity>
            )
          })}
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
