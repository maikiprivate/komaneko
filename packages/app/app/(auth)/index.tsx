/**
 * ウェルカム画面
 * - 未認証ユーザーに表示される最初の画面
 * - 「新規登録してはじめる」を主に、「ログインせずに始める」（ゲスト）・ログインへの導線を提供
 * - ログインは、アカウントを持つ人（審査用のアカウントでの審査も）がすぐ見つけられるよう、
 *   下線の文字ではなく、ふちのある押せる形にする（高さは前の文字ボタンと同じ 44）
 * - ゲストはここに来ない（ホームへ戻す）
 */

import { Redirect, router } from 'expo-router'
import { useState } from 'react'
import { ImageBackground, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { LegalLinks } from '@/components/auth/LegalLinks'
import { PrimaryButton, SecondaryButton, Text } from '@/components/ui'
import Colors from '@/constants/Colors'
import { borderWidth, radius } from '@/constants/Theme'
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
        {/* 主ボタン・副ボタンより軽く、でもボタンとわかる形（小さい画面で縦にのびないよう高さ 44） */}
        <Pressable
          onPress={handleLogin}
          disabled={isStarting}
          accessibilityRole="button"
          accessibilityLabel="アカウントをお持ちの方は ログイン"
          accessibilityState={{ disabled: isStarting }}
          style={({ pressed }) => [
            styles.loginButton,
            pressed && styles.loginButtonPressed,
            isStarting && styles.inactive,
          ]}
        >
          <Text style={styles.loginLead} numberOfLines={1}>
            アカウントをお持ちの方は <Text style={styles.loginLabel}>ログイン</Text>
          </Text>
        </Pressable>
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
  loginButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: borderWidth.button,
    borderColor: palette.orangeInk,
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
  },
  loginButtonPressed: {
    backgroundColor: palette.line,
  },
  loginLead: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.inkSub,
  },
  loginLabel: {
    fontSize: 16,
    fontWeight: '900',
    color: palette.orangeInk,
  },
  inactive: {
    opacity: 0.5,
  },
  error: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.red,
    textAlign: 'center',
  },
})
