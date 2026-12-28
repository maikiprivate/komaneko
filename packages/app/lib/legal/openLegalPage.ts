/**
 * プライバシーポリシー・利用規約をアプリ内のブラウザで開く
 */

import * as WebBrowser from 'expo-web-browser'
import { Alert } from 'react-native'

import Colors from '@/constants/Colors'

export async function openLegalPage(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url, {
      controlsColor: Colors.palette.orangeInk,
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    })
  } catch (error) {
    console.error('[openLegalPage] Failed to open:', error)
    Alert.alert(
      'エラー',
      'ページを開けませんでした。通信の状態を確かめて、もう一度お試しください。',
    )
  }
}
