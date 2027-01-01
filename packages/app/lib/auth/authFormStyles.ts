/**
 * 認証フォーム共通スタイル
 * login.tsx と signup.tsx で共有
 */

import { StyleSheet } from 'react-native'

import Colors from '@/constants/Colors'
import { borderWidth, radius, typography } from '@/constants/Theme'

const { palette } = Colors

export const authFormStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.cream,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  backButton: {
    position: 'absolute',
    left: 12,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  characterContainer: {
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 20,
  },
  character: {
    width: 130,
    height: 151,
  },
  greeting: {
    ...typography.title,
    marginTop: 8,
    color: palette.ink,
  },
  /** あいさつの下の一言（ゲストの登録など） */
  note: {
    marginTop: 6,
    fontSize: 14,
    fontWeight: '500',
    color: palette.inkSub,
    textAlign: 'center',
  },
  formContainer: {
    gap: 14,
  },
  inputWrapper: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: palette.inkSub,
  },
  input: {
    backgroundColor: palette.white,
    borderRadius: radius.small,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 16,
    color: palette.ink,
  },
  inputError: {
    borderColor: palette.red,
  },
  // パスワード入力用
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: palette.white,
    borderRadius: radius.small,
    borderWidth: borderWidth.card,
    borderColor: palette.line,
  },
  passwordContainerError: {
    borderColor: palette.red,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 16,
    color: palette.ink,
  },
  passwordToggle: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  passwordToggleIcon: {
    width: 24,
    height: 24,
    tintColor: palette.inkFaint,
  },
  fieldError: {
    color: palette.red,
    fontSize: 12,
  },
  errorText: {
    color: palette.red,
    fontSize: 14,
    textAlign: 'center',
  },
  submitButton: {
    marginTop: 8,
  },
  linkContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  linkText: {
    fontSize: 14,
    fontWeight: '500',
    color: palette.inkSub,
  },
  link: {
    fontSize: 14,
    fontWeight: '900',
    color: palette.orangeInk,
    paddingVertical: 12,
  },
})
