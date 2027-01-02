/**
 * 受けの問題など「正解の手が、ほかのどの手よりはっきりよく、正解で負けていない」ことを、
 * やねうら王で確かめる（問題作りの中から呼ぶ。evasion.ts の、正解が2つ以上ある版）
 *
 * 正解の手を1つずつ読み（answers）、正解でない手（成・不成のちがいだけの手は正解と同じに見る）の
 * いちばんよい手（other）も読む。読み筋（pv）は解説に相手の次の手を書くのに使う。
 *
 * 結果は choice.json に残す（リポジトリに入れる）。問題作りは、まずここを読む。
 * ないときだけ、やねうら王があれば choiceWorker.ts を別のプロセスで動かして読み、書き足す。
 * やねうら王がない Mac では、読んでいない局面は null（問題作りはその局面を使わない）。
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { encodeUsi, parseSfen, toJapanese, toPosition } from '../engine'
import { engineMissing } from './usi'

const DIR = import.meta.dirname
export const CHOICE_PATH = join(DIR, 'choice.json')
export const CHOICE_NODES = 2_000_000

export interface ChoiceRead {
  answers: { move: string; score: number; pv: string[] }[]
  other: { move: string; score: number; pv: string[] } | null
  nodes: number
}

/** 読みのキャッシュ（ファイルごと） */
const caches = new Map<string, Record<string, ChoiceRead>>()
const load = (path: string) => {
  let c = caches.get(path)
  if (!c) {
    c = existsSync(path)
      ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, ChoiceRead>)
      : {}
    caches.set(path, c)
  }
  return c
}
const keyOf = (sfen: string, answers: readonly string[]) =>
  `${sfen}|${[...answers].sort().join(',')}`

/**
 * 読んだ結果（なければ、やねうら王で読む。やねうら王もなければ null）。
 * path: 読みを残すファイル（既定 choice.json。章ごとにファイルを分けると、同時に作業してもぶつからない）
 */
export function readChoice(
  sfen: string,
  answers: readonly string[],
  opts: { path?: string } = {},
): ChoiceRead | null {
  const path = opts.path ?? CHOICE_PATH
  const c = load(path)
  const key = keyOf(sfen, answers)
  if (c[key]) return c[key]
  if (engineMissing()) return null
  const r = spawnSync(
    process.execPath,
    [
      '--import',
      'tsx',
      join(DIR, 'choiceWorker.ts'),
      sfen,
      answers.join(','),
      String(CHOICE_NODES),
    ],
    { encoding: 'utf8', maxBuffer: 1 << 20 },
  )
  if (r.status !== 0) throw new Error(`choiceWorker が失敗した: ${r.stderr}`)
  const read = JSON.parse(r.stdout.trim().split('\n').pop() ?? '') as ChoiceRead
  c[key] = read
  const sorted = Object.fromEntries(Object.entries(c).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(path, `${JSON.stringify(sorted, null, 2)}\n`)
  return read
}

/**
 * 正解を、やねうら王の点数でしぼる: 最善の正解から margin 以内の正解だけを残す。
 * 残した正解のいちばん悪い手が、正解でないどの手（しぼって外した正解も含む）より margin 以上よく、
 * 最善の正解が minScore 以上なら、残した正解と読みを返す。合わなければ理由
 */
export function choiceVerdict(
  r: ChoiceRead,
  /** keepWithin: 正解に残すのは、いちばんよい正解からこの点以内（既定は margin と同じ） */
  opts: { margin: number; minScore: number; keepWithin?: number },
): { ok: true; answers: ChoiceRead['answers'] } | { ok: false; reason: string } {
  const sorted = [...r.answers].sort((a, b) => b.score - a.score)
  const best = sorted[0]
  if (!best) return { ok: false, reason: '正解の手が読めない' }
  if (best.score < opts.minScore)
    return { ok: false, reason: `正解でも ${best.score}（${opts.minScore} より悪い）` }
  const within = opts.keepWithin ?? opts.margin
  const kept = sorted.filter((a) => a.score >= best.score - within)
  const dropped = sorted.filter((a) => a.score < best.score - within)
  const worst = kept[kept.length - 1]
  const rivals = [...dropped, ...(r.other ? [r.other] : [])]
  const rival = rivals.sort((a, b) => b.score - a.score)[0]
  if (rival && rival.score > worst.score - opts.margin)
    return {
      ok: false,
      reason: `正解でない ${rival.move}（${rival.score}）が、正解 ${worst.move}（${worst.score}）と同じくらいかよい`,
    }
  return { ok: true, answers: kept }
}

/** USI の手順を棋譜の文字（▲２八龍 △同 金 のような「同」も使う）にする */
export function kifuLine(sfen: string, moves: readonly string[]): string[] {
  const pos = toPosition(parseSfen(sfen))
  const out: string[] = []
  let lastTo = ''
  for (const u of moves) {
    const m = encodeUsi(u)
    const ja = toJapanese(pos, m)
    const to = u.includes('*') ? u.slice(2, 4) : u.slice(2, 4)
    const mark = pos.side === 0 ? '▲' : '△'
    out.push(`${mark}${to === lastTo ? `同${ja.slice(2)}` : ja}`)
    lastTo = to
    pos.doMove(m)
  }
  return out
}
