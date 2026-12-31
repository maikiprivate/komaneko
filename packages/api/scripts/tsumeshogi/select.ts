/**
 * 詰将棋の元データから、駒猫で出す問題を選ぶ
 *
 *   pnpm exec tsx scripts/tsumeshogi/select.ts --count 100 --moves 3,5,7
 *
 * 選び方:
 * 1. 元データから無作為に --pool 行を取る（乱数の種 --seed。同じ種なら同じ結果）
 * 2. 持ち駒の枚数で先にふるう（読むのが重いので、明らかに向かないものは読まない）
 * 3. ソルバーで確かめる（analyze.ts）。合格の条件:
 *    - ちょうどその手数で詰む（もっと短く詰まない。無駄合も1手と数える）
 *    - 本手順の攻め方の手が、最後の1手を除いてすべて1通り（初手の別解なし）
 *    - アプリの詰将棋画面と同じ進め方（玉方はアプリの応手）で、ちょうどその手数で詰む
 *      （アプリの玉方が弱くて早く詰んでしまう問題は外す）
 *    - はじめの局面で、攻め方の玉に王手がかかっていない（実戦の終盤から取った局面には、攻め方の玉が
 *      王手されたままのものがある。詰将棋としてはありえない形）
 *    - 詰将棋のルールどおり（無駄合を数えない。ruleSolver.ts）でも、ちょうどその手数で詰み、
 *      途中の攻め方の手が1通り（無駄合のせいで短くなる問題・無駄合を除くと余詰がある問題は外す）
 * 4. 「簡単さの目安」（difficultyScore）の小さい順に並べ、先頭から --count 問を取る
 *
 * 出力（--out、既定 scripts/tsumeshogi/output/selected/）:
 *   mate{N}.json            … 選んだ問題（並び順＝問題番号の順。本手順・アプリでの手順・目安つき）
 *   backup-tsumeshogi.json  … 管理画面の「詰将棋インポート（ファイルアップロード）」でそのまま取り込める形式
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { type Analysis, type LineMove, type Metrics, analyzeLine, toSenteToMove } from './analyze'
import { appIsCheck, appParseSfen } from './appBridge'
import { analyzeRule } from './ruleSolver'
import { DEFAULT_SOURCE_DIR, createRng, loadLines, sampleIndices, sourceFile } from './source'

export interface SelectCriteria {
  /** 攻め方の持ち駒の枚数の上限 */
  maxAttackerHand: number
  /** 玉方の持ち駒の枚数の上限 */
  maxDefenderHand: number
}

export const DEFAULT_CRITERIA: SelectCriteria = {
  maxAttackerHand: 4,
  maxDefenderHand: 8,
}

export interface SelectedProblem {
  /** 何番目に簡単か（1 始まり。取り込むときの問題番号の順） */
  rank: number
  sfen: string
  moveCount: number
  /** 元データの行番号（0 始まり） */
  sourceLine: number
  sourceSfen: string
  score: number
  metrics: Metrics
  /** 最後の1手で詰ませられる手の数（成・不成の違いは1つ） */
  lastMoveAlternatives: number
  bookLine: LineMove[]
  appLine: LineMove[]
  /**
   * 選んだあとに差し替えた問題のとき、もとの問題（2026-12-31、余詰・無駄合の見直し）。
   * 差し替えた問題は、元データからルールの確かめ（ruleSolver.ts）まで合格したもののうち、
   * 選んでいないもので簡単さの目安がいちばん近いもの
   */
  replaced?: { sfen: string; score: number; reason: string; date: string }
}

/**
 * 簡単さの目安（小さいほど簡単）
 *
 * - 読んだ局面の数（log2）: 詰みを読むのにどれだけ手間がかかるか
 * - 初手の王手の数: 考える候補の多さ
 * - 攻め方の持ち駒: 打つ手の候補の多さ
 * - 玉方の持ち駒: 合駒の多さ
 */
export function difficultyScore(m: Metrics): number {
  return (
    Math.log2(Math.max(1, m.nodes)) +
    0.3 * m.rootChecks +
    0.5 * m.attackerHand +
    0.2 * m.defenderHand
  )
}

function countHand(hand: Partial<Record<string, number>>): number {
  let n = 0
  for (const v of Object.values(hand)) n += v ?? 0
  return n
}

