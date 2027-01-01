/**
 * ログイン前の画面に出す、利用規約・プライバシーポリシーへのリンク
 *
 * - consent: 新規登録の画面用。「登録すると同意したことになる」旨を添える
 * - start: はじめの画面用（ログインせずに始める）。「はじめると同意したことになる」旨を添える
 * - plain: ログインの画面用。リンクだけを並べる
 */

import { StyleSheet, View } from 'react-native'

import { Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { PRIVACY_POLICY_URL, TERMS_URL } from '@/lib/legal/links'
import { openLegalPage } from '@/lib/legal/openLegalPage'

const { palette } = Colors

export function LegalLinks({ variant }: { variant: 'consent' | 'start' | 'plain' }) {
  const terms = (
    <Text
      style={styles.link}
      onPress={() => openLegalPage(TERMS_URL)}
      accessibilityRole="link"
      suppressHighlighting
    >
      利用規約
    </Text>
  )
  const privacy = (
    <Text
      style={styles.link}
      onPress={() => openLegalPage(PRIVACY_POLICY_URL)}
      accessibilityRole="link"
      suppressHighlighting
    >
      プライバシーポリシー
    </Text>
  )

  if (variant === 'consent' || variant === 'start') {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>
          {variant === 'start' ? 'はじめると' : '登録すると'}、{terms}と{privacy}
          に同意したことになります。
        </Text>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <Text style={styles.text}>
        {terms}
        {'　・　'}
        {privacy}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 8,
  },
  text: {
    fontSize: 12,
    lineHeight: 20,
    fontWeight: '500',
    color: palette.inkSub,
    textAlign: 'center',
  },
  link: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.orangeInk,
    textDecorationLine: 'underline',
  },
})
