/**
 * 戻せない操作（消す・上書きで取り込む・入れ替える）の前の確認
 *
 * いつも window.confirm で聞く。本番につないでいるときは、さらに
 * 「本番」と打ってもらう（ローカルのつもりで本番を消す事故を防ぐ）。
 */

import { API_ENV, type ApiEnv } from './apiEnv'

/** 本番で打ってもらう言葉 */
export const PRODUCTION_CONFIRM_WORD = '本番'

export interface ConfirmDeps {
  confirm: (message: string) => boolean
  prompt: (message: string) => string | null
}

const browserDeps: ConfirmDeps = {
  confirm: (message) => window.confirm(message),
  prompt: (message) => window.prompt(message),
}

/** 本番のときの2回目の問いかけの文 */
export function productionPromptMessage(action: string, env: ApiEnv = API_ENV): string {
  return [
    `【本番】${env.url} につないでいます。`,
    `「${action}」は本番のデータに対して行われ、元に戻せません。`,
    '',
    `続けるなら「${PRODUCTION_CONFIRM_WORD}」と入力してください。`,
  ].join('\n')
}

/**
 * 本番のときだけ「本番」と打ってもらう（手元・ほかなら何も聞かずに true）
 *
 * 1回目の確認を画面のダイアログで済ませたときに使う。
 */
export function confirmProduction(
  action: string,
  env: ApiEnv = API_ENV,
  deps: ConfirmDeps = browserDeps,
): boolean {
  if (env.kind !== 'production') return true
  const answer = deps.prompt(productionPromptMessage(action, env))
  return answer?.trim() === PRODUCTION_CONFIRM_WORD
}

/**
 * 戻せない操作の確認
 *
 * @param message 1回目の確認の文（何が起きるか）
 * @param action 操作の短い名前（例: コース「駒の動き」を削除）。本番の2回目の確認に出す
 * @returns 続けてよいなら true
 */
export function confirmDanger(
  message: string,
  action: string,
  env: ApiEnv = API_ENV,
  deps: ConfirmDeps = browserDeps,
): boolean {
  if (!deps.confirm(message)) return false
  return confirmProduction(action, env, deps)
}
