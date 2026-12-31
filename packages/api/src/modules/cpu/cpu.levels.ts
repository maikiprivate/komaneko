/**
 * サーバーの CPU（やねうら王）の強さの段階
 *
 * アプリの自作 CPU（packages/app/lib/cpu/levels.ts、いちばん強いのが「ほんき」）より上の段。
 * やねうら王はそのままだとプロより強いので、次のもので弱くする。
 * - 読む局面の数（nodes）: 少ないほど先を読まない
 * - MultiPV で候補手をいくつか出し、いちばんよい手との点数の差に応じた確率で選ぶ
 *   重みは exp(-(最善 - 点数) / 温度)。温度が高いほど、よい手以外も選ぶ
 * - 損の上限（maxLoss）: 最善よりこの点数より悪い手は選ばない（急に大きく損する手を出さない）
 *
 * 勝率（自作 CPU の「ほんき」と対局）は docs/designs/cpu-yaneuraou.md。
 */

import { MATE_SCORE, type UsiCandidate } from './usi-engine.js'

export const SERVER_CPU_LEVEL_IDS = ['oyo', 'jokyu', 'shodan'] as const
export type ServerCpuLevelId = (typeof SERVER_CPU_LEVEL_IDS)[number]

export interface ServerCpuLevel {
  id: ServerCpuLevelId
  label: string
  /** 1手で読む局面の数の上限 */
  nodes: number
  /** 候補手の数 */
  multipv: number
  /** 乱択の温度（センチポーン）。0 ならいちばんよい手 */
  temperature: number
  /** 最善よりこの点数より悪い手は選ばない */
  maxLoss: number
  /** 考える時間の上限（ミリ秒） */
  timeMs: number
}

export const SERVER_CPU_LEVELS: Record<ServerCpuLevelId, ServerCpuLevel> = {
  oyo: {
    id: 'oyo',
    label: '応用',
    nodes: 250,
    multipv: 3,
    temperature: 40,
    maxLoss: 150,
    timeMs: 1_500,
  },
  jokyu: {
    id: 'jokyu',
    label: '上級',
    nodes: 2_500,
    multipv: 3,
    temperature: 30,
    maxLoss: 120,
    timeMs: 1_500,
  },
  shodan: {
    id: 'shodan',
    label: '初段',
    nodes: 10_000,
    multipv: 2,
    temperature: 15,
    maxLoss: 60,
    timeMs: 2_000,
  },
}

export function isServerCpuLevelId(id: unknown): id is ServerCpuLevelId {
  return typeof id === 'string' && (SERVER_CPU_LEVEL_IDS as readonly string[]).includes(id)
}

/** 詰みが見えている点数（これより大きければ詰みあり） */
export const MATE_BOUND = MATE_SCORE - 1_000

export interface PickParams {
  temperature: number
  maxLoss: number
}

/**
 * 候補手（MultiPV）から1手選ぶ
 * - 詰ませられるときは、いちばん早い詰みを選ぶ
 * - 最善から maxLoss より悪い手は選ばない
 * - 残りから exp(-(最善 - 点数) / 温度) の重みで選ぶ
 */
export function pickCandidate(
  candidates: readonly UsiCandidate[],
  params: PickParams,
  rng: () => number,
): UsiCandidate | null {
  const usable = candidates.filter((c) => c.move && c.move !== 'resign' && c.move !== 'win')
  if (usable.length === 0) return null
  const best = usable.reduce((a, b) => (b.score > a.score ? b : a))
  if (best.score >= MATE_BOUND || params.temperature <= 0) return best
  const pool = usable.filter((c) => c.score >= best.score - params.maxLoss)
  const weights = pool.map((c) => Math.exp((c.score - best.score) / params.temperature))
  const total = weights.reduce((sum, w) => sum + w, 0)
  let x = rng() * total
  for (let i = 0; i < pool.length; i++) {
    x -= weights[i] ?? 0
    if (x < 0) return pool[i] ?? best
  }
  return pool[pool.length - 1] ?? best
}
