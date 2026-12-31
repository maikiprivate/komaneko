/**
 * サーバーの CPU（やねうら王）の段（応用・上級・初段）
 *
 * アプリの自作 CPU（levels.ts、いちばん強いのが「ほんき」）より上の段。
 * 考えるのはサーバー（POST /api/cpu/move）。読む量や手の選び方はサーバー側
 * （packages/api/src/modules/cpu/cpu.levels.ts）で決める。
 * 通信できないときは、自作 CPU の「ほんき」に切りかえて続けられる。
 */

import { CPU_LEVELS, type CpuLevelId, getCpuLevel } from './levels'

export const SERVER_CPU_LEVEL_IDS = ['oyo', 'jokyu', 'shodan'] as const
export type ServerCpuLevelId = (typeof SERVER_CPU_LEVEL_IDS)[number]

/** 自作 CPU の段とサーバーの段のどちらか */
export type AnyCpuLevelId = CpuLevelId | ServerCpuLevelId

/** 強さ選びの一覧・対局画面で使う段の情報 */
export interface DisplayCpuLevel {
  id: AnyCpuLevelId
  label: string
  summary: string
  description: string
  /** 強さの星（自作 CPU は1〜7。サーバーの段は8〜10） */
  stars: number
  /** サーバーで考える段か */
  server: boolean
}

export interface ServerCpuLevel extends DisplayCpuLevel {
  id: ServerCpuLevelId
  server: true
  /** 通信できないときに切りかえる自作 CPU の段 */
  fallback: CpuLevelId
}

export const SERVER_CPU_LEVELS: readonly ServerCpuLevel[] = [
  {
    id: 'oyo',
    label: '応用',
    summary: '「ほんき」に勝てる人に',
    description: 'ここからはサーバーの駒猫が考えるにゃ。「ほんき」よりひとまわり強いにゃ',
    stars: 8,
    server: true,
    fallback: 'honki',
  },
  {
    id: 'jokyu',
    label: '上級',
    summary: '囲いと攻めがわかる人に',
    description: 'サーバーの駒猫が考えるにゃ。駒の取り合いでほとんど損をしないにゃ',
    stars: 9,
    server: true,
    fallback: 'honki',
  },
  {
    id: 'shodan',
    label: '初段',
    summary: '初段をめざす人に',
    description: 'サーバーの駒猫がしっかり読むにゃ。初段をめざす人の練習相手にゃ',
    stars: 10,
    server: true,
    fallback: 'honki',
  },
]

export function isServerCpuLevelId(id: string | undefined): id is ServerCpuLevelId {
  return SERVER_CPU_LEVELS.some((level) => level.id === id)
}

export function getServerCpuLevel(id: ServerCpuLevelId): ServerCpuLevel {
  return SERVER_CPU_LEVELS.find((level) => level.id === id) ?? SERVER_CPU_LEVELS[0]
}

/** 段の情報（サーバーの段も、自作 CPU の段も）。知らない id なら自作 CPU のいちばん弱い段 */
export function getDisplayCpuLevel(id: string | undefined): DisplayCpuLevel {
  if (isServerCpuLevelId(id)) return getServerCpuLevel(id)
  const level = getCpuLevel(id)
  return { ...level, server: false }
}

/** 星の最大（一覧の星の数） */
export const MAX_CPU_STARS = CPU_LEVELS.length + SERVER_CPU_LEVELS.length
