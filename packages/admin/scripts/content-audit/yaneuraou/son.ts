/**
 * 第3章「損をしない」の応用・実戦の問題を、問題作りの中でやねうら王で確かめる
 * （第2章のかわし方の evasion.ts と同じ考え方。ファイルを分けたのは、ほかの章の作業とぶつからないようにするため）
 *
 * 基準（オーナー決定。evasion.ts・strict.ts と同じ）:
 * - 正解の手が、正解でないどの手よりも 150点以上よい（勝ち負けの大きさにかかわらず）
 * - 正解でもう負け（-1500 より悪い）でない
 * - 成・不成の両方を正解にするときは、どちらも同じくらいよい（差 100点以内）
 *
 * 読むのは、自分の番の局面ごと（はじめの局面と、相手の応手のあとの局面）。
 * 結果は son.json に残す（リポジトリに入れる）。問題作りは、まずここを読む。
 * ないときだけ、やねうら王があれば sonWorker.ts を別のプロセスで動かして読み、書き足す。
 * やねうら王がない Mac では、読んでいない局面は確かめない（いつもの pnpm audit:yaneuraou・audit:strict で見る）。
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { engineMissing, isMate } from './usi'

const DIR = import.meta.dirname
export const SON_PATH = join(DIR, 'son.json')
/** 正解と、正解でない手のいちばんよい手の差 */
export const SON_MARGIN = 150
/**
 * 問題を作るときに求める差（点検の SON_MARGIN より広く取る。1局面 300万局面の読みでは、
 * 同じ局面でも読むたびに百点ほどゆれるので、点検で150点を切らないように）
 */
export const SON_SAFE = 250
/** 正解のあとの点数がこれより悪いなら、負け */
export const SON_LOST = -1500
/** 正解が2つ（成・不成）のとき、その差がこれより小さければ、両方を正解に残す */
export const SON_SAME = 50
/**
 * 成・不成の差が SON_SAME と これ の間の局面は使わない（読むたびに点数が百点ほどゆれるので、
 * 厳しい点検は「両方を正解に」、いつもの点検は「よくない方を正解から外して」と、どちらにも言われうる）
 */
export const SON_PAIR_GAP = 400
/** これより勝っている局面は、ほかの手との差を広く取る（大差だと、差が読むたびに大きくゆれる） */
export const SON_WON = 1500
export const SON_NODES = 3_000_000

export interface SonRead {
  /** 正解の手を1つずつ読んだ点数（手番の側から見た値）と読み筋（USI を空白でつなぐ。10手まで） */
  listed: { move: string; score: number; pv: string }[]
  /** 正解でない手だけ読んだ、いちばんよい手（ほかの手がなければ null） */
  other: { move: string; score: number; pv: string } | null
  nodes: number
}

/** 読み筋を1行の文字にする（son.json を biome の書式と同じにするため。配列だと1手ずつ改行される） */
const pvText = (pv: unknown) => (Array.isArray(pv) ? pv.slice(0, 10).join(' ') : String(pv ?? ''))
const normalize = (r: SonRead): SonRead => ({
  ...r,
  listed: r.listed.map((x) => ({ ...x, pv: pvText(x.pv) })),
  other: r.other ? { ...r.other, pv: pvText(r.other.pv) } : null,
})

let cache: Record<string, SonRead> | null = null
const load = () => {
  cache ??= existsSync(SON_PATH)
    ? Object.fromEntries(
        Object.entries(JSON.parse(readFileSync(SON_PATH, 'utf8')) as Record<string, SonRead>).map(
          ([k, v]) => [k, normalize(v)],
        ),
      )
    : {}
  return cache
}
const keyOf = (sfen: string, prefix: readonly string[], answers: readonly string[]) =>
  `${sfen}|${prefix.join(' ')}|${[...answers].sort().join(',')}`

/** son.json に残っている結果だけ（やねうら王は動かさない） */
export function cachedSon(
  sfen: string,
  prefix: readonly string[],
  answers: readonly string[],
): SonRead | null {
  return load()[keyOf(sfen, prefix, answers)] ?? null
}

/** 読んだ結果（なければ、やねうら王で読む。やねうら王もなければ null） */
export function readSon(
  sfen: string,
  prefix: readonly string[],
  answers: readonly string[],
): SonRead | null {
  const c = load()
  const key = keyOf(sfen, prefix, answers)
  if (c[key]) return c[key]
  if (engineMissing()) return null
  const r = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      join(DIR, 'sonWorker.ts'),
      sfen,
      prefix.length > 0 ? prefix.join(',') : '-',
      answers.join(','),
      String(SON_NODES),
    ],
    { encoding: 'utf8', maxBuffer: 1 << 20 },
  )
  if (r.status !== 0) throw new Error(`sonWorker が失敗した: ${r.stderr}`)
  const read = normalize(JSON.parse(r.stdout.trim().split('\n').pop() ?? '') as SonRead)
  c[key] = read
  const sorted = Object.fromEntries(Object.entries(c).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(SON_PATH, `${JSON.stringify(sorted, null, 2)}\n`)
  return read
}

/**
 * 読んだ結果を基準で見る。正解に残す手（成・不成の両方のうち、よい方から SON_SAME 以内）と、落ちた理由を返す。
 * 詰みの点数は、どちらも勝ち（負け）として大きな点数にそろえない（詰ませる手があるのに正解で詰まないなら落とす）
 */
export function sonJudge(r: SonRead): { keep: string[]; issue: string | null } {
  const best = Math.max(...r.listed.map((x) => x.score))
  const keep = r.listed.filter((x) => x.score >= best - SON_SAME).map((x) => x.move)
  const dropped = r.listed.filter((x) => x.score < best - SON_SAME)
  const worst = Math.min(...r.listed.filter((x) => keep.includes(x.move)).map((x) => x.score))
  if (best < SON_LOST) return { keep, issue: `やねうら王: 正解でも ${best}（もう負け）` }
  const pair = dropped.find((x) => x.score >= best - SON_PAIR_GAP)
  if (pair)
    return {
      keep,
      issue: `やねうら王: 成・不成の差（${best - pair.score}）が、どちらとも決めにくい`,
    }
  // 正解から外した成・不成の手も、正解でない手として差を見る
  const rival = Math.max(r.other?.score ?? Number.NEGATIVE_INFINITY, ...dropped.map((x) => x.score))
  if (rival > worst - SON_SAFE)
    return {
      keep,
      issue: `やねうら王: 正解でない手（${rival}）が、正解（${worst}）と同じくらいかよい`,
    }
  if (isMate(best) && best < 0) return { keep, issue: 'やねうら王: 正解でも詰まされる' }
  return { keep, issue: null }
}
