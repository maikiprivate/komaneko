/**
 * 問題の確かめ（content-audit の点検を、レッスンの生成の条件にする）
 *
 * 型の条件（reject・material）は1手か2手の浅い読みなので、相手の最善の応手まで読むと
 * 「正解のあとで駒を取られる」「ほかにもっと得な手がある」問題が残っていた。
 * ここでは content-audit/auditCore.ts の点検（駒の損得を根から5手読む探索・詰将棋のソルバー・CPU の探索）で
 * 1問を読み、落ちた項目を返す。
 *
 * 見る項目（SoundCheck）:
 * - loss: 正解の手順のあと、相手の最善の応手で駒損になる（P1-loss）
 * - nogain: 取る・得をする問題なのに、正解の手順のあとで得が残らない（P1-nogain）
 * - mated: 正解の手順のあと、自分の玉が詰まされる（P1-mated）
 * - coop: moveTree の相手の手が、相手の最善より駒2つ分以上悪い（P1-coop）
 * - better: 正解でない手のほうが、駒の損得で良い（P2-better。馬・龍の成りも数える P2-better-promo を含む）
 * - mate: 正解でない手で、正解より早いか同じ手数で詰む（P2-mate・P2-mate-alt）。
 *   詰ませる問題でないのに5手以内の詰みがあるのに正解の手で詰まない（P2-mate-long）。
 *   指示文が「王手をしても」「すぐには詰まない」なのに王手の連続で詰む（P4-mate-exists）
 * - engine: 玉が両方ある局面で、CPU の探索が正解でない手を歩2枚弱以上良いと見る（P2-engine）
 * - engineKing: 自分の玉がない寄せの局面に、下の隅に自分の玉を置いて engine と同じく読む（P2-engine-king）。
 *   駒の損得だけでは、攻めのために駒を渡す手が損に見えるので、終盤の寄せの型は loss・better の代わりにこれを使う
 *
 * 型の soundness を省略すると、指示文のねらい（goalOf）から決める:
 * - 取る・得をする（gain）: loss・nogain・mated・coop・better・mate・engine
 * - 守る・受ける（defend）: loss・mated・coop・better・mate・engine
 * - そのほか（詰ます・形を作る）: mated・coop・mate・engine
 *
 * - yaneuraou: やねうら王の判定のキャッシュ（content-audit/yaneuraou/verdicts.json）で「直すべき」、または
 *   decisions.json で「直す」と決めた問題。エンジンはここでは動かさない（pnpm audit:yaneuraou がキャッシュを作る）。
 *   型の soundness の設定によらず、いつも見る
 *
 * 確かめは withSoundness の中でだけ行う（入門 第1〜6章と飛び級テスト。ほかのコースは前のまま）。
 */

import { type BoardResult, auditProblem, goalOf } from '../content-audit/auditCore'
import { yaneuraouIssue } from '../content-audit/yaneuraou/cache'
import { strictIssue } from '../content-audit/yaneuraou/strict'
import type { Pattern, Step } from './generator'

export type SoundCheck =
  | 'loss'
  | 'nogain'
  | 'mated'
  | 'coop'
  | 'better'
  | 'mate'
  | 'engine'
  | 'engineKing'
  /** 正解と同じ得の手がほかにない（P2-equal）。型が soundness で選んだときだけ見る */
  | 'equal'

const FLAG_CHECK: Record<string, SoundCheck> = {
  'P1-loss': 'loss',
  'P1-nogain': 'nogain',
  'P1-mated': 'mated',
  'P1-coop': 'coop',
  'P2-better': 'better',
  'P2-better-promo': 'better',
  'P2-mate': 'mate',
  'P2-mate-alt': 'mate',
  'P2-mate-long': 'mate',
  'P4-mate-exists': 'mate',
  'P2-engine': 'engine',
  'P2-engine-king': 'engineKing',
  'P2-equal': 'equal',
}

const BY_GOAL: Record<ReturnType<typeof goalOf>, SoundCheck[]> = {
  gain: ['loss', 'nogain', 'mated', 'coop', 'better', 'mate', 'engine'],
  defend: ['loss', 'mated', 'coop', 'better', 'mate', 'engine'],
  mate: ['mated', 'coop', 'mate', 'engine'],
  other: ['mated', 'coop', 'mate', 'engine'],
}

let enabled = 0

/** fn の中で作る問題を確かめる */
export function withSoundness<T>(fn: () => T): T {
  enabled++
  try {
    return fn()
  } finally {
    enabled--
  }
}

export function soundnessEnabled(): boolean {
  return enabled > 0
}

/** 確かめる1問 */
export interface SoundProblem {
  sfen: string
  instruction: string
  explanation?: string
  moveTree: Step[][]
}

const cache = new Map<string, BoardResult>()

/** 1問の点検の結果（同じ問題は読み直さない） */
export function auditOf(p: SoundProblem, addKing = false): BoardResult {
  const key = `${p.sfen}|${p.instruction}|${JSON.stringify(p.moveTree)}|${addKing}`
  let r = cache.get(key)
  if (!r) {
    r = auditProblem(p, undefined, 5, { addKing })
    cache.set(key, r)
  }
  return r
}

/** 型で見る項目 */
export function checksOf(pattern: Pick<Pattern, 'soundness'>, instruction: string): SoundCheck[] {
  if (pattern.soundness === false) return []
  return pattern.soundness ?? BY_GOAL[goalOf(instruction)]
}

/** 問題が落ちた項目（点検のフラグ）。空なら通った */
export function soundIssues(
  pattern: Pick<Pattern, 'soundness'>,
  p: SoundProblem & { soundExtra?: string },
): string[] {
  if (p.soundExtra) return [p.soundExtra]
  // やねうら王の判定（content-audit/yaneuraou の verdicts.json・decisions.json）で直すべきとなった問題
  const engine = yaneuraouIssue(p)
  if (engine) return [engine]
  // 厳しい点検（content-audit/yaneuraou/strict.ts）: 正解が、正解でない手より150点以上よい・負けていない・成/不成の別解
  const strict = strictIssue(p)
  if (strict) return [strict]
  const checks = new Set(checksOf(pattern, p.instruction))
  if (checks.size === 0) return []
  const r = auditOf(p, checks.has('engineKing'))
  return r.flags.filter((f) => {
    const c = FLAG_CHECK[f]
    return c !== undefined && checks.has(c)
  })
}