/** 読む前に、持ち駒の枚数でふるう（後手番の問題は先手番にそろえてから数える） */
export function passesPrefilter(rawLine: string, criteria: SelectCriteria): boolean {
  let state: ReturnType<typeof appParseSfen>
  try {
    state = appParseSfen(toSenteToMove(rawLine))
  } catch {
    return false
  }
  return (
    countHand(state.capturedPieces.sente) <= criteria.maxAttackerHand &&
    countHand(state.capturedPieces.gote) <= criteria.maxDefenderHand
  )
}

/**
 * 詰将棋のルールどおり（無駄合を数えない）に確かめて、a.ruleIssues に入れる（重いので、ほかの条件に合格したものだけ）
 * 本手順の玉方の手が無駄合だったり、いちばん長く粘る手でなかったりしても問題とする
 */
export function withRuleCheck(a: Analysis, nodeLimit: number): Analysis {
  if (!a.bookLine) return a
  try {
    const r = analyzeRule(
      a.sfen,
      a.moveCount,
      a.bookLine.map((m) => m.usi),
      { nodeLimit },
    )
    return { ...a, ruleIssues: r.issues.map((i) => (i.ply ? `${i.kind}@${i.ply}` : i.kind)) }
  } catch {
    return { ...a, ruleIssues: ['node_limit'] }
  }
}

/** はじめの局面で、攻め方（先手）の玉に王手がかかっているか */
export function attackerInCheck(sfen: string): boolean {
  try {
    return appIsCheck(appParseSfen(sfen).board, 'sente')
  } catch {
    // 読めない SFEN（テストの仮の値など）は、王手なしとして扱う
    return false
  }
}

/** 調べた結果が、問題として合格か */
export function isAcceptable(a: Analysis, criteria: SelectCriteria): boolean {
  if (!a.ok || !a.metrics || !a.appLine || !a.bookLine) return false
  if (attackerInCheck(a.sfen)) return false
  if (a.ruleIssues && a.ruleIssues.length > 0) return false
  if (a.mateLength !== a.moveCount) return false
  if (a.appLine.length !== a.moveCount) return false
  if (!a.uniqueExceptLast) return false
  if (a.metrics.attackerHand > criteria.maxAttackerHand) return false
  if (a.metrics.defenderHand > criteria.maxDefenderHand) return false
  return true
}

/** 合格したものを簡単な順に並べ、count 問を取る（SFEN が同じものは1つだけ） */
export function rankProblems(
  analyses: Analysis[],
  count: number,
  criteria: SelectCriteria,
): SelectedProblem[] {
  const seen = new Set<string>()
  const candidates = analyses
    .filter((a) => isAcceptable(a, criteria))
    .map((a) => ({ a, score: difficultyScore(a.metrics!) }))
    .sort((x, y) => x.score - y.score || x.a.line - y.a.line)
  const result: SelectedProblem[] = []
  for (const { a, score } of candidates) {
    if (seen.has(a.sfen)) continue
    seen.add(a.sfen)
    const attackerMoves = a.bookLine!.filter((m) => m.alternatives !== undefined)
    result.push({
      rank: result.length + 1,
      sfen: a.sfen,
      moveCount: a.moveCount,
      sourceLine: a.line,
      sourceSfen: a.sourceSfen,
      score: Math.round(score * 100) / 100,
      metrics: a.metrics!,
      lastMoveAlternatives: attackerMoves[attackerMoves.length - 1]!.alternatives!,
      bookLine: a.bookLine!,
      appLine: a.appLine!,
    })
    if (result.length >= count) break
  }
  return result
}

export interface SelectionFile {
  meta: {
    generatedAt: string
    source: string
    moveCount: number
    seed: number
    pool: number
    prefiltered: number
    analyzed: number
    accepted: number
    criteria: SelectCriteria
    /** --refresh で調べ直した日時 */
    refreshedAt?: string
    /** 一部の問題を差し替えた日（items の replaced を見る） */
    replacedAt?: string
  }
  items: SelectedProblem[]
}

/**
 * すでに選んだ問題（mate{N}.json）を、選び直さずに調べ直す（並び・問題は変えない）
 * アプリの判定を変えたあと、本手順・アプリでの手順・目安を新しくするときに使う
 */
