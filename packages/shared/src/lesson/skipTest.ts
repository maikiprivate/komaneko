/**
 * 駒塾の「飛び級テスト」の決まりと判定（API・アプリ・管理画面で共通）
 *
 * - 章（Course）ごとのテスト。盤の問題 10 問、9 問以上で合格
 * - 受けるときにハートを 5 つ使う（戻らない）。同じ章は日本時間の1日1回
 * - 合格すると、その章までの章のレッスンが「飛び級」の印つきで開く（完了の扱いにはしない）
 *
 * 判定（judgeSkipTestMoves）はサーバーが使う。アプリは正解の手順を受け取らず、
 * 指した手をサーバーに送って、正解・不正解・相手の応手を返してもらう。
 * 詳細: docs/designs/lesson-skip.md
 */

import { findStepInstruction, isPassMove, normalizeMoveTree } from './moveTree.js'

/** 1回のテストの問題の数 */
export const SKIP_TEST_QUESTION_COUNT = 10
/** 合格に必要な正解の数 */
export const SKIP_TEST_PASS_COUNT = 9
/** テストを始めるときに使うハートの数 */
export const SKIP_TEST_HEART_COST = 5
/** 始めてから答えを受け付ける時間（分）。これを過ぎたら途中でやめた扱い */
export const SKIP_TEST_TIME_LIMIT_MINUTES = 60

/** テストの状態: 受験中・合格・不合格 */
export const SKIP_TEST_STATUSES = ['in_progress', 'passed', 'failed'] as const
export type SkipTestStatus = (typeof SKIP_TEST_STATUSES)[number]

/** 合格か */
export function isSkipTestPassed(correctCount: number): boolean {
  return correctCount >= SKIP_TEST_PASS_COUNT
}

/** 1問の結果（judgeSkipTestMoves の戻り値） */
export type SkipTestJudgement =
  /** 正解（手順の最後まで正しく指した）。手順が相手の手で終わるときは reply にその手 */
  | { result: 'correct'; reply?: string }
  /** 不正解（送った手が正解の手順にない） */
  | { result: 'wrong' }
  /**
   * ここまで正しい。相手が reply を指して（pass なら指さずに）、また自分の番。
   * instruction は次の自分の手番の指示文（手順に書いてあれば。なければ undefined = 問題の指示文のまま）
   */
  | { result: 'continue'; reply: string; instruction?: string }

/**
 * 指した手（自分の手だけ。古い順）を、正解の手順（moveTree）で判定する
 *
 * レッスン画面（app/lib/lesson/sequence.ts）と同じ進め方:
 * - 自分の手は、残っている手順のどれかと同じなら正しい（moveTree は正解をすべて並べたもの）
 * - 相手の応手は、残っている手順のうち最初のものの手（同じ手の手順だけ残す）
 * - 手順が終わったかは、残っている手順のうち最初のものの長さで見る
 * - 送った手の途中で手順から外れたら wrong。手順が終わったあとにまだ手を送っていても wrong。空（[]）も wrong
 */
export function judgeSkipTestMoves(
  moveTree: unknown,
  playerMoves: readonly string[],
): SkipTestJudgement {
  const paths = normalizeMoveTree(moveTree).filter(
    (path) => path.length > 0 && path.every((step) => step.move !== ''),
  )
  if (playerMoves.length === 0 || paths.length === 0) return { result: 'wrong' }

  let active = paths.map((_, i) => i)
  const isComplete = (next: number) => {
    const first = active[0]
    return first === undefined || next >= (paths[first]?.length ?? 0)
  }

  for (const [k, move] of playerMoves.entries()) {
    const index = k * 2
    const last = k === playerMoves.length - 1
    // 自分の手
    active = active.filter((i) => paths[i]?.[index]?.move === move)
    if (active.length === 0) return { result: 'wrong' }
    if (isComplete(index + 1)) return last ? { result: 'correct' } : { result: 'wrong' }

    // 相手の手（残っている手順のうち最初のもの）
    const first = active.find((i) => paths[i]?.[index + 1] !== undefined)
    const reply = first === undefined ? undefined : paths[first]?.[index + 1]?.move
    if (reply === undefined) return { result: 'wrong' }
    active = active.filter((i) => paths[i]?.[index + 1]?.move === reply)
    if (isComplete(index + 2)) return last ? { result: 'correct', reply } : { result: 'wrong' }

    if (last) {
      const instruction = findStepInstruction(paths, active, index + 2, '')
      return { result: 'continue', reply, ...(instruction && { instruction }) }
    }
  }
  return { result: 'wrong' }
}

/** 相手の応手が「指さない」か */
export function isSkipTestPassReply(reply: string): boolean {
  return isPassMove(reply)
}

/**
 * 問題を選ぶ（乱数は外から渡す）
 *
 * - 型（patternId）ごとにまとめ、型をまんべんなく使う（同じ型ばかりにならない）
 * - 並びは やさしい順（difficulty の小さい順。同じなら選んだ順）
 * - 問題が count に足りなければ、あるだけ返す
 */
export function pickSkipTestProblems<
  T extends { id: string; patternId: string; difficulty: number },
>(pool: readonly T[], count: number, random: () => number): T[] {
  const shuffle = <X>(xs: X[]): X[] => {
    const a = [...xs]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[a[i], a[j]] = [a[j] as X, a[i] as X]
    }
    return a
  }
  const groups = new Map<string, T[]>()
  for (const p of pool) groups.set(p.patternId, [...(groups.get(p.patternId) ?? []), p])
  const queues = shuffle([...groups.values()].map(shuffle))
  const picked: T[] = []
  for (let round = 0; picked.length < count; round++) {
    let any = false
    for (const q of queues) {
      const p = q[round]
      if (!p) continue
      any = true
      if (picked.length < count) picked.push(p)
    }
    if (!any) break
  }
  return picked
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.difficulty - b.p.difficulty || a.i - b.i)
    .map(({ p }) => p)
}

// =============================================================================
// 将棋の経験（はじめてアプリを使う人に聞く）
// =============================================================================

/** 将棋の経験: はじめて・ルールは知っている・対局したことがある */
export const SHOGI_EXPERIENCES = ['beginner', 'knows_rules', 'has_played'] as const
export type ShogiExperience = (typeof SHOGI_EXPERIENCES)[number]

export function isShogiExperience(value: unknown): value is ShogiExperience {
  return typeof value === 'string' && (SHOGI_EXPERIENCES as readonly string[]).includes(value)
}

/** 飛び級テストを案内するか（ルールを知っている人と、対局したことがある人） */
export function suggestsSkipTest(experience: ShogiExperience | null | undefined): boolean {
  return experience === 'knows_rules' || experience === 'has_played'
}
