/**
 * ボタン
 *
 * - PrimaryButton: オレンジの主ボタン。1画面に1つだけ
 * - SecondaryButton: 白地にふちの副ボタン
 * - TextButton: 下線の文字ボタン（「答えを見る」など）
 */

import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native'

import { ChevronIcon } from '@/components/icons/AppIcons'
import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import { borderWidth, radius, step, typography } from '@/constants/Theme'

import { Raised } from './Raised'

const { palette } = Colors

interface PrimaryButtonProps {
  label: string
  onPress?: () => void
  /** large: 高さ 58 / small: 高さ 46（カードの中） */
  size?: 'large' | 'small'
  /** 右に › を付ける */
  showChevron?: boolean
  disabled?: boolean
  loading?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
  testID?: string
}

export function PrimaryButton({
  label,
  onPress,
  size = 'large',
  showChevron = false,
  disabled = false,
  loading = false,
  style,
  accessibilityLabel,
  testID,
}: PrimaryButtonProps) {
  const height = size === 'large' ? 58 : 46
  const inactive = disabled || loading
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={style}
      testID={testID}
    >
      {({ pressed }) => (
        <Raised
          step={step.primary}
          stepColor={palette.orangeDeep}
          borderRadius={radius.pill}
          pressed={pressed}
          style={inactive && styles.inactive}
          faceStyle={[styles.primaryFace, { height }]}
        >
          {loading ? (
            <ActivityIndicator color={palette.white} />
          ) : (
            <>
              <Text
                style={[
                  size === 'large' ? typography.button : typography.buttonSmall,
                  styles.primaryText,
                ]}
                numberOfLines={1}
                // 幅の狭い画面（SE など）で長い文が「…」で切れないよう、少しだけ小さくして収める
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {label}
              </Text>
              {showChevron && (
                <ChevronIcon
                  color={palette.white}
                  strokeWidth={3}
                  size={size === 'large' ? 20 : 18}
                />
              )}
            </>
          )}
        </Raised>
      )}
    </Pressable>
  )
}

interface SecondaryButtonProps {
  label: string
  onPress?: () => void
  /** 左に置くアイコン（18px 程度） */
  icon?: ReactNode
  disabled?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
  testID?: string
}

export function SecondaryButton({
  label,
  onPress,
  icon,
  disabled = false,
  style,
  accessibilityLabel,
  testID,
}: SecondaryButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      style={style}
      testID={testID}
    >
      {({ pressed }) => (
        <Raised
          step={step.card}
          stepColor={palette.cardStep}
          borderRadius={radius.pill}
          pressed={pressed}
          style={disabled && styles.inactive}
          faceStyle={styles.secondaryFace}
        >
          {icon}
          <Text style={styles.secondaryText} numberOfLines={1}>
            {label}
          </Text>
        </Raised>
      )}
    </Pressable>
  )
}

interface TextButtonProps {
  label: string
  onPress?: () => void
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}

export function TextButton({ label, onPress, disabled = false, style }: TextButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      hitSlop={8}
      style={[styles.textButton, disabled && styles.inactive, style]}
    >
      <Text style={styles.textButtonLabel}>{label}</Text>
    </Pressable>
  )
}

/** 小さい丸いアイコンボタン（ヘッダーの × や 歯車）。44x44 の透明な押せる領域 */
export function IconButton({
  children,
  onPress,
  accessibilityLabel,
  style,
}: {
  children: ReactNode
  onPress?: () => void
  accessibilityLabel: string
  style?: StyleProp<ViewStyle>
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed, style]}
    >
      <View pointerEvents="none">{children}</View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  inactive: {
    opacity: 0.5,
  },
  primaryFace: {
    backgroundColor: palette.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  primaryText: {
    color: palette.white,
  },
  secondaryFace: {
    height: 52,
    backgroundColor: palette.white,
    borderWidth: borderWidth.button,
    borderColor: palette.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  secondaryText: {
    ...typography.heading,
    fontSize: 15,
    color: palette.ink,
  },
  textButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  textButtonLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.inkSub,
    textDecorationLine: 'underline',
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  iconButtonPressed: {
    opacity: 0.6,
  },
})
