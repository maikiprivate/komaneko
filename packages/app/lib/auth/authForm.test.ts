import { describe, expect, it } from 'vitest'

import {
  hasAnyError,
  normalizeEmail,
  textFromBlurEvent,
  validateConfirmPassword,
  validateLoginForm,
  validateSignupForm,
  visibleErrors,
} from './authForm'

const EMAIL = 'komaneko@shogi.com'
const PASSWORD = 'Komaneko123'

describe('normalizeEmail', () => {
  it('自動入力で付く前後の空白・改行・ゼロ幅文字を落とす', () => {
    expect(normalizeEmail(`  ${EMAIL}\n`)).toBe(EMAIL)
    expect(normalizeEmail(`​${EMAIL}﻿`)).toBe(EMAIL)
  })
})

describe('validateLoginForm', () => {
  it('自動入力で両方が一度に入っても、エラーにならない', () => {
    expect(validateLoginForm({ email: EMAIL, password: PASSWORD })).toEqual({
      email: null,
      password: null,
    })
  })

  it('メールアドレスの前後に空白や改行が付いていてもエラーにならない', () => {
    expect(validateLoginForm({ email: ` ${EMAIL} \n`, password: PASSWORD }).email).toBeNull()
  })

  it('空や形式違いはエラー', () => {
    const errors = validateLoginForm({ email: '', password: '' })
    expect(errors.email).toBe('メールアドレスを入力してください')
    expect(errors.password).toBe('パスワードを入力してください')
    expect(validateLoginForm({ email: 'komaneko', password: PASSWORD }).email).toBe(
      '有効なメールアドレスを入力してください',
    )
  })
})

describe('validateSignupForm', () => {
  it('正しい値ならエラーなし', () => {
    const errors = validateSignupForm({
      username: '将棋みけねこ',
      email: `${EMAIL} `,
      password: PASSWORD,
      confirmPassword: PASSWORD,
    })
    expect(hasAnyError(errors)).toBe(false)
  })

  it('確認用パスワードが違えばエラー', () => {
    expect(validateConfirmPassword(PASSWORD, '')).toBe('パスワードを再入力してください')
    expect(validateConfirmPassword(PASSWORD, 'Other1234')).toBe('パスワードが一致しません')
  })
})

describe('visibleErrors', () => {
  const errors = { email: 'エラー', password: 'エラー' }

  it('まだ触っていない欄のエラーは出さない', () => {
    const shown = visibleErrors(errors, { touched: new Set(), focused: null, submitted: false })
    expect(shown).toEqual({ email: null, password: null })
  })

  it('入力中の欄のエラーは出さず、離れた欄だけ出す', () => {
    const shown = visibleErrors(errors, {
      touched: new Set(['email', 'password'] as const),
      focused: 'password',
      submitted: false,
    })
    expect(shown).toEqual({ email: 'エラー', password: null })
  })

  it('送信を試みたあとは全部出す', () => {
    const shown = visibleErrors(errors, { touched: new Set(), focused: 'email', submitted: true })
    expect(shown).toEqual(errors)
  })

  it('blur のときに値が古くても、あとで値が入れば今の値で判定されてエラーが消える', () => {
    const state = { touched: new Set(['email'] as const), focused: null, submitted: false }
    // blur 時点ではまだ空（自動入力の onChangeText が届く前）
    const before = visibleErrors(validateLoginForm({ email: '', password: '' }), state)
    expect(before.email).not.toBeNull()
    // 自動入力の値が届いた次の描画
    const after = visibleErrors(validateLoginForm({ email: EMAIL, password: PASSWORD }), state)
    expect(after.email).toBeNull()
  })
})

describe('textFromBlurEvent', () => {
  it('nativeEvent.text があれば返す', () => {
    expect(textFromBlurEvent({ nativeEvent: { text: EMAIL } })).toBe(EMAIL)
  })

  it('無ければ undefined', () => {
    expect(textFromBlurEvent({ nativeEvent: {} })).toBeUndefined()
    expect(textFromBlurEvent(undefined)).toBeUndefined()
  })
})
