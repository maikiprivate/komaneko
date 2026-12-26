/**
 * ウェルカム画面
 * - 未認証ユーザーに表示される最初の画面
 * - 新規登録とログインへの導線を提供
 */

import { router } from 'expo-router'
import { ImageBackground, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PrimaryButton, SecondaryButton } from '@/components/ui'
import Colors from '@/constants/Colors'

const { palette } = Colors

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets()

  const handleSignup = () => {
    router.push('/(auth)/signup')
  }

  const handleLogin = () => {
    router.push('/(auth)/login')
  }

  return (
    <ImageBackground
      source={require('../../assets/images/splash.png')}
      style={styles.background}
      resizeMode="cover"
    >
      <View style={[styles.buttonContainer, { paddingBottom: insets.bottom + 24 }]}>
        <PrimaryButton label="新規登録" onPress={handleSignup} />
        <SecondaryButton label="ログイン" onPress={handleLogin} />
      </View>
    </ImageBackground>
  )
}

const styles = StyleSheet.create({
  background: {
    flex: 1,
    backgroundColor: palette.cream,
  },
  buttonContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 24,
    gap: 12,
  },
})
