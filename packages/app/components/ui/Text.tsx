/**
 * アプリ共通の Text / TextInput
 *
 * react-native の Text の代わりに使う。
 * - 書体は Zen Maru Gothic。style の fontWeight を見て 500 / 700 / 900 の fontFamily に置き換える
 * - 色の指定がなければ本文の色（ink）
 */

import type { ComponentProps } from 'react'
import {
  Text as RNText,
  TextInput as RNTextInput,
  StyleSheet,
  type TextProps,
  type TextStyle,
} from 'react-native'

import Colors from '@/constants/Colors'
import { fontFamilyForWeight } from '@/constants/Theme'

function resolveFontStyle(style: TextProps['style']): TextStyle {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle
  const { fontWeight, fontFamily, ...rest } = flat
  return {
    color: Colors.palette.ink,
    ...rest,
    // 明示的に fontFamily が指定されていればそれを優先する
    fontFamily: fontFamily ?? fontFamilyForWeight(fontWeight),
  }
}

export function Text({ style, ...props }: ComponentProps<typeof RNText>) {
  return <RNText {...props} style={resolveFontStyle(style)} />
}

export function TextInput({
  style,
  placeholderTextColor,
  ...props
}: ComponentProps<typeof RNTextInput>) {
  return (
    <RNTextInput
      placeholderTextColor={placeholderTextColor ?? Colors.palette.inkFaint}
      {...props}
      style={resolveFontStyle(style)}
    />
  )
}
