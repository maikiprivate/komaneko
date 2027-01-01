/**
 * レッスンの完了で使うハートの数（アプリ側）
 *
 * 数はレッスンごとに管理画面で決める（サーバーが heartCost で返す。決めていなければ自動の数）。
 * 完了の記録ではサーバーが同じ数を使う（アプリの申告は使わない）。
 */

import { defaultLessonHeartCost, isLessonHeartCost } from '@komaneko/shared'

import type { LessonData } from '../api/lessonTypes'

/**
 * 使うハートの数
 *
 * - heartCost を返すサーバー: その数
 * - usesHearts だけ返す古いサーバー: 使うなら1、使わないなら0
 * - どちらも返さないもっと古いサーバー: ステップと種類から決める（座学・おさらいは0、ほかは1）
 */
export function lessonDataHeartCost(
  lesson: Pick<LessonData, 'heartCost' | 'usesHearts' | 'problems' | 'kind'>,
): number {
  if (isLessonHeartCost(lesson.heartCost)) return lesson.heartCost
  if (typeof lesson.usesHearts === 'boolean') return lesson.usesHearts ? 1 : 0
  return defaultLessonHeartCost(lesson.problems, lesson.kind)
}
