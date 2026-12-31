/**
 * ログイン・新規登録フォームの状態（値・触った欄・入力中の欄・送信済み）
 *
 * エラーは描画のたびに今の値から計算する（authForm.ts）。
 * blur 時は、ネイティブ側の文字列が届いていればそれで値を合わせる
 * （自動入力で onChangeText より blur が先に来たときのため）。
 */

import { useState } from 'react'

import { type FieldErrors, hasAnyError, textFromBlurEvent, visibleErrors } from './authForm'

export function useAuthForm<F extends string>(
  initial: Record<F, string>,
  validate: (values: Record<F, string>) => FieldErrors<F>,
) {
  const [values, setValues] = useState(initial)
  const [touched, setTouched] = useState<ReadonlySet<F>>(new Set())
  const [focused, setFocused] = useState<F | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const errors = validate(values)
  const shownErrors = visibleErrors(errors, { touched, focused, submitted })

  const setValue = (field: F, text: string) => {
    setValues((prev) => (prev[field] === text ? prev : { ...prev, [field]: text }))
  }

  /** TextInput に渡す props（value / onChangeText / onFocus / onBlur） */
  const fieldProps = (field: F) => ({
    value: values[field],
    onChangeText: (text: string) => setValue(field, text),
    onFocus: () => setFocused(field),
    onBlur: (event: unknown) => {
      const text = textFromBlurEvent(event)
      if (text !== undefined) setValue(field, text)
      setFocused((prev) => (prev === field ? null : prev))
      setTouched((prev) => (prev.has(field) ? prev : new Set(prev).add(field)))
    },
  })

  /** 送信を試みる。今の値で判定し、問題がなければ true */
  const trySubmit = (): boolean => {
    setSubmitted(true)
    return !hasAnyError(errors)
  }

  return {
    values,
    errors: shownErrors,
    hasShownError: hasAnyError(shownErrors),
    fieldProps,
    trySubmit,
  }
}
