/**
 * 難しさの物差しと「難しさの確かめ」（docs/plans/lesson-volume-up.md の2・4・7）
 *
 * 応用・実戦の型（Pattern.level が applied / real）の問題は、生成の中でここの確かめに通るものだけを採る:
 * - 候補の手が12以上（成る・成らないは1つと数える）
 * - まぎれの手（正解でない「取る手」か「王手」）が1つ以上
 * - 「取れば正解」でない（取れるいちばん高い駒を取る手が、どれも正解になっている形にしない）
 * - 指示文が手を言わない（駒の名前と動く向きの両方を言わない）
 *
 * 物差し（measure）は、生成のレポート・テストでも使う。
 */

import { applyMove } from '../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../src/lib/shogi/rules'
import type { PieceType } from '../../src/lib/shogi/types'
import type { LegalMove, PatternContext, Step } from './generator'

/** 駒の価値（第3章と同じ。成駒は元の駒、馬・龍は角・飛と同じ） */
const VALUE: Record<PieceType, number> = {
  fu: 1,
  kyo: 3,
  kei: 4,
  gin: 5,
  kin: 6,
  kaku: 8,
  hi: 10,
  ou: 100,
  to: 1,
  narikyo: 3,
  narikei: 4,
  narigin: 5,
  uma: 8,
  ryu: 10,
}

/** 候補の手の数の下限 */
export const MIN_CANDIDATES = 12

/** 手の考え方（成る・成らないのちがいはまとめる） */
export function moveIdea(m: LegalMove): string {
  return m.move.type === 'drop'
    ? `drop-${m.move.piece}-${m.move.to.row},${m.move.to.col}`
    : `move-${m.move.from.row},${m.move.from.col}-${m.move.to.row},${m.move.to.col}`
}

export interface Measure {
  /** 候補の手（成る・成らないは1つ） */
  candidates: number
  /** 正解の手（成る・成らないは1つ） */
  correct: number
  /** 王手になる手（成る・成らないは1つ） */
  checks: number
  /** まぎれの手（正解でない、取る手か王手。成る・成らないは1つ） */
  decoys: number
  /** 取れるいちばん高い駒を取る手が、どれも正解 */
  greedyCapture: boolean
  /** 指示文が手（駒と向き）を言う */
  instructionTellsMove: boolean
}

const PIECE_WORD = /(歩|香|桂|銀|金|角|飛車|龍|馬|と金)(を|で)/
const DIRECTION_WORD = /(まっすぐ|斜め|1つ前|一つ前|へ振|右へ|左へ|前へ|後ろへ|真後ろ|横へ)/

export function instructionTellsMove(instruction: string): boolean {
  return PIECE_WORD.test(instruction) && DIRECTION_WORD.test(instruction)
}

/** 1問の物差し（正解は moveTree の1手目） */
export function measure(ctx: PatternContext, moveTree: Step[][], instruction: string): Measure {
  const first = new Set(moveTree.map((seq) => (typeof seq[0] === 'string' ? seq[0] : seq[0].move)))
  const isCorrect = (m: LegalMove) => first.has(m.sfen)
  const ideas = new Map<string, LegalMove[]>()
  for (const m of ctx.legal) ideas.set(moveIdea(m), [...(ideas.get(moveIdea(m)) ?? []), m])
  const captured = (m: LegalMove) => {
    const t = ctx.state.board[m.move.to.row][m.move.to.col]
    return t?.owner === 'gote' ? t.type : null
  }
  const checks = new Set<string>()
  const decoys = new Set<string>()
  for (const [idea, ms] of ideas) {
    const gives = ms.some((m) => isCheck(applyMove(ctx.state, m.move).board, 'gote'))
    if (gives) checks.add(idea)
    if (!ms.some(isCorrect) && (gives || captured(ms[0]))) decoys.add(idea)
  }
  const captures = ctx.legal.filter((m) => captured(m))
  const top = Math.max(0, ...captures.map((m) => VALUE[captured(m) as PieceType]))
  const greedy = captures.filter((m) => VALUE[captured(m) as PieceType] === top)
  return {
    candidates: ideas.size,
    correct: new Set(ctx.legal.filter(isCorrect).map(moveIdea)).size,
    checks: checks.size,
    decoys: decoys.size,
    greedyCapture: greedy.length > 0 && greedy.every(isCorrect),
    instructionTellsMove: instructionTellsMove(instruction),
  }
}

/** 応用・実戦の問題が「難しさの確かめ」に落ちた理由（空なら通った） */
export function difficultyIssues(
  ctx: PatternContext,
  moveTree: Step[][],
  instruction: string,
  minCandidates = MIN_CANDIDATES,
): string[] {
  const m = measure(ctx, moveTree, instruction)
  const issues: string[] = []
  if (m.candidates < minCandidates) issues.push(`候補の手が${minCandidates}より少ない`)
  if (m.decoys === 0) issues.push('まぎれの手（取る手・王手）がない')
  if (m.greedyCapture) issues.push('いちばん高い駒を取れば正解')
  if (m.instructionTellsMove) issues.push('指示文が手を言っている')
  return issues
}