function refreshSelections(dir: string, moves: number[], nodeLimit: number) {
  for (const moveCount of moves) {
    const file = path.join(dir, `mate${moveCount}.json`)
    const data = JSON.parse(readFileSync(file, 'utf8')) as SelectionFile
    let ng = 0
    data.items = data.items.map((item) => {
      const a = analyzeLine(item.sfen, item.sourceLine, moveCount, { nodeLimit, toSente: false })
      if (!a.bookLine || !a.appLine || !a.metrics || a.appLine.length !== moveCount) {
        ng++
        console.log(
          `  [${moveCount}手] ${item.rank} 番が手数どおりでない: ${a.reject ?? `アプリで ${a.appLine?.length} 手`}`,
        )
        return item
      }
      const attackerMoves = a.bookLine.filter((m) => m.alternatives !== undefined)
      return {
        ...item,
        metrics: a.metrics,
        lastMoveAlternatives: attackerMoves[attackerMoves.length - 1]!.alternatives!,
        bookLine: a.bookLine,
        appLine: a.appLine,
      }
    })
    data.meta.refreshedAt = new Date().toISOString()
    writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
    console.log(
      `[${moveCount}手詰め] ${data.items.length} 問を調べ直した（手数どおりでない: ${ng}）→ ${file}`,
    )
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      count: { type: 'string', default: '100' },
      moves: { type: 'string', default: '3,5,7' },
      pool: { type: 'string', default: '20000' },
      seed: { type: 'string', default: '20261228' },
      source: { type: 'string', default: DEFAULT_SOURCE_DIR },
      out: { type: 'string', default: 'scripts/tsumeshogi/output/selected' },
      'start-number': { type: 'string', default: '11' },
      'max-attacker-hand': { type: 'string', default: String(DEFAULT_CRITERIA.maxAttackerHand) },
      'max-defender-hand': { type: 'string', default: String(DEFAULT_CRITERIA.maxDefenderHand) },
      'node-limit': { type: 'string', default: '2000000' },
      refresh: { type: 'boolean', default: false },
    },
  })
  const count = Number(values.count)
  const moves = values.moves!.split(',').map(Number)
  const pool = Number(values.pool)
  const seed = Number(values.seed)
  const startNumber = Number(values['start-number'])
  const nodeLimit = Number(values['node-limit'])
  const criteria: SelectCriteria = {
    maxAttackerHand: Number(values['max-attacker-hand']),
    maxDefenderHand: Number(values['max-defender-hand']),
  }
  mkdirSync(values.out!, { recursive: true })

  if (values.refresh) {
    refreshSelections(values.out!, moves, nodeLimit)
    return
  }

  const backupItems: {
    sfen: string
    moveCount: number
    problemNumber: number
    status: 'published'
  }[] = []
  for (const moveCount of moves) {
    const t = Date.now()
    const lines = loadLines(sourceFile(values.source!, moveCount))
    const rng = createRng(seed * 100 + moveCount)
    const idx = sampleIndices(lines.length, pool, rng)
    const pre = idx.filter((i) => passesPrefilter(lines[i]!, criteria))
    const analyses: Analysis[] = []
    for (const [k, i] of pre.entries()) {
      const a = analyzeLine(lines[i]!, i, moveCount, { nodeLimit })
      analyses.push(isAcceptable(a, criteria) ? withRuleCheck(a, nodeLimit) : a)
      if ((k + 1) % 500 === 0) console.log(`  [${moveCount}手] ${k + 1}/${pre.length}`)
    }
    const accepted = analyses.filter((a) => isAcceptable(a, criteria)).length
    const items = rankProblems(analyses, count, criteria)
    const file: SelectionFile = {
      meta: {
        generatedAt: new Date().toISOString(),
        source: `mate${moveCount}.sfen`,
        moveCount,
        seed,
        pool: idx.length,
        prefiltered: pre.length,
        analyzed: analyses.length,
        accepted,
        criteria,
      },
      items,
    }
    const outFile = path.join(values.out!, `mate${moveCount}.json`)
    writeFileSync(outFile, `${JSON.stringify(file, null, 2)}\n`)
    console.log(
      `[${moveCount}手詰め] 無作為 ${idx.length} → 持ち駒でふるう ${pre.length} → 合格 ${accepted} → 選んだ ${items.length}（${((Date.now() - t) / 1000).toFixed(1)} 秒）→ ${outFile}`,
    )
    for (const item of items) {
      backupItems.push({
        sfen: item.sfen,
        moveCount,
        problemNumber: startNumber + item.rank - 1,
        status: 'published',
      })
    }
  }

  const backup = {
    meta: {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      type: 'tsumeshogi',
      count: backupItems.length,
    },
    items: backupItems,
  }
  const backupFile = path.join(values.out!, 'backup-tsumeshogi.json')
  writeFileSync(backupFile, `${JSON.stringify(backup, null, 2)}\n`)
  console.log(`管理画面で取り込める形式: ${backupFile}（問題番号 ${startNumber} から）`)
}

const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
