/**
 * 駒猫の吹き出し
 * 地 白、ふち 1.5px line、角丸 18 18 18 4（左下だけ小さく＝しっぽの代わり）、余白 12x16
 */

import type { ReactNode } from 'react'
import { type StyleProp, StyleSheet, type TextStyle, View, type ViewStyle } from 'react-native'

import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import { borderWidth } from '@/constants/Theme'

const { palette } = Colors

interface SpeechBubbleProps {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  textStyle?: StyleProp<TextStyle>
  /** 文字の最大行数。超えるときは文字を小さくして収める */
  maxLines?: number
}

export function SpeechBubble({ children, style, textStyle, maxLines }: SpeechBubbleProps) {
  return (
    <View style={[styles.bubble, style]}>
      {typeof children === 'string' ? (
        <Text
          style={[styles.text, textStyle]}
          numberOfLines={maxLines}
          adjustsFontSizeToFit={maxLines !== undefined}
          minimumFontScale={0.7}
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  bubble: {
    backgroundColor: palette.white,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomRightRadius: 18,
    borderBottomLeftRadius: 4,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  text: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 22,
    color: palette.ink,
  },
})
