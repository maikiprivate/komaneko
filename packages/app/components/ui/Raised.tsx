/**
 * 「ぼかさない下の段」の影を付ける土台
 *
 * 同じ形の View を下に step px ずらして敷く（CSS の box-shadow: 0 Ypx 0 color の代わり）。
 * pressed のときは段を隠して、表の面を step px 沈める。
 */

import type { ReactNode } from 'react'
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'

interface RaisedProps {
  children: ReactNode
  /** 段の色 */
  stepColor: string
  /** 段の高さ（px） */
  step: number
  /** 角丸（表の面と段で同じ値） */
  borderRadius: number
  /** 表の面のスタイル（背景・ふち・余白など） */
  faceStyle?: StyleProp<ViewStyle>
  /** 外側のスタイル（margin・幅など） */
  style?: StyleProp<ViewStyle>
  pressed?: boolean
}

export function Raised({
  children,
  stepColor,
  step,
  borderRadius,
  faceStyle,
  style,
  pressed = false,
}: RaisedProps) {
  return (
    <View style={[{ paddingBottom: step }, style]}>
      {step > 0 && (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { top: step, borderRadius, backgroundColor: stepColor }]}
        />
      )}
      <View
        style={[
          { borderRadius },
          faceStyle,
          pressed && step > 0 && { transform: [{ translateY: step }] },
        ]}
      >
        {children}
      </View>
    </View>
  )
}
