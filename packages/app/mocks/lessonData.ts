/**
 * 駒塾（レッスン）型定義
 *
 * Note: モックデータは削除済み。APIから取得したデータを使用する。
 */

import type {
  LessonStepType,
  MatchStepContent,
  MoveHint,
  QuizStepContent,
  SlideStepContent,
} from '@komaneko/shared'

import type { PieceType, Position } from '@/lib/shogi/types'

// =============================================================================
// 型定義
// =============================================================================

/** レッスンのステータス */
export type LessonStatus = 'locked' | 'available' | 'completed'

/**
 * シーケンス内の1手
 * - 移動: type='move', from/to/promote
 * - 駒打ち: type='drop', to/piece
 *
 * Note: lib/shogi/types.ts の Move 型（MoveAction | DropAction）と類似しているが、
 * 以下の理由で別の型を定義している:
 * - Move型は owner フィールドを含むが、レッスンのシーケンスでは
 *   偶数インデックス=自分、奇数インデックス=相手 で決定されるため不要
 * - シンプルな構造にすることでAPIレスポンス（moveTree）からの変換を容易にする
 * - 将来的に統一する場合は、共通の基底型を定義することを検討
 */
export interface SequenceMove {
  type: 'move' | 'drop'
  from?: Position
  to: Position
  promote?: boolean
  piece?: PieceType
}

/** 相手が指さない（自分が続けて指す）ことを表すステップ */
export interface SequencePass {
  type: 'pass'
}

/**
 * 正解手順の1ステップ
 *
 * - 自分・相手の手（instruction は自分の手番だけ。その手番になったら吹き出しを切り替える）
 *   explanation も自分の手番だけ。その手を指して正解したときの解説（正解ごとの解説。なければ問題の解説）
 * - 相手の pass（相手は指さず、自分が続けて指す）
 *
 * 詳細: docs/designs/lesson-multimove.md
 */
export type SequenceStep =
  | (SequenceMove & { instruction?: string; explanation?: string })
  | SequencePass

/**
 * 問題（複数手順対応）
 *
 * correctSequences: 複数の正解バリエーション
 * 各バリエーションは手順配列 [自分の手, 相手の手, 自分の手, ...]（偶数番目 = 自分、奇数番目 = 相手）
 *
 * 例: [["5e5d", "5c5d", "G*5c"]] - 1パターンの3手シーケンス
 * 例: [["5e5d"], ["6e6d"]] - 2つの正解パターン（各1手）
 * 例: [["5i4h", "pass", "4h3h"]] - 自分が2手続けて指す
 */
export interface SequenceProblem {
  id: string
  /**
   * ステップの種類（省略は move）。slide・quiz は盤を指さない（correctSequences は空）
   * 詳細: docs/designs/lesson-lecture-steps.md
   */
  kind?: LessonStepType
  /** 説明の中身（kind = slide） */
  slide?: SlideStepContent
  /** クイズの中身（kind = quiz） */
  quiz?: QuizStepContent
  /** 対局の中身（kind = match）。局面は sfen（手番はあなたの側）。docs/designs/lesson-match.md */
  match?: MatchStepContent
  sfen: string
  /** 最初の指示文（手ごとの指示文がない手番ではこれ、または直前の指示文を出す） */
  instruction: string
  correctSequences: SequenceStep[][]
  /** 共通の解説文（正解後に表示、空文字の場合は表示しない）。正解ごとの解説があればそちらを出す */
  explanation: string
  /**
   * ヒント（応用・実戦の指す問題）。あれば、ヒントのボタンで答えの駒を光らせる代わりに、
   * この文を駒猫が言い、squares のマスを光らせる
   */
  hint?: MoveHint
}

/** レッスン */
export interface SequenceLesson {
  id: string
  title: string
  status: LessonStatus
  problems: SequenceProblem[]
}
