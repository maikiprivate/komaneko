/**
 * 座学の「盤の図」
 *
 * 盤の一部（範囲）だけを大きく描き、マスの強調（濃い・淡いオレンジ）と矢印をのせる。
 * 押しても何も起きない図（読むためのもの）。位置の計算は lib/lesson/boardDiagram.ts。
 */

import type { BoardDiagram as BoardDiagramData } from '@komaneko/shared'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { G, Line, Polygon } from 'react-native-svg'

import { Raised } from '@/components/ui/Raised'
import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import { buildDiagramGrid, describeDiagram } from '@/lib/lesson/boardDiagram'

import { Piece } from './Piece'

const { palette } = Colors
const BOARD = Colors.light.shogi

const FRAME_RADIUS = 12
const FRAME_STEP = 4
const FRAME_PADDING = 5
const LABEL_SIZE = 18
/** 1マスの最大の既定値（狭い範囲でも大きくなりすぎないように） */
const MAX_CELL = 64

const TONE_COLORS = {
  strong: palette.orangeMid,
  soft: palette.orangeSoft,
} as const

interface BoardDiagramProps {
  diagram: BoardDiagramData
  /** 使える幅 */
  maxWidth: number
  /** 使える高さ（省略時は幅だけで決める） */
  maxHeight?: number
  /** 1マスの最大（省略時は 64） */
  maxCell?: number
}

export function BoardDiagram({
  diagram,
  maxWidth,
  maxHeight,
  maxCell = MAX_CELL,
}: BoardDiagramProps) {
  const grid = useMemo(() => buildDiagramGrid(diagram), [diagram])

  const chromeX = FRAME_PADDING * 2 + LABEL_SIZE
  const chromeY = FRAME_PADDING * 2 + LABEL_SIZE + FRAME_STEP
  const byWidth = (maxWidth - chromeX) / grid.cols
  const byHeight =
    maxHeight !== undefined ? (maxHeight - chromeY) / grid.rows : Number.POSITIVE_INFINITY
  const cell = Math.max(16, Math.floor(Math.min(byWidth, byHeight, maxCell)))
  const boardWidth = cell * grid.cols
  const boardHeight = cell * grid.rows

  const arrowWidth = Math.max(3, cell * 0.12)
  const headLength = Math.max(10, cell * 0.34)
  const headHalf = headLength * 0.6

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={describeDiagram(grid)}>
      <Raised
        step={FRAME_STEP}
        stepColor={BOARD.frameStep}
        borderRadius={FRAME_RADIUS}
        faceStyle={styles.frame}
      >
        {/* 筋（上） */}
        <View style={[styles.row, { height: LABEL_SIZE }]}>
          {grid.fileLabels.map((label) => (
            <Text key={label} style={[styles.label, { width: cell, lineHeight: LABEL_SIZE }]}>
              {label}
            </Text>
          ))}
          <View style={{ width: LABEL_SIZE }} />
        </View>

        <View style={styles.row}>
          <View style={{ width: boardWidth, height: boardHeight }}>
            {grid.cells.map((row) => (
              <View key={row[0]?.square} style={styles.row}>
                {row.map((c) => (
                  <View
                    key={c.square}
                    style={[
                      styles.cell,
                      { width: cell, height: cell },
                      c.tone && { backgroundColor: TONE_COLORS[c.tone] },
                    ]}
                  >
                    {c.piece && (
                      <Piece
                        type={c.piece.type}
                        isOpponent={c.piece.owner === 'gote'}
                        size={Math.round(cell * 0.86)}
                      />
                    )}
                  </View>
                ))}
              </View>
            ))}

            {grid.arrows.length > 0 && (
              <Svg
                width={boardWidth}
                height={boardHeight}
                style={StyleSheet.absoluteFill}
                pointerEvents="none"
              >
                {grid.arrows.map((arrow) => {
                  const x1 = (arrow.from.col + 0.5) * cell
                  const y1 = (arrow.from.row + 0.5) * cell
                  const x2 = (arrow.to.col + 0.5) * cell
                  const y2 = (arrow.to.row + 0.5) * cell
                  const length = Math.hypot(x2 - x1, y2 - y1) || 1
                  const ux = (x2 - x1) / length
                  const uy = (y2 - y1) / length
                  // 矢じりの先はマスの中心の少し手前。線は矢じりの根元まで
                  const tipX = x2 - ux * cell * 0.12
                  const tipY = y2 - uy * cell * 0.12
                  const baseX = tipX - ux * headLength
                  const baseY = tipY - uy * headLength
                  const head = [
                    `${tipX},${tipY}`,
                    `${baseX - uy * headHalf},${baseY + ux * headHalf}`,
                    `${baseX + uy * headHalf},${baseY - ux * headHalf}`,
                  ].join(' ')
                  return (
                    <G key={`${x1}-${y1}-${x2}-${y2}`}>
                      <Line
                        x1={x1}
                        y1={y1}
                        x2={baseX}
                        y2={baseY}
                        stroke={palette.orange}
                        strokeWidth={arrowWidth}
                        strokeLinecap="round"
                        opacity={0.9}
                      />
                      <Polygon points={head} fill={palette.orange} opacity={0.9} />
                    </G>
                  )
                })}
              </Svg>
            )}
          </View>

          {/* 段（右） */}
          <View>
            {grid.rankLabels.map((label) => (
              <Text
                key={label}
                style={[styles.label, { width: LABEL_SIZE, height: cell, lineHeight: cell }]}
              >
                {label}
              </Text>
            ))}
          </View>
        </View>
      </Raised>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: BOARD.frame,
    padding: FRAME_PADDING,
    paddingTop: 0,
  },
  row: {
    flexDirection: 'row',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: BOARD.mark,
    textAlign: 'center',
  },
  cell: {
    backgroundColor: BOARD.board,
    borderWidth: 0.5,
    borderColor: BOARD.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
