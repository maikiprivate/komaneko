/**
 * レッスン詳細 API（GET /api/lesson/lessons/:lessonId）の型
 *
 * 通信のコード（client.ts）を読み込まずに使えるよう、lesson.ts から分けている。
 * 問題の読み込み（lib/lesson/convertProblem.ts）・ハートの数（lib/lesson/heartCost.ts）が使い、
 * 管理画面の「駒塾を解いて確かめる」（packages/admin）もそれらを通して読み込む。
 */

import type { LessonKind, LessonStepType } from '@komaneko/shared'

/** 問題（レッスン詳細内のネスト） */
export interface ProblemData {
  id: string
  sfen: string
  playerTurn: 'black' | 'white'
  moveTree: unknown // SfenMove[][]
  instruction: string
  explanation: string // 解説文（正解後に表示、空なら非表示）
  /** ステップの種類（古いサーバーは返さない＝move） */
  type?: LessonStepType
  /** slide・quiz の中身（SlideStepContent / QuizStepContent）。move は null */
  content?: unknown
}

/** レッスン詳細 */
export interface LessonData {
  id: string
  title: string
  /** レッスンの種類（古いサーバーは返さない＝normal） */
  kind?: LessonKind | string
  /** 完了で使うハートの数（古いサーバーは返さない＝usesHearts・ステップと種類から決める） */
  heartCost?: number
  /** ハートを使うか（古いサーバーは返さない＝ステップと種類から決める） */
  usesHearts?: boolean
  sectionId: string
  problems: ProblemData[]
}
