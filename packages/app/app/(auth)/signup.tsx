/**
 * 新規登録画面
 * - メールアドレスとパスワードで新規登録
 * - ゲストのときは「アカウントを登録」。同じアカウントのまま登録し、進み具合は残る
 */

import { LegalLinks } from '@/components/auth/LegalLinks'
import { ChevronIcon } from '@/components/icons/AppIcons'
import { PrimaryButton, Text, TextInput } from '@/components/ui'
import { router } from 'expo-router'
import { useState } from 'react'
import {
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
import { normalizeEmail, validateSignupForm } from '@/lib/auth/authForm'
import { authFormStyles as styles } from '@/lib/auth/authFormStyles'
import { useAuthForm } from '@/lib/auth/useAuthForm'
import { MAX_USERNAME_LENGTH } from '@/lib/auth/validation'

/** 自動生成されるパスワードが validatePassword を満たすように iOS に伝える */
const PASSWORD_RULES = 'minlength: 8; required: lower; required: upper; required: digit;'

const { palette } = Colors

export default function SignupScreen() {
  const insets = useSafeAreaInsets()
  const { signup, isGuest } = useAuth()
  const form = useAuthForm(
    { username: '', email: '', password: '', confirmPassword: '' },
    validateSignupForm,
  )
  const { username, email, password, confirmPassword } = form.values
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const {
    username: usernameError,
    email: emailError,
    password: passwordError,
    confirmPassword: confirmPasswordError,
  } = form.errors

  const handleSignup = async () => {
    if (isLoading) return

    if (!form.trySubmit()) return

    setApiError(null)
    setIsLoading(true)
    try {
      await signup({ username: username.trim(), email: normalizeEmail(email), password })
      // 成功時は AuthContext の状態更新により自動的にホーム画面に切り替わる
    } catch (error) {
      if (error instanceof ApiError) {
        setApiError(getErrorMessage(error.code))
      } else {
        setApiError('エラーが発生しました')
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

  const handleLogin = () => {
    router.push('/(auth)/login')
  }

  const isButtonDisabled =
    isLoading ||
    !username.trim() ||
    !normalizeEmail(email) ||
    !password.trim() ||
    !confirmPassword.trim() ||
    form.hasShownError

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
          <Text style={styles.greeting}>
            {isGuest ? 'アカウントを登録するにゃ' : '駒猫へようこそにゃ！'}
          </Text>
          {isGuest && <Text style={styles.note}>いまの進み具合は、そのまま残ります</Text>}
        </View>

        <View style={styles.formContainer}>
          <View style={styles.inputWrapper}>
            <Text style={styles.label}>ユーザー名</Text>
            <TextInput
              style={[styles.input, usernameError && styles.inputError]}
              {...form.fieldProps('username')}
              placeholder="例）将棋みけねこ"
              placeholderTextColor={palette.inkFaint}
              // アプリの中の表示名。自動入力の候補は出さない（連絡先の名前・ログインのユーザー名と取りちがえない）
              textContentType="none"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={MAX_USERNAME_LENGTH}
              accessibilityLabel="ユーザー名入力"
            />
            {usernameError && <Text style={styles.fieldError}>{usernameError}</Text>}
          </View>

          <View style={styles.inputWrapper}>
            <Text style={styles.label}>メールアドレス</Text>
            <TextInput
              style={[styles.input, emailError && styles.inputError]}
              {...form.fieldProps('email')}
              placeholder="例）komaneko@shogi.com"
              placeholderTextColor={palette.inkFaint}
              keyboardType="email-address"
              // 登録ではメールアドレスとして扱う。username にすると、iOS がキーボードの上に
              // 「ユーザ名候補」と持ち主のメールアドレスを2段の大きな字で出す（TestFlight で崩れて見えた）。
              // ログインの画面は、保存したパスワードを出せるよう username のまま
              textContentType="emailAddress"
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
                textContentType="newPassword"
                autoComplete="new-password"
                passwordRules={PASSWORD_RULES}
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

          <View style={styles.inputWrapper}>
            <Text style={styles.label}>パスワード（確認）</Text>
            <View
              style={[
                styles.passwordContainer,
                confirmPasswordError && styles.passwordContainerError,
              ]}
            >
              <TextInput
                style={styles.passwordInput}
                {...form.fieldProps('confirmPassword')}
                placeholder="パスワードを再入力"
                placeholderTextColor={palette.inkFaint}
                textContentType="newPassword"
                autoComplete="new-password"
                passwordRules={PASSWORD_RULES}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="パスワード確認入力"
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
            {confirmPasswordError && <Text style={styles.fieldError}>{confirmPasswordError}</Text>}
          </View>

          {apiError && <Text style={styles.errorText}>{apiError}</Text>}

          <PrimaryButton
            label={isLoading ? '登録中...' : isGuest ? '登録する' : '新規登録'}
            onPress={handleSignup}
            disabled={isButtonDisabled}
            accessibilityLabel={isGuest ? '登録する' : '新規登録'}
            style={styles.submitButton}
          />

          <LegalLinks variant="consent" />

          <View style={styles.linkContainer}>
            <Text style={styles.linkText}>すでにアカウントをお持ちの方は</Text>
            <TouchableOpacity onPress={handleLogin} accessibilityRole="link">
              <Text style={styles.link}>ログイン</Text>
            </TouchableOpacity>
          </View>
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
