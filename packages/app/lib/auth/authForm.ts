/**
 * ログイン・新規登録フォームの判定（画面から切り出した純粋関数）
 *
 * エラーは「state に保存する」のではなく、毎回の描画で「今の値」から計算する。
 * iOS のパスワード自動入力では、blur が値の更新（onChangeText）より先に届くことがあり、
 * blur 時点の古い値で判定してエラーを保存すると、正しい値が入ってもエラーが残っていた。
 */

import { validateEmail, validatePassword, validateUsername } from './validation'

/** 自動入力やコピペで付く前後の空白・改行・ゼロ幅文字を落とす */
export function normalizeEmail(email: string): string {
  return email.replace(/\u200B|\u200C|\u200D|\uFEFF/g, '').trim()
}

export function validateConfirmPassword(password: string, confirmPassword: string): string | null {
  if (!confirmPassword) return 'パスワードを再入力してください'
  if (password !== confirmPassword) return 'パスワードが一致しません'
  return null
}

export type LoginField = 'email' | 'password'
export type SignupField = 'username' | 'email' | 'password' | 'confirmPassword'

export type FieldErrors<F extends string> = Record<F, string | null>

export function validateLoginForm(values: Record<LoginField, string>): FieldErrors<LoginField> {
  return {
    email: validateEmail(normalizeEmail(values.email)),
    password: validatePassword(values.password),
  }
}

export function validateSignupForm(values: Record<SignupField, string>): FieldErrors<SignupField> {
  return {
    username: validateUsername(values.username),
    email: validateEmail(normalizeEmail(values.email)),
    password: validatePassword(values.password),
    confirmPassword: validateConfirmPassword(values.password, values.confirmPassword),
  }
}

/**
 * 画面に出すエラーを決める
 * - 送信を試みたあとは、すべての欄のエラーを出す
 * - それ以外は「一度離れた欄」で「いま入力中でない欄」だけ出す（入力中はエラーで邪魔しない）
 */
export function visibleErrors<F extends string>(
  errors: FieldErrors<F>,
  state: { touched: ReadonlySet<F>; focused: F | null; submitted: boolean },
): FieldErrors<F> {
  const result = {} as FieldErrors<F>
  for (const field of Object.keys(errors) as F[]) {
    const show = state.submitted || (state.touched.has(field) && state.focused !== field)
    result[field] = show ? errors[field] : null
  }
  return result
}

export function hasAnyError<F extends string>(errors: FieldErrors<F>): boolean {
  return Object.values(errors).some((e) => e !== null)
}

/**
 * blur イベントからネイティブ側の今の文字列を取り出す。
 * Fabric の TextInput は blur にも text を載せるが、型（BlurEvent）には無いので安全に読む。
 */
export function textFromBlurEvent(event: unknown): string | undefined {
  const native = (event as { nativeEvent?: { text?: unknown } } | null)?.nativeEvent
  return typeof native?.text === 'string' ? native.text : undefined
}
