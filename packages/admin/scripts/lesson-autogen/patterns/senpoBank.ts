/**
 * 第7章「戦法」の応用・実戦の局面集（senpoBank.json）の形と読み込み
 *
 * 局面集は senpoMine.ts がやねうら王で掘って書く。問題作り（senpoApplied.ts）は読むだけ。
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Senpo } from './senpoPatterns'

export const SENPO_BANK_PATH = join(import.meta.dirname, 'senpoBank.json')

export interface BankRead {
  move: string
  score: number
  pv: string[]
}

export interface SenpoBankEntry {
  /** 問題の局面（先手番） */
  sfen: string
  senpo: Senpo
  /** 初期配置からの手順（先手・後手の交互） */
  line: string[]
  /** ▲正解 △相手の最善 ▲次の正解（3手目がはっきり1つに決まらないときは ▲正解 △相手の最善 の2手） */
  moves: string[]
  /** 1手目: 正解・正解でないいちばんよい手 */
  first: { answer: BankRead; other: BankRead }
  /** 2手目（相手）: 最善と2番目 */
  reply: { best: BankRead; second: BankRead | null }
  /** 3手目: 正解・正解でないいちばんよい手（3手の問題だけ） */
  third?: { answer: BankRead; other: BankRead }
  /** 2手の問題の、3手目のやねうら王のいちばんよい手（解説に使うだけ。正解にはしない） */
  follow?: BankRead
  nodes: number
  /** まぎれの手（1手目の、正解でない取る手・王手）と、その読み筋（解説に「何をされるか」を書くのに使う） */
  decoys?: BankRead[]
  /** 局面集に入れたあと、問題の形で audit:yaneuraou と同じ判定をした結果（ok など） */
  prescreened?: string
  /** 使わない（理由）。点検で要確認になったときなど */
  skip?: string
}

let cache: SenpoBankEntry[] | null = null
export function loadSenpoBank(): SenpoBankEntry[] {
  cache ??= existsSync(SENPO_BANK_PATH)
    ? (JSON.parse(readFileSync(SENPO_BANK_PATH, 'utf8')) as SenpoBankEntry[])
    : []
  return cache
}
