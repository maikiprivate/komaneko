/**
 * 強制アップデートの画面
 *
 * - 最低より古い（required）: 閉じられない。駒猫・「新しいバージョンにしてにゃ」・ストアをひらく
 * - 推奨より古い（recommended）: 閉じられるお知らせ（1日1回まで。決めるのは useAppUpdateCheck）
 * ストアの URL は管理画面で入れる（なければ Android は Play、iPhone は「さがしてね」の文）。
 * 詳細 docs/designs/force-update.md
 */

import { Alert, Image, Linking, Modal, StyleSheet, View } from 'react-native'

import { PrimaryButton, Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius } from '@/constants/Theme'
import { resolveStoreUrl } from '@/lib/version/appUpdateState'
import { dismissRecommendUpdate, useAppUpdateView } from '@/lib/version/useAppUpdateCheck'
import { getInstalledAppVersion } from '@/lib/version/versionUtils'

const characterImage = require('@/assets/images/character/sitting.png')

const { palette } = Colors

async function openStore(url: string) {
  try {
    await Linking.openURL(url)
  } catch {
    Alert.alert('ストアをひらけませんでした', 'ストアのアプリで「駒猫」をさがしてください。')
  }
}

export function ForceUpdateModal() {
  const { status, policy, platform, recommendVisible } = useAppUpdateView()
  const required = status === 'required'
  const visible = required || (status === 'recommended' && recommendVisible)
  if (!visible || !platform) return null

  const storeUrl = resolveStoreUrl(platform, policy?.storeUrl)
  const message = policy?.message
  const currentVersion = getInstalledAppVersion()
  const targetVersion = required ? policy?.minVersion : policy?.recommendedVersion

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      // Android の戻るでは、閉じられない画面は閉じない
      onRequestClose={required ? () => {} : dismissRecommendUpdate}
    >
      <View
        style={styles.overlay}
        testID={required ? 'force-update-required' : 'force-update-recommended'}
      >
        <View style={styles.container}>
          <Image source={characterImage} style={styles.character} resizeMode="contain" />
          <Text style={styles.title}>
            {required ? '新しいバージョンにしてにゃ' : '新しいバージョンが出たにゃ'}
          </Text>
          <Text style={styles.body}>
            {required
              ? 'このバージョンは、もう使えなくなりました。ストアで駒猫を新しくしてから、また遊んでね。'
              : 'ストアで新しくすると、もっと楽しく遊べるよ。'}
          </Text>
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <Text style={styles.version}>
            いまのバージョン {currentVersion ?? '不明'}
            {targetVersion ? `（${required ? '必要' : 'おすすめ'}: ${targetVersion} 以上）` : ''}
          </Text>
          {storeUrl ? (
            <PrimaryButton
              label="ストアをひらく"
              onPress={() => openStore(storeUrl)}
              style={styles.button}
              accessibilityLabel="ストアをひらいて新しいバージョンにする"
            />
          ) : (
            <Text style={styles.hint}>App Store で「駒猫」をさがしてね。</Text>
          )}
          {required ? null : <TextButton label="あとで" onPress={dismissRecommendUpdate} />}
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: palette.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  container: {
    backgroundColor: palette.white,
    borderRadius: radius.card,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
    padding: 24,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    gap: 10,
  },
  character: {
    width: 104,
    height: 104,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    color: palette.ink,
    textAlign: 'center',
    lineHeight: 28,
  },
  body: {
    fontSize: 15,
    fontWeight: '500',
    color: palette.inkSub,
    lineHeight: 22,
    alignSelf: 'stretch',
  },
  message: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.orangeInk,
    lineHeight: 21,
    alignSelf: 'stretch',
  },
  version: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.inkMute,
    textAlign: 'center',
  },
  hint: {
    fontSize: 15,
    fontWeight: '700',
    color: palette.ink,
    textAlign: 'center',
    marginTop: 6,
  },
  button: {
    width: '100%',
    marginTop: 6,
  },
})
