/**
 * 連続学習のシートの文
 *
 * 1日に数えるもの（サーバーの learning.service.ts の recordCompletion と同じ）:
 * - レッスンを1つ終える
 * - 詰将棋・今日の1問に正解する
 * - 飛び級テストに合格する
 * 日付は日本時間の0時で変わる。今日か昨日に学習していれば続き、1日休むと 0 に戻る。
 */

/** 「3日連続」 */
export function streakTitle(currentStreak: number): string {
  return `${currentStreak}日連続`
}

/** 今日の様子（いちばん目立つ文） */
export function streakTodayText(currentStreak: number, completedToday: boolean): string {
  if (completedToday) return '今日はもう学習したにゃ。また明日も来てにゃ'
  if (currentStreak > 0) return '今日あと1問で連続記録がのびるにゃ'
  return '今日1問解くと、連続記録がはじまるにゃ'
}

/** 今日の様子の下の小さい文（なければ null） */
export function streakTodayNote(currentStreak: number, completedToday: boolean): string | null {
  if (!completedToday && currentStreak > 0) return '今日学習しないと、0日に戻ってしまうにゃ'
  return null
}

/** 何をすると1日に数えるか */
export const STREAK_RULES: readonly string[] = [
  'レッスンを1つ終える',
  '詰将棋か今日の1問に正解する',
  '飛び級テストに合格する',
]

/** しくみの補足 */
export const STREAK_RULE_NOTE =
  'どれか1つで、その日が「学習した日」になるにゃ。日付は夜の0時に変わって、1日休むと0日に戻るにゃ'

/** いちばん長い記録の文（記録がなければ null） */
export function longestStreakText(longestStreak: number | undefined): string | null {
  if (!longestStreak || longestStreak <= 0) return null
  return `いちばん長い記録 ${longestStreak}日`
}
