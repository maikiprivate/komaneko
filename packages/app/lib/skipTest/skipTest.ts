/**
 * 飛び級テストの画面の決まり（純粋関数）
 *
 * - 指した手を SFEN の手の文字列にする（サーバーに送る）
 * - サーバーが返した相手の応手を盤に指す
 * - 駒塾の入口の状態（受けられる・ハートが足りない・今日はもう受けた・開いている）
 *
 * 合否・ハート・1日1回はサーバーが決める。ここはその結果の見せ方だけ。
 */

import { isPassMove } from '@komaneko/shared'

import type { SequenceMove } from '../../mocks/lessonData'
import type { SkipTestCourse, SkipTestRules } from '../api/skipTest'
import { parseSfenMove } from '../lesson/moveJudge'
import { makeDrop, makeMove } from '../shogi/moveGenerator'
import type { BoardState, PieceType, Player } from '../shogi/types'

const FILES = 'abcdefghi'
const PIECE_TO_SFEN: Partial<Record<PieceType, string>> = {
  fu: 'P',
  kyo: 'L',
  kei: 'N',
  gin: 'S',
  kin: 'G',
  kaku: 'B',
  hi: 'R',
}

/** 盤の位置（row 0 = 一段目、col 0 = 9筋）を SFEN のマス（"7f"）にする */
function square(pos: { row: number; col: number }): string {
  return `${9 - pos.col}${FILES[pos.row]}`
}

/** 指した手を SFEN の手（"7g7f" / "2b3c+" / "P*5e"）にする。読めなければ null */
export function toSfenMove(move: SequenceMove): string | null {
  if (move.type === 'drop') {
    const letter = move.piece ? PIECE_TO_SFEN[move.piece] : undefined
    return letter ? `${letter}*${square(move.to)}` : null
  }
  if (!move.from) return null
  return `${square(move.from)}${square(move.to)}${move.promote ? '+' : ''}`
}

/**
 * サーバーが返した相手の手を盤に指す（pass なら手番だけ戻す）
 * @returns 指したあとの局面。読めない手なら null
 */
export function applyReply(
  state: BoardState,
  reply: string,
  player: Player = 'gote',
): BoardState | null {
  if (isPassMove(reply)) return { ...state, turn: player === 'gote' ? 'sente' : 'gote' }
  const move = parseSfenMove(reply)
  if (!move) return null
  if (move.type === 'drop' && move.piece) return makeDrop(state, move.piece, move.to, player)
  if (move.type === 'move' && move.from)
    return makeMove(state, move.from, move.to, move.promote ?? false)
  return null
}

/** 駒塾の入口の状態 */
export type SkipEntryState =
  /** 受けられる */
  | 'ready'
  /** ハートが足りない */
  | 'no_hearts'
  /** 今日はもう受けた（途中でやめたものも） */
  | 'taken_today'
  /** 飛び級で開いている（受けなくてよい） */
  | 'unlocked'
  /** 問題がそろっていない */
  | 'unavailable'

/**
 * 入口の状態を決める
 * @param hearts いまのハート（読み込み中は null。足りるかわからないので ready にする。始めるときにサーバーが確かめる）
 */
export function skipEntryState(
  course: SkipTestCourse,
  hearts: number | null,
  rules: Pick<SkipTestRules, 'heartCost'>,
): SkipEntryState {
  if (course.unlocked) return 'unlocked'
  if (!course.available) return 'unavailable'
  if (course.today) return 'taken_today'
  if (hearts !== null && hearts < rules.heartCost) return 'no_hearts'
  return 'ready'
}

/** 「○○の章を飛び級できるにゃ」など、入口の文 */
export function skipEntryText(state: SkipEntryState, rules: SkipTestRules): string {
  switch (state) {
    case 'ready':
      return `${rules.questionCount}問中${rules.passCount}問で合格。ハート${rules.heartCost}つで受けられるにゃ`
    case 'no_hearts':
      return `ハートが${rules.heartCost}つ必要にゃ。回復したらまた来てにゃ`
    case 'taken_today':
      return '今日はもう受けたにゃ。また明日ちょうせんしてにゃ'
    case 'unlocked':
      return '飛び級で開いているにゃ。好きなレッスンからどうぞにゃ'
    case 'unavailable':
      return '準備中にゃ'
  }
}

/**
 * 飛び級の近道（鍵つきのレッスンを押したときの案内・スクロール中の見出しの「飛び級」）を出すか
 *
 * まだ開いていなくて、問題がそろっている章だけ。受けられないとき（ハート不足・今日はもう受けた）も、
 * 理由を見せるために出す
 */
export function showsSkipShortcut(state: SkipEntryState): boolean {
  return state === 'ready' || state === 'no_hearts' || state === 'taken_today'
}

/** 飛び級の案内の見出し（鍵つきのレッスンから開いたときは、そのレッスンの名前を入れる） */
export function skipSheetLead(lessonTitle: string | null): string {
  return lessonTitle
    ? `「${lessonTitle}」は、飛び級テストに合格すると開くにゃ`
    : 'この章を飛び級テストでとばせるにゃ'
}

/** テストの進み具合（「3 / 10 問目」） */
export function questionLabel(index: number, total: number): string {
  return `${Math.min(index + 1, total)} / ${total} 問目`
}

/** 結果の文 */
export function outcomeMessage(
  passed: boolean,
  correctCount: number,
  rules: SkipTestRules,
  /** 答えた数（途中でやめたときは問題の数より少ない） */
  answeredCount: number = rules.questionCount,
): string {
  if (!passed && answeredCount < rules.questionCount) {
    return '途中でやめたにゃ。\nまた明日ちょうせんしてにゃ'
  }
  if (passed) {
    return correctCount === rules.questionCount
      ? '全問正解にゃ！文句なしの飛び級にゃ〜'
      : `${correctCount}問正解にゃ！飛び級にゃ〜`
  }
  const left = rules.passCount - correctCount
  return left > 0
    ? `${correctCount}問正解にゃ。あと${left}問で合格だったにゃ…\nまた明日ちょうせんしてにゃ`
    : 'おしいにゃ…また明日ちょうせんしてにゃ'
}
