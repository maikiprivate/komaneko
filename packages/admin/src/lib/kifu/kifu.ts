/**
 * 参考棋譜の画面の決まり（名前の表・URL の条件・盤の最後の手・メニューを出すか）
 */

import type {
  KifuAttack,
  KifuCastle,
  KifuListQuery,
  KifuMatchup,
  KifuResult,
  KifuSide,
  KifuSort,
  KifuSource,
  KifuStyle,
  KifuSummary,
} from '../../api/kifu'
import { API_ENV, type ApiEnv, isProductionApi } from '../safety/apiEnv'
import type { Position } from '../shogi/types'

export const KIFU_PER_PAGE = 50

export const STYLE_LABELS: Record<KifuStyle, string> = {
  ibisha: '居飛車',
  naka: '中飛車',
  shiken: '四間飛車',
  sankan: '三間飛車',
  mukai: '向かい飛車',
  furi_other: 'その他の振り飛車',
}

export const MATCHUP_LABELS: Record<KifuMatchup, string> = {
  aiibisha: '相居飛車',
  taikou: '対抗形',
  aifuri: '相振り飛車',
}

export const CASTLE_LABELS: Record<KifuCastle, string> = {
  fune: '舟囲い',
  kata_mino: '片美濃',
  hon_mino: '本美濃',
  taka_mino: '高美濃',
  gin_kanmuri: '銀冠',
  kimura_mino: '木村美濃',
  kin_musou: '金無双',
  yagura: '矢倉',
  anaguma: '穴熊',
}

export const ATTACK_LABELS: Record<KifuAttack, string> = {
  bougin: '棒銀',
  naname_bougin: '斜め棒銀',
  hayakuri: '早繰り銀',
  hayashikake: '４五歩早仕掛け',
  koshikake: '腰掛け銀',
}

export const RESULT_LABELS: Record<KifuResult, string> = {
  sente: '先手勝ち',
  gote: '後手勝ち',
  draw: '引き分け',
  unknown: 'わからない',
}

export const END_REASON_LABELS: Record<string, string> = {
  resign: '投了',
  timeout: '時間切れ',
  sennichite: '千日手',
  illegal: '反則',
  max_moves: '手数の上限',
  jishogi: '入玉',
  mate: '詰み',
  abort: '中断',
  draw: '引き分け',
}

export const SOURCE_LABELS: Record<KifuSource, string> = {
  floodgate: 'Floodgate',
  manual: '手で入力',
  yaneuraou: 'やねうら王（自作）',
}

export const SIDE_LABELS: Record<KifuSide, string> = {
  any: 'どちらか',
  sente: '先手',
  gote: '後手',
}

export const SORT_LABELS: Record<KifuSort, string> = {
  newest: '新しい順',
  oldest: '古い順',
  longest: '手数の多い順',
  shortest: '手数の少ない順',
}

const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as T[]

function pick<T extends string>(labels: Record<T, string>, value: string | null): T | undefined {
  return keysOf(labels).find((k) => k === value)
}

function intOf(value: string | null, min: number): number | undefined {
  if (value === null || value.trim() === '') return undefined
  const n = Number(value)
  return Number.isInteger(n) && n >= min ? n : undefined
}

const dateOf = (value: string | null) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined

/** 戦法の key（英小文字・数字・ハイフン）。それ以外は無視する */
const strategyOf = (value: string | null) =>
  value && /^[a-z0-9-]{1,60}$/.test(value) ? value : undefined

/** URL のクエリから一覧の条件を読む（知らない値は無視する） */
export function parseKifuQuery(params: URLSearchParams): KifuListQuery {
  const q = params.get('q')?.trim() || undefined
  return {
    page: intOf(params.get('page'), 1) ?? 1,
    perPage: KIFU_PER_PAGE,
    source: pick(SOURCE_LABELS, params.get('source')),
    style: pick(STYLE_LABELS, params.get('style')),
    styleSide: pick(SIDE_LABELS, params.get('styleSide')) ?? 'any',
    matchup: pick(MATCHUP_LABELS, params.get('matchup')),
    castle: pick(CASTLE_LABELS, params.get('castle')),
    castleSide: pick(SIDE_LABELS, params.get('castleSide')) ?? 'any',
    attack: pick(ATTACK_LABELS, params.get('attack')),
    attackSide: pick(SIDE_LABELS, params.get('attackSide')) ?? 'any',
    strategy: strategyOf(params.get('strategy')),
    minMoves: intOf(params.get('minMoves'), 0),
    maxMoves: intOf(params.get('maxMoves'), 0),
    minRate: intOf(params.get('minRate'), -10000),
    maxRate: intOf(params.get('maxRate'), -10000),
    from: dateOf(params.get('from')),
    to: dateOf(params.get('to')),
    result: pick(RESULT_LABELS, params.get('result')),
    q,
    sort: pick(SORT_LABELS, params.get('sort')) ?? 'newest',
  }
}

/** 絞り込みの条件が1つでもあるか */
export function hasKifuFilter(query: KifuListQuery): boolean {
  return Boolean(
    query.source ||
      query.style ||
      query.matchup ||
      query.castle ||
      query.attack ||
      query.strategy ||
      query.minMoves !== undefined ||
      query.maxMoves !== undefined ||
      query.minRate !== undefined ||
      query.maxRate !== undefined ||
      query.from ||
      query.to ||
      query.result ||
      query.q,
  )
}

/** 戦型の表示（決まっていなければ「—」） */
export const styleLabel = (s: KifuStyle | null) => (s ? STYLE_LABELS[s] : '—')
export const castleLabel = (c: KifuCastle | null) => (c ? CASTLE_LABELS[c] : '—')
export const attackLabel = (a: KifuAttack | null) => (a ? ATTACK_LABELS[a] : '—')

/** 結果の表示（先手勝ち・投了 など） */
export function resultLabel(k: Pick<KifuSummary, 'result' | 'endReason'>): string {
  const reason = END_REASON_LABELS[k.endReason] ?? k.endReason
  const result = RESULT_LABELS[k.result]
  if (k.result === 'draw') return reason || result
  return reason ? `${result}（${reason}）` : result
}

/** USI の手 → 盤の最後の手（動かした元と先。駒打ちは先だけ） */
export function lastMoveOf(usi: string | null): { from?: Position; to: Position } | null {
  if (!usi) return null
  const square = (s: string): Position | null => {
    const file = Number(s[0])
    const rank = s.charCodeAt(1) - 96
    if (!(file >= 1 && file <= 9 && rank >= 1 && rank <= 9)) return null
    return { row: rank - 1, col: 9 - file }
  }
  const to = square(usi.slice(2, 4))
  if (!to) return null
  if (usi[1] === '*') return { to }
  const from = square(usi.slice(0, 2))
  return from ? { from, to } : null
}

/**
 * 参考棋譜のメニューを出すか（本番の API につないでいるときは出さない。
 * 参考棋譜は手元だけで使う。API 側も本番では出さない）
 */
export function isKifuMenuEnabled(env: ApiEnv = API_ENV): boolean {
  return !isProductionApi(env)
}
