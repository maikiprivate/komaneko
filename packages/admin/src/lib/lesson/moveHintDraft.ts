/**
 * 指す問題のヒント（content.hint）の編集用の下書き
 *
 * 画面では文と見る場所（マス）を文字のまま持ち、保存のときに content にする。
 * 見る場所は SFEN のマスを空白か「,」「、」で区切って書く（例: "5a 4b"）。
 */

import { type MoveHint, type MoveStepContent, moveStepHint } from '@komaneko/shared'

export interface MoveHintDraft {
  /** 駒猫が言うヒントの文 */
  text: string
  /** 見る場所（SFEN のマスを区切って並べたもの） */
  squares: string
}

export const EMPTY_MOVE_HINT_DRAFT: MoveHintDraft = { text: '', squares: '' }

/** 保存された content から下書きを作る（ヒントがない・形がくずれているときは空） */
export function toMoveHintDraft(content: unknown): MoveHintDraft {
  const hint = moveStepHint(content)
  if (!hint) return EMPTY_MOVE_HINT_DRAFT
  return { text: hint.text, squares: (hint.squares ?? []).join(' ') }
}

/** 見る場所の文字をマスの配列にする */
export function parseHintSquares(value: string): string[] {
  return value
    .split(/[\s,、]+/)
    .map((s) => s.trim())
    .filter((s) => s !== '')
}

/**
 * 下書きを保存する content にする
 *
 * 文も見る場所も空なら null（ヒントなし。アプリは答えの駒を光らせる）。
 * 見る場所だけのときも content にして、検査（validateLessonStepContent）で文がないと知らせる。
 */
export function buildMoveStepContent(draft: MoveHintDraft): MoveStepContent | null {
  const text = draft.text.trim()
  const squares = parseHintSquares(draft.squares)
  if (text === '' && squares.length === 0) return null
  const hint: MoveHint = { text, ...(squares.length > 0 && { squares }) }
  return { hint }
}
