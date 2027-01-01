/**
 * ウェルカム画面
 * - 未認証ユーザーに表示される最初の画面
 * - 「新規登録してはじめる」を主に、「ログインせずに始める」（ゲスト）・ログインへの導線を提供
 * - ゲストはここに来ない（ホームへ戻す）
 */

import { Redirect, router } from 'expo-router'
import { useState } from 'react'
import { ImageBackground, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { LegalLinks } from '@/components/auth/LegalLinks'
import { PrimaryButton, SecondaryButton, Text, TextButton } from '@/components/ui'
import Colors from '@/constants/Colors'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { useAuth } from '@/lib/auth/AuthContext'

const { palette } = Colors

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets()
  const { isGuest, startAsGuest } = useAuth()
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (isGuest) {
    return <Redirect href="/(tabs)" />
  }

  const handleStart = async () => {
    if (isStarting) return
    setError(null)
    setIsStarting(true)
    try {
      await startAsGuest()
      // 成功時は AuthContext の状態更新により自動的にホーム画面に切り替わる
    } catch (e) {
      setError(
        e instanceof ApiError
          ? getErrorMessage(e.code)
          : 'はじめられませんでした。もう一度お試しください',
      )
      setIsStarting(false)
    }
  }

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
      <View style={[styles.buttonContainer, { paddingBottom: insets.bottom + 4 }]}>
        {error && <Text style={styles.error}>{error}</Text>}
        {/* 新規登録してはじめるのが基本。ログインなしの道も、はっきり見える大きさで残す（Apple 5.1.1(v)） */}
        <PrimaryButton
          label="新規登録してはじめる"
          onPress={handleSignup}
          disabled={isStarting}
          accessibilityLabel="新規登録してはじめる"
        />
        <SecondaryButton
          label={isStarting ? 'じゅんび中...' : 'ログインせずに始める'}
          onPress={handleStart}
          disabled={isStarting}
          accessibilityLabel="ログインせずに始める"
        />
        <TextButton
          label="アカウントをお持ちの方は ログイン"
          onPress={handleLogin}
          disabled={isStarting}
        />
        <LegalLinks variant="start" />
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
    gap: 8,
  },
  error: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.red,
    textAlign: 'center',
  },
})
