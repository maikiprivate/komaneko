/**
 * やねうら王の判定のキャッシュと、人が決めた扱い（リポジトリに入れる）
 *
 * - verdicts.json: 問題（局面・正解の手順・指示文）ごとの判定。audit.ts が書く
 * - decisions.json: 要確認・直すべきの問題を人が見て決めた扱い（fix = 直す、keep = このままでよい）と理由
 *
 * 問題作りの確かめ（lesson-autogen/soundness.ts）は、この2つだけを読む（エンジンは動かさない）。
 * そのため、やねうら王が入っていない Mac でも、同じシードなら同じ問題ができる。
 */

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Step, stepMove } from '../sources'
import type { Finding, Level } from './judge'

const DIR = import.meta.dirname
export const VERDICTS_PATH = join(DIR, 'verdicts.json')
export const DECISIONS_PATH = join(DIR, 'decisions.json')

export interface CachedVerdict {
  /** 局面（読みやすさのため） */
  sfen: string
  level: Level
  kings: 'both' | 'one-added' | 'none'
  /** 指摘（level が ok でないもの） */
  findings: Pick<Finding, 'kind' | 'level' | 'ply' | 'text'>[]
  /** 最後に見つけた場所 */
  where: string
  /** 読み方（評価ファイルと1局面の局面の数） */
  how: string
}

export interface Decision {
  decision: 'fix' | 'keep'
  reason: string
  where: string
  sfen: string
}

export interface KeyProblem {
  sfen: string
  instruction: string
  moveTree: Step[][]
}

/** 問題のかぎ（局面・正解の手順・指示文から決まる） */
export function problemKey(p: KeyProblem): string {
  const tree = p.moveTree.map((path) => path.map(stepMove).join(' ')).join(' / ')
  return createHash('sha1').update(`${p.sfen}|${tree}|${p.instruction}`).digest('hex').slice(0, 16)
}

const readJson = <T>(path: string): Record<string, T> =>
  existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, T>) : {}

let verdicts: Record<string, CachedVerdict> | null = null
let decisions: Record<string, Decision> | null = null

export function loadVerdicts(): Record<string, CachedVerdict> {
  verdicts ??= readJson<CachedVerdict>(VERDICTS_PATH)
  return verdicts
}

export function loadDecisions(): Record<string, Decision> {
  decisions ??= readJson<Decision>(DECISIONS_PATH)
  return decisions
}

const sorted = <T>(o: Record<string, T>) =>
  Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)))

export function saveVerdicts(v: Record<string, CachedVerdict>) {
  verdicts = v
  writeFileSync(VERDICTS_PATH, `${JSON.stringify(sorted(v), null, 2)}\n`)
}

/**
 * 問題作りで使う: この問題を差し替えるべきか。
 * decisions で fix と決めたもの、または判定が「直すべき」で keep と決めていないもの
 */
export function yaneuraouIssue(p: KeyProblem): string | null {
  const key = problemKey(p)
  const d = loadDecisions()[key]
  if (d?.decision === 'keep') return null
  if (d?.decision === 'fix') return `YANEURAOU-fix（${d.reason}）`
  const v = loadVerdicts()[key]
  if (v?.level === 'fix')
    return `YANEURAOU-fix（${v.findings.find((f) => f.level === 'fix')?.kind ?? ''}）`
  return null
}
