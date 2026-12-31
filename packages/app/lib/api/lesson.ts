/**
 * レッスンAPI関数
 */

import type { LessonKind, LessonStepType } from '@komaneko/shared'

import { apiRequest } from './client'

// =============================================================================
// 取得系の型定義
// =============================================================================

/** レッスン一覧用（コース一覧内のネスト） */
export interface LessonSummary {
  id: string
  title: string
  /**
   * レッスンの種類（古いサーバーは返さない＝normal）。review は「おさらい」でハートを使わない。
   * 知らない値が来たら normal として扱う（normalizeLessonKind）
   */
  kind?: LessonKind | string
  /** ステップ（指す問題・説明・クイズ）の数 */
  problemCount: number
  /** 種類ごとの数（古いサーバーは返さない） */
  stepCounts?: Record<LessonStepType, number>
  /** 完了で使うハートの数（管理画面で決める。古いサーバーは返さない＝usesHearts から決める） */
  heartCost?: number
  /** ハートを使うか（heartCost が1以上か。古いサーバーは返さない＝使う） */
  usesHearts?: boolean
}

/** セクション（コース一覧内のネスト） */
export interface SectionData {
  id: string
  title: string
  lessons: LessonSummary[]
}

/** コース進捗 */
export interface CourseProgress {
  completedLessons: number
  totalLessons: number
  progressPercent: number
}

/** コース（一覧の1件。進捗を含む） */
export interface CourseData {
  id: string
  title: string
  description: string
  progress: CourseProgress
  /** 飛び級テストに合格して開いた章か（古いサーバーは返さない＝false） */
  skipUnlocked?: boolean
  sections: SectionData[]
}

/** コース詳細（進捗の代わりに完了済みレッスンIDを含む。progress は返らない） */
export interface CourseDetailData {
  id: string
  title: string
  description: string
  sections: SectionData[]
  completedLessonIds: string[]
  /** 飛び級テストに合格して開いた章か（古いサーバーは返さない） */
  skipUnlocked?: boolean
  /** 飛び級で開いているレッスン（まだ終えていないもの。完了の扱いではない。古いサーバーは返さない） */
  skippedLessonIds?: string[]
}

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

// =============================================================================
// 取得系API
// =============================================================================

/**
 * コース一覧を取得
 */
export async function getCourses(): Promise<CourseData[]> {
  return apiRequest<CourseData[]>('/api/lesson/courses')
}

/**
 * コース詳細を取得
 *
 * @param courseId コースID
 */
export async function getCourse(courseId: string): Promise<CourseDetailData> {
  return apiRequest<CourseDetailData>(`/api/lesson/courses/${courseId}`)
}

/**
 * レッスン詳細を取得
 *
 * @param lessonId レッスンID
 */
export async function getLesson(lessonId: string): Promise<LessonData> {
  return apiRequest<LessonData>(`/api/lesson/lessons/${lessonId}`)
}

// =============================================================================
// 記録系の型定義
// =============================================================================

/** 問題ごとの記録（API用） */
export interface ProblemAttemptInput {
  problemId: string
  problemIndex: number
  isCorrect: boolean
  usedHint: boolean
  usedSolution: boolean
}

/** 学習記録リクエスト */
export interface RecordLessonRequest {
  lessonId: string
  /** 指す問題ごとの記録（説明とクイズだけのレッスンは空） */
  problems: ProblemAttemptInput[]
  completionSeconds?: number
}

/** 学習記録レスポンス */
export interface RecordLessonResponse {
  hearts: {
    consumed: number
    remaining: number
    recoveryStartedAt: string
  } | null
  streak: {
    currentCount: number
    longestCount: number
    updated: boolean
    isNewRecord: boolean
  }
  completedDates: string[]
}

/**
 * レッスンの学習記録を送信
 *
 * 完了時のみ呼び出す（中断時はAPI呼び出しなし）。
 * 問題ごとの詳細（isCorrect, usedHint, usedSolution）を記録する。
 *
 * @param request レッスンIDと問題ごとの詳細
 */
export async function recordLesson(request: RecordLessonRequest): Promise<RecordLessonResponse> {
  return apiRequest<RecordLessonResponse>('/api/lesson/record', {
    method: 'POST',
    body: request,
  })
}
