/**
 * 強制アップデートモーダル
 *
 * アプリが最小バージョン未満の場合に表示され、
 * ストアへの遷移を促す。閉じることはできない。
 */

import { useEffect, useState } from 'react'
import { Alert, Linking, Modal, Platform, StyleSheet, View } from 'react-native'

import { PrimaryButton, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius } from '@/constants/Theme'

import { isUpdateRequired, subscribeToUpdateStatus } from '../lib/version/updateStore'
import { getAppVersion } from '../lib/version/versionUtils'

// ストアURL（リリース時に実際のURLに変更）
const APP_STORE_URL = 'https://apps.apple.com/app/id000000000' // TODO: 実際のApp Store URLに変更
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.komaneko.app'

export function ForceUpdateModal() {
  const [visible, setVisible] = useState(isUpdateRequired())

  useEffect(() => {
    const unsubscribe = subscribeToUpdateStatus((required) => {
      setVisible(required)
    })
    return unsubscribe
  }, [])

  const handleUpdate = async () => {
    const storeUrl = Platform.OS === 'ios' ? APP_STORE_URL : PLAY_STORE_URL
    try {
      const supported = await Linking.canOpenURL(storeUrl)
      if (supported) {
        await Linking.openURL(storeUrl)
      } else {
        Alert.alert('エラー', 'ストアを開けませんでした。手動でアプリストアを確認してください。')
      }
    } catch {
      Alert.alert('エラー', 'ストアを開けませんでした。手動でアプリストアを確認してください。')
    }
  }

  if (!visible) return null

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        // Androidのバックボタンで閉じさせない
      }}
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          <Text style={styles.title}>アップデートが必要です</Text>
          <Text style={styles.message}>
            新しいバージョンが利用可能です。{'\n'}
            アプリを更新してください。
          </Text>
          <Text style={styles.version}>現在のバージョン: {getAppVersion()}</Text>
          <PrimaryButton label="ストアを開く" onPress={handleUpdate} style={styles.button} />
        </View>
      </View>
    </Modal>
  )
}

const { palette } = Colors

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
    maxWidth: 320,
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    color: palette.ink,
    marginBottom: 12,
  },
  message: {
    fontSize: 15,
    fontWeight: '500',
    color: palette.inkSub,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 8,
  },
  version: {
    fontSize: 12,
    fontWeight: '700',
    color: palette.inkMute,
    marginBottom: 20,
  },
  button: {
    width: '100%',
  },
})
