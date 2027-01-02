/**
 * 第7章「戦法」の手順の問題（基本）を、やねうら王で確かめる
 *
 * 定跡の手（正解）と、正解でない手のいちばんよい手を読み（content-audit/yaneuraou/choiceWorker.ts をそのまま使う）、
 * 定跡の手がはっきり悪い局面（ほかの手が SENPO_WORSE 点以上よい・定跡の手で -400 より悪い）を使わない。
 * レビュー（kojuku-intro-review.md の第7章）の「後手が不自然な手を指した局面で、正解が実戦では悪い手」を防ぐ。
 *
 * 読んだ結果は patterns/senpoReads.json に残す（リポジトリに入れる。ほかの作業のキャッシュにはさわらない）。
 * やねうら王がない Mac では、読んでいない局面は確かめない（null）。
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ChoiceRead } from '../content-audit/yaneuraou/choice'
import { engineMissing } from '../content-audit/yaneuraou/usi'

export const SENPO_READS_PATH = join(import.meta.dirname, 'patterns/senpoReads.json')
const WORKER = join(import.meta.dirname, '../content-audit/yaneuraou/choiceWorker.ts')
const JUDGE_WORKER = join(import.meta.dirname, 'senpoJudgeWorker.ts')
// audit:yaneuraou と同じ深さで読む（浅く読むと、点検で要確認になる局面を見落とす）
const NODES = 3_000_000
/** 定跡の手より、ほかの手がこの点以上よければ使わない */
export const SENPO_WORSE = 100
/** 定跡の手で、この点より悪ければ使わない */
export const SENPO_FLOOR = -400

let cache: Record<string, ChoiceRead> | null = null
const load = () => {
  cache ??= existsSync(SENPO_READS_PATH)
    ? (JSON.parse(readFileSync(SENPO_READS_PATH, 'utf8')) as Record<string, ChoiceRead>)
    : {}
  return cache
}

/** 定跡の手 plan と、ほかのいちばんよい手を読んだ結果（なければ読む。やねうら王もなければ null） */
export function readSenpo(sfen: string, plan: string): ChoiceRead | null {
  const c = load()
  const key = `${sfen}|${plan}|${NODES}`
  if (c[key]) return c[key]
  if (engineMissing()) return null
  const r = spawnSync(process.execPath, ['--import', 'tsx', WORKER, sfen, plan, String(NODES)], {
    encoding: 'utf8',
    maxBuffer: 1 << 20,
  })
  if (r.status !== 0) throw new Error(`choiceWorker が失敗した: ${r.stderr}`)
  const read = JSON.parse(r.stdout.trim().split('\n').pop() ?? '') as ChoiceRead
  c[key] = read
  const sorted = Object.fromEntries(Object.entries(c).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(SENPO_READS_PATH, `${JSON.stringify(sorted, null, 2)}\n`)
  return read
}

export interface SenpoJudge {
  level: string
  texts: string[]
}

/** audit:yaneuraou と同じ読みと判定（なければ読む。やねうら王もなければ null） */
export function judgeSenpo(sfen: string, plan: string, instruction: string): SenpoJudge | null {
  const c = load() as unknown as Record<string, SenpoJudge>
  const key = `judge|${sfen}|${plan}|${instruction}`
  if (c[key]) return c[key]
  if (engineMissing()) return null
  const r = spawnSync(
    process.execPath,
    ['--import', 'tsx', JUDGE_WORKER, sfen, plan, instruction],
    {
      encoding: 'utf8',
      maxBuffer: 1 << 20,
    },
  )
  if (r.status !== 0) throw new Error(`senpoJudgeWorker が失敗した: ${r.stderr}`)
  const read = JSON.parse(r.stdout.trim().split('\n').pop() ?? '') as SenpoJudge
  c[key] = read
  const sorted = Object.fromEntries(Object.entries(c).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(SENPO_READS_PATH, `${JSON.stringify(sorted, null, 2)}\n`)
  return read
}

/**
 * 定跡の手がはっきり悪ければ、その理由。
 * instruction を渡すと、audit:yaneuraou と同じ判定でも確かめる（要確認・直すべきになる局面を使わない）
 */
export function senpoEngineIssue(sfen: string, plan: string, instruction?: string): string | null {
  if (instruction) {
    const j = judgeSenpo(sfen, plan, instruction)
    if (j && j.level !== 'ok') return `やねうら王の点検で ${j.level}（${j.texts[0] ?? ''}）`
  }
  const r = readSenpo(sfen, plan)
  if (!r) return null
  const a = r.answers[0]
  if (!a) return 'やねうら王で定跡の手が読めない'
  if (a.score < SENPO_FLOOR) return `定跡の手で ${a.score}（${SENPO_FLOOR} より悪い）`
  if (r.other && r.other.score - a.score >= SENPO_WORSE)
    return `正解でない ${r.other.move}（${r.other.score}）が、定跡の手（${a.score}）より ${SENPO_WORSE} 点以上よい`
  return null
}
