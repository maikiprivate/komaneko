/**
 * 王手のかわし方の問題を、やねうら王で厳しめに確かめる（問題作りの中から呼ぶ）
 *
 * 基準: 正解のかわし方が、正解でないどの手よりも 150点以上よい（勝ち・負けの大きさにかかわらず。
 * 詰ませる手が2つあるような「どれでも勝ち」の局面も落とす）。正解でもう負け（-1500 より悪い）でない。
 *
 * 結果は evasion.json に残す（リポジトリに入れる）。問題作りは、まずここを読む。
 * ないときだけ、やねうら王があれば evasionWorker.ts を別のプロセスで動かして読み、書き足す。
 * やねうら王がない Mac では、読んでいない局面は確かめない（いつもの pnpm audit:yaneuraou で見る）。
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { engineMissing } from './usi'

const DIR = import.meta.dirname
export const EVASION_PATH = join(DIR, 'evasion.json')
/** 正解と、正解でない手のいちばんよい手の差（これより小さいと、正解が1つに決まらない） */
export const EVASION_ENGINE_MARGIN = 150
/** 正解のあとの点数がこれより悪いなら、どうかわしても負け */
export const EVASION_LOST = -1500
export const EVASION_NODES = 3_000_000

export interface EvasionRead {
  /** 正解の手だけ読んだ点数 */
  answer: { move: string; score: number }
  /** 正解でない手だけ読んだ、いちばんよい手（ほかの手がなければ null） */
  other: { move: string; score: number } | null
  nodes: number
}

let cache: Record<string, EvasionRead> | null = null
const load = () => {
  cache ??= existsSync(EVASION_PATH)
    ? (JSON.parse(readFileSync(EVASION_PATH, 'utf8')) as Record<string, EvasionRead>)
    : {}
  return cache
}
const keyOf = (sfen: string, answers: readonly string[]) =>
  `${sfen}|${[...answers].sort().join(',')}`

/** evasion.json に残っている結果だけ（やねうら王は動かさない） */
export function cachedEvasion(sfen: string, answers: readonly string[]): EvasionRead | null {
  return load()[keyOf(sfen, answers)] ?? null
}

/** 読んだ結果（なければ、やねうら王で読む。やねうら王もなければ null） */
export function readEvasion(sfen: string, answers: readonly string[]): EvasionRead | null {
  const c = load()
  const key = keyOf(sfen, answers)
  if (c[key]) return c[key]
  if (engineMissing()) return null
  const r = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      join(DIR, 'evasionWorker.ts'),
      sfen,
      answers.join(','),
      String(EVASION_NODES),
    ],
    { encoding: 'utf8', maxBuffer: 1 << 20 },
  )
  if (r.status !== 0) throw new Error(`evasionWorker が失敗した: ${r.stderr}`)
  const read = JSON.parse(r.stdout.trim().split('\n').pop() ?? '') as EvasionRead
  c[key] = read
  const sorted = Object.fromEntries(Object.entries(c).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(EVASION_PATH, `${JSON.stringify(sorted, null, 2)}\n`)
  return read
}

/** 正解が1つにはっきり決まらない・正解でも負けなら、その理由 */
export function evasionEngineIssue(sfen: string, answers: readonly string[]): string | null {
  const r = readEvasion(sfen, answers)
  return r ? evasionReadIssue(r) : null
}

/** 読んだ結果が基準に合わないなら、その理由 */
export function evasionReadIssue(r: EvasionRead): string | null {
  if (r.answer.score < EVASION_LOST) return `やねうら王: 正解でも ${r.answer.score}（もう負け）`
  if (r.other && r.other.score > r.answer.score - EVASION_ENGINE_MARGIN)
    return `やねうら王: 正解でない ${r.other.move}（${r.other.score}）が、正解（${r.answer.score}）と同じくらいかよい`
  return null
}
