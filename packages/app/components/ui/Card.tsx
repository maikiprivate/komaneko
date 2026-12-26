/**
 * カード: 地 白、ふち 1.5px line、角丸 22、下の段 4px（raised のとき）
 */

import type { ReactNode } from 'react'
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native'

import Colors from '@/constants/Colors'
import { borderWidth, radius as radii, step } from '@/constants/Theme'

import { Raised } from './Raised'

const { palette } = Colors

interface CardProps {
  children: ReactNode
  /** 下の段を付ける（目立たせるカード） */
  raised?: boolean
  /** 角丸（既定 22） */
  radius?: number
  /** 外側のスタイル（margin など） */
  style?: StyleProp<ViewStyle>
  /** 中のスタイル（余白など。既定は 16） */
  contentStyle?: StyleProp<ViewStyle>
  /** 渡すとカード全体が押せる */
  onPress?: () => void
  accessibilityLabel?: string
}

export function Card({
  children,
  raised = false,
  radius = radii.card,
  style,
  contentStyle,
  onPress,
  accessibilityLabel,
}: CardProps) {
  const face = [styles.face, { borderRadius: radius }, contentStyle]

  const render = (pressed: boolean) =>
    raised ? (
      <Raised
        step={step.card}
        stepColor={palette.cardStep}
        borderRadius={radius}
        pressed={pressed}
        faceStyle={face}
      >
        {children}
      </Raised>
    ) : (
      <View style={[face, pressed && styles.pressed]}>{children}</View>
    )

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={style}
      >
        {({ pressed }) => render(pressed)}
      </Pressable>
    )
  }
  return <View style={style}>{render(false)}</View>
}

const styles = StyleSheet.create({
  face: {
    backgroundColor: palette.white,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
    padding: 16,
  },
  pressed: {
    opacity: 0.85,
  },
})
