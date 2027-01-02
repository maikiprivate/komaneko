/**
 * ログイン画面
 * - メールアドレスとパスワードでログイン
 * - ゲストのときは、ログインする前に「ゲストの記録は引きつがれず消える」ことを確かめる（新規登録へも行ける）
 */

import { LegalLinks } from '@/components/auth/LegalLinks'
import { ChevronIcon } from '@/components/icons/AppIcons'
import { PrimaryButton, Text, TextInput } from '@/components/ui'
import { router } from 'expo-router'
import { useState } from 'react'
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
  View,
} from 'react-native'

const visibleIcon = require('../../assets/images/icons/visible.png')
const hideIcon = require('../../assets/images/icons/hide.png')
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import Colors from '@/constants/Colors'
import { ApiError, getErrorMessage } from '@/lib/api/client'
import { useAuth } from '@/lib/auth/AuthContext'
import { normalizeEmail, validateLoginForm } from '@/lib/auth/authForm'
import { authFormStyles as styles } from '@/lib/auth/authFormStyles'
import { useAuthForm } from '@/lib/auth/useAuthForm'

const { palette } = Colors

export default function LoginScreen() {
  const insets = useSafeAreaInsets()
  const { login, isGuest } = useAuth()
  const form = useAuthForm({ email: '', password: '' }, validateLoginForm)
  const { email, password } = form.values
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const { email: emailError, password: passwordError } = form.errors

  const handleLogin = () => {
    if (isLoading) return

    if (!form.trySubmit()) return

    if (isGuest) {
      // ログインすると、ゲストのアカウントはサーバーから消える（AuthContext.login）。
      // 新規登録なら同じアカウントのまま本物になり、記録が残る（POST /api/auth/upgrade）
      Alert.alert(
        'ゲストの記録は引きつがれません',
        'ゲストで進めた記録（進み具合・連続記録など）は、このアカウントには引きつがれず、消えます。よろしいですか？\n\n記録を残したいときは、新規登録すると、いまの記録を引きつげます。',
        [
          { text: 'やめる', style: 'cancel' },
          { text: '新規登録する', onPress: handleSignup },
          { text: 'ログインする', style: 'destructive', onPress: () => void doLogin() },
        ],
      )
      return
    }
    void doLogin()
  }

  const doLogin = async () => {
    setLoginError(null)
    setIsLoading(true)
    try {
      await login(normalizeEmail(email), password)
      // 成功時は AuthContext の状態更新により自動的にホーム画面に切り替わる
    } catch (error) {
      if (error instanceof ApiError) {
        setLoginError(getErrorMessage(error.code))
      } else {
        setLoginError('エラーが発生しました')
      }
    } finally {
      setIsLoading(false)
    }
  }

  const handleBack = () => {
    if (isGuest) {
      // ゲストは設定などから来ている
      if (router.canGoBack()) router.back()
      else router.replace('/(tabs)')
      return
    }
    router.replace('/(auth)')
  }

  const handleSignup = () => {
    router.push('/(auth)/signup')
  }

  const isButtonDisabled =
    isLoading || !normalizeEmail(email) || !password.trim() || form.hasShownError

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 44 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.characterContainer}>
          <Image
            source={require('../../assets/images/character/sitting.png')}
            style={styles.character}
            resizeMode="contain"
          />
          <Text style={styles.greeting}>{isGuest ? 'アカウントにログイン' : 'おかえりにゃ！'}</Text>
        </View>

        <View style={styles.formContainer}>
          <View style={styles.inputWrapper}>
            <Text style={styles.label}>メールアドレス</Text>
            <TextInput
              style={[styles.input, emailError && styles.inputError]}
              {...form.fieldProps('email')}
              placeholder="例）komaneko@shogi.com"
              placeholderTextColor={palette.inkFaint}
              keyboardType="email-address"
              textContentType="username"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="メールアドレス入力"
            />
            {emailError && <Text style={styles.fieldError}>{emailError}</Text>}
          </View>

          <View style={styles.inputWrapper}>
            <Text style={styles.label}>パスワード</Text>
            <View
              style={[styles.passwordContainer, passwordError && styles.passwordContainerError]}
            >
              <TextInput
                style={styles.passwordInput}
                {...form.fieldProps('password')}
                placeholder="パスワードを入力"
                placeholderTextColor={palette.inkFaint}
                textContentType="password"
                autoComplete="current-password"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="パスワード入力"
              />
              <TouchableOpacity
                style={styles.passwordToggle}
                onPress={() => setShowPassword(!showPassword)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
              >
                <Image
                  source={showPassword ? hideIcon : visibleIcon}
                  style={styles.passwordToggleIcon}
                />
              </TouchableOpacity>
            </View>
            {passwordError && <Text style={styles.fieldError}>{passwordError}</Text>}
          </View>

          {loginError && <Text style={styles.errorText}>{loginError}</Text>}

          <PrimaryButton
            label={isLoading ? 'ログイン中...' : 'ログイン'}
            onPress={handleLogin}
            disabled={isButtonDisabled}
            accessibilityLabel="ログイン"
            style={styles.submitButton}
          />

          <View style={styles.linkContainer}>
            <Text style={styles.linkText}>
              {isGuest ? 'いまの記録を残すなら' : 'アカウントをお持ちでない方は'}
            </Text>
            <TouchableOpacity onPress={handleSignup} accessibilityRole="link">
              <Text style={styles.link}>{isGuest ? 'アカウントを登録' : '新規登録'}</Text>
            </TouchableOpacity>
          </View>

          <LegalLinks variant="plain" />
        </View>
      </ScrollView>
      <TouchableOpacity
        style={[styles.backButton, { top: insets.top + 8 }]}
        onPress={handleBack}
        accessibilityRole="button"
        accessibilityLabel="戻る"
      >
        <ChevronIcon direction="left" color={palette.ink} size={24} strokeWidth={2.6} />
      </TouchableOpacity>
    </KeyboardAvoidingView>
  )
}
