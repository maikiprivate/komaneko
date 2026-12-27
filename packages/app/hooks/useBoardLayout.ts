/**
 * 盤の大きさを、画面の幅と「盤を置く領域」の高さから決めるフック
 *
 * 使い方: コメントとフッターのあいだを flex: 1 の View にして onAreaLayout を渡し、
 * その一番上に駒台・盤・駒台を置く。盤の位置は上にあるもの（ヘッダー・吹き出し）だけで決まる。
 *
 * 領域の高さは測るたびに更新する（ヘッダーが付いた直後などに高さが変わるため）。
 * ただし freeze が true のあいだは更新しない。対局の結果カードでフッターが高くなっても、
 * 盤の大きさを変えないため。
 */

import { useCallback, useState } from 'react'
import { type LayoutChangeEvent, useWindowDimensions } from 'react-native'

import { getPieceStandHeight } from '@/components/shogi/PieceStand'
import { type BoardLayout, computeBoardLayout } from '@/lib/shogi/boardLayout'

interface UseBoardLayoutOptions {
  /** 駒の大きさ（PieceStand の pieceSize） */
  pieceSize?: number
  /** 同じ領域で、盤と駒台のほかに使う高さ */
  reservedHeight?: number
  /** true のあいだは領域の高さを測り直さない */
  freeze?: boolean
}

export function useBoardLayout({
  pieceSize = 32,
  reservedHeight = 0,
  freeze = false,
}: UseBoardLayoutOptions = {}): BoardLayout & {
  onAreaLayout: (event: LayoutChangeEvent) => void
  /** 領域を測り終えたか（測る前は盤を隠して、大きさが変わるのを見せない） */
  isReady: boolean
} {
  const { width } = useWindowDimensions()
  const [areaHeight, setAreaHeight] = useState<number | null>(null)

  const onAreaLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const height = event.nativeEvent.layout.height
      setAreaHeight((prev) => (freeze && prev !== null ? prev : height))
    },
    [freeze],
  )

  const layout = computeBoardLayout({
    windowWidth: width,
    areaHeight,
    standHeight: getPieceStandHeight(pieceSize),
    reservedHeight,
  })
  return { ...layout, onAreaLayout, isReady: areaHeight !== null }
}
