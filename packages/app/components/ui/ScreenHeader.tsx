/**
 * タブの画面のヘッダー
 *
 * 帯なし。クリームの背景に、左は見出し（ホームはロゴ）、右にバッジなど。
 * 上 14 / 下 6 / 左 20 / 右 16。安全域の上の余白はここで足す。
 */

import type { ReactNode } from 'react'
import { Image, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Text } from '@/components/ui/Text'
import Colors from '@/constants/Colors'
import { spacing, typography } from '@/constants/Theme'

const { palette } = Colors
const peekImage = require('@/assets/images/character/peek.png')

interface ScreenHeaderProps {
  /** 見出し。省略するとロゴ（駒猫） */
  title?: string
  /** 右側（バッジ・ボタン） */
  right?: ReactNode
  /** 上の安全域を足すか（既定 true） */
  withSafeArea?: boolean
}

export function ScreenHeader({ title, right, withSafeArea = true }: ScreenHeaderProps) {
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.header, withSafeArea && { paddingTop: insets.top + 14 }]}>
      {title ? (
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
      ) : (
        <Logo />
      )}
      <View style={styles.right}>{right}</View>
    </View>
  )
}

/** ロゴ: 中身 34px の丸（地 orangeSoft、ふち 2px orange）に peek.png ＋「駒猫」 */
export function Logo() {
  return (
    <View style={styles.logo} accessible accessibilityRole="header" accessibilityLabel="駒猫">
      <View style={styles.logoCircle}>
        <Image source={peekImage} style={styles.logoImage} resizeMode="cover" />
      </View>
      <Text style={styles.logoText}>駒猫</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
    paddingBottom: 6,
    paddingLeft: spacing.header,
    paddingRight: spacing.screen,
    minHeight: 64,
    backgroundColor: palette.cream,
  },
  title: {
    ...typography.title,
    color: palette.ink,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  logo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  // 案は中身 34px ＋ ふち 2px（CSS の content-box）なので、外寸は 38px
  logoCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: palette.orangeSoft,
    borderWidth: 2,
    borderColor: palette.orange,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  logoImage: {
    width: 34,
    height: 40,
  },
  logoText: {
    ...typography.title,
    letterSpacing: 1,
    color: palette.ink,
  },
})
