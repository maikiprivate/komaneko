/**
 * 駒台コンポーネント（持ち駒表示）
 *
 * 盤の上下に置く1行の持ち駒表示。持ち駒の有無や種類の数に関わらず高さは一定にする
 * （高さが変わると盤が上下にずれるため）。種類が多くて入りきらないときは横にスクロールする。
 */

import { Text } from '@/components/ui/Text'
import { memo } from 'react'
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native'

import Colors from '@/constants/Colors'
import type { CapturedPieces, PieceType } from '../../lib/shogi/types'
import { HAND_PIECE_TYPES } from '../../lib/shogi/types'
import { Piece } from './Piece'

interface PieceStandProps {
  pieces: CapturedPieces
  isOpponent?: boolean
  pieceSize?: number
  label?: string
  width?: number
  /** 持ち駒タップ時のコールバック */
  onPiecePress?: (pieceType: PieceType) => void
  /** 選択中の駒 */
  selectedPiece?: PieceType | null
  /** ヒント表示中の駒 */
  hintPiece?: PieceType | null
}

/** 駒の上下の余白の合計（pieceWrapper の padding 4 ＋ 上下のすき間 4） */
const PIECE_STAND_PADDING = 8

/** 駒台の高さ。持ち駒がないときも駒1枚分を確保して、盤の位置を変えない */
export function getPieceStandHeight(pieceSize: number): number {
  return pieceSize + PIECE_STAND_PADDING
}

/** 持ち駒や選択が変わらなければ描き直さない（盤だけ変わる手が多いため） */
export const PieceStand = memo(function PieceStand({
  pieces,
  isOpponent = false,
  pieceSize = 32,
  label,
  width,
  onPiecePress,
  selectedPiece,
  hintPiece,
}: PieceStandProps) {
  // 相手は右から左へ（row-reverse）、自分は左から右へ（row）
  const piecesDirection = isOpponent ? 'row-reverse' : 'row'
  // 相手はラベル左、自分はラベル右
  const containerDirection = isOpponent ? 'row' : 'row-reverse'

  // タップ可能かどうか（相手の駒台はタップ不可）
  const isTappable = !isOpponent && !!onPiecePress

  const hasPieces = HAND_PIECE_TYPES.some((pieceType) => (pieces[pieceType] ?? 0) > 0)
  // 持ち駒がなくても高さは同じ（ラベルに「なし」と出すだけ）
  const standHeight = getPieceStandHeight(pieceSize)

  return (
    <View
      style={[
        styles.container,
        { flexDirection: containerDirection, height: standHeight },
        width ? { width } : undefined,
      ]}
    >
      {label && (
        <Text style={styles.label}>
          {label}の持ち駒{hasPieces ? '' : '  なし'}
        </Text>
      )}
      <ScrollView
        horizontal
        style={styles.piecesArea}
        contentContainerStyle={[styles.piecesContent, { flexDirection: piecesDirection }]}
        showsHorizontalScrollIndicator={false}
        scrollEnabled={hasPieces}
      >
        {HAND_PIECE_TYPES.map((pieceType) => {
          const count = pieces[pieceType] ?? 0
          if (count === 0) return null

          const isSelected = selectedPiece === pieceType
          const isHint = hintPiece === pieceType

          return (
            <TouchableOpacity
              key={pieceType}
              style={[
                styles.pieceWrapper,
                isHint && styles.hintPiece,
                isSelected && styles.selectedPiece,
              ]}
              onPress={() => isTappable && onPiecePress(pieceType)}
              disabled={!isTappable}
              testID={`hand-${isOpponent ? 'opponent' : 'mine'}-${pieceType}`}
              activeOpacity={isTappable ? 0.7 : 1}
            >
              <Piece type={pieceType} isOpponent={isOpponent} size={pieceSize} />
              {count > 1 && <Text style={styles.count}>{count}</Text>}
            </TouchableOpacity>
          )
        })}
      </ScrollView>
    </View>
  )
})

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    // height is set dynamically based on pieceSize
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.light.shogi.standText,
    marginHorizontal: 4,
  },
  piecesArea: {
    flex: 1,
    alignSelf: 'stretch',
  },
  piecesContent: {
    // 駒が少ないときも端（自分は左、相手は右）に寄せる
    flexGrow: 1,
    alignItems: 'center',
    // 枚数バッジ（右下にはみ出す）が切れないように
    paddingRight: 4,
  },
  pieceWrapper: {
    position: 'relative',
    marginHorizontal: 1,
    borderRadius: 4,
    padding: 2,
  },
  selectedPiece: {
    backgroundColor: Colors.light.shogi.selected,
  },
  hintPiece: {
    backgroundColor: Colors.palette.orangeMid,
  },
  count: {
    position: 'absolute',
    bottom: -2,
    right: -5,
    fontSize: 11,
    fontWeight: '900',
    color: Colors.light.shogi.countBadgeText,
    backgroundColor: Colors.light.shogi.countBadge,
    borderRadius: 7,
    minWidth: 14,
    textAlign: 'center',
    overflow: 'hidden',
  },
})
