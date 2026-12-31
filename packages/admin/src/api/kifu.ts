/**
 * 参考棋譜 管理APIクライアント（手元だけ。docs/designs/kifu-collection.md）
 */

import { apiRequest, apiRequestJson } from './client'
import type { PagePagination } from './users'

export type KifuStyle = 'ibisha' | 'naka' | 'shiken' | 'sankan' | 'mukai' | 'furi_other'
export type KifuMatchup = 'aiibisha' | 'taikou' | 'aifuri'
export type KifuCastle =
  | 'fune'
  | 'kata_mino'
  | 'hon_mino'
  | 'taka_mino'
  | 'gin_kanmuri'
  | 'kimura_mino'
  | 'kin_musou'
  | 'yagura'
  | 'anaguma'
export type KifuResult = 'sente' | 'gote' | 'draw' | 'unknown'
export type KifuSource = 'floodgate' | 'manual' | 'yaneuraou'
export type KifuAttack = 'bougin' | 'naname_bougin' | 'hayakuri' | 'hayashikake' | 'koshikake'
export type KifuSide = 'any' | 'sente' | 'gote'
export type KifuSort = 'newest' | 'oldest' | 'longest' | 'shortest'

export interface KifuSummary {
  id: string
  source: KifuSource
  sourceRef: string | null
  sourceNote: string
  moveCount: number
  result: KifuResult
  endReason: string
  senteName: string
  goteName: string
  senteRate: number | null
  goteRate: number | null
  playedAt: string | null
  senteStyle: KifuStyle | null
  goteStyle: KifuStyle | null
  matchup: KifuMatchup | null
  senteCastle: KifuCastle | null
  goteCastle: KifuCastle | null
  senteCastlePly: number | null
  goteCastlePly: number | null
  /** 攻め方（居飛車の側だけ。自動で決めた目安） */
  senteAttack: KifuAttack | null
  goteAttack: KifuAttack | null
  /** やねうら王で作った棋譜（source = yaneuraou）だけ: 戦法と作り方 */
  strategy: string | null
  strategyLabel: string
  genMethod: string
  genNodes: number | null
  genEval: string
  genSeed: number | null
  tags: string[]
  note: string
  createdAt: string
}

export interface KifuReplayStep {
  ply: number
  usi: string | null
  label: string
  sfen: string
}

export interface KifuDetail extends KifuSummary {
  startSfen: string
  moves: string[]
  replay: KifuReplayStep[]
}

export interface KifuListQuery {
  page: number
  perPage: number
  source?: KifuSource
  style?: KifuStyle
  styleSide: KifuSide
  matchup?: KifuMatchup
  castle?: KifuCastle
  castleSide: KifuSide
  attack?: KifuAttack
  attackSide: KifuSide
  /** やねうら王で作った棋譜の戦法（key） */
  strategy?: string
  minMoves?: number
  maxMoves?: number
  /** レーティング（両者とも） */
  minRate?: number
  maxRate?: number
  from?: string
  to?: string
  result?: KifuResult
  q?: string
  sort: KifuSort
}

export interface KifuCounts {
  total: number
  bySource: Partial<Record<KifuSource, number>>
}

export interface KifuPreview {
  format: string
  startSfen: string
  moveCount: number
  result: KifuResult
  endReason: string
  senteName: string
  goteName: string
  playedAt: string | null
  classification: Pick<
    KifuSummary,
    | 'senteStyle'
    | 'goteStyle'
    | 'matchup'
    | 'senteCastle'
    | 'goteCastle'
    | 'senteCastlePly'
    | 'goteCastlePly'
    | 'senteAttack'
    | 'goteAttack'
  >
  duplicateId: string | null
}

/** 一覧の条件をクエリ文字列にする（既定値は入れない） */
export function kifuQueryString(query: KifuListQuery): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === '') continue
    if (key === 'styleSide' || key === 'castleSide' || key === 'attackSide') {
      if (value === 'any') continue
    }
    params.set(key, String(value))
  }
  return params.toString()
}

export function getKifuList(query: KifuListQuery) {
  return apiRequestJson<{ data: KifuSummary[]; pagination: PagePagination }>(
    `/api/admin/kifu?${kifuQueryString(query)}`,
  )
}

export function getKifuCounts() {
  return apiRequest<KifuCounts>('/api/admin/kifu/counts')
}

export interface KifuStrategyCount {
  strategy: string
  strategyLabel: string
  count: number
}

/** やねうら王で作った棋譜の戦法ごとの数（一覧の絞り込みの選択肢） */
export function getKifuStrategies() {
  return apiRequest<KifuStrategyCount[]>('/api/admin/kifu/strategies')
}

export function getKifu(id: string) {
  return apiRequest<KifuDetail>(`/api/admin/kifu/${encodeURIComponent(id)}`)
}

export function previewKifu(text: string) {
  return apiRequest<KifuPreview>('/api/admin/kifu/preview', {
    method: 'POST',
    body: JSON.stringify({ text }),
  })
}

export function createKifu(input: {
  text: string
  sourceNote: string
  tags: string[]
  note: string
}) {
  return apiRequest<KifuSummary>('/api/admin/kifu', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function deleteKifu(id: string) {
  return apiRequest<{ success: boolean }>(`/api/admin/kifu/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
