/**
 * やねうら王の点検（問題作りのいつもの点検のひとつ）
 *
 * 使い方（packages/admin で）:
 *   npx pnpm@9.14.2 audit:yaneuraou            # 読んでいない問題だけ読み、直すべき・要確認を出す
 *   npx pnpm@9.14.2 audit:yaneuraou -- --all   # キャッシュを使わず、全部読み直す
 *   オプション: --jobs 2（並べて動かすエンジンの数）、--nodes 3000000（1局面に読む局面の数）
 *
 * 読むもの: lesson-autogen/output の入門 第1〜7章と飛び級テスト（sources.ts）の盤の問題
 * 書くもの:
 *   - yaneuraou/verdicts.json（判定のキャッシュ。リポジトリに入れる。問題作りはこれを読んで、直すべき問題を差し替える）
 *   - output/yaneuraou-audit.md（直すべき・要確認の一覧。盤の図つき）
 * 人が決める扱い: yaneuraou/decisions.json（fix = 直す、keep = このままでよい。理由も書く）
 *
 * 終わりのコード: 直すべき問題か、扱いを決めていない要確認の問題があれば 1。なければ 0。
 * やねうら王がない Mac では、入れ方を出して、この点検だけ飛ばす（コード 0）。
 *
 * 実行ファイル・評価ファイル（GPL）はリポジトリに入れない。場所は環境変数か既定の場所:
 *   YANEURAOU_BIN（既定 ~/.komaneko/yaneuraou/YaneuraOu）
 *   YANEURAOU_EVAL_DIR（nn.bin のあるフォルダ。既定 ~/.komaneko/yaneuraou/eval）
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { type AuditItem, loadLessonItems, loadSkipItems } from '../sources'
import { boardText } from './board'
import { type CachedVerdict, loadDecisions, loadVerdicts, problemKey, saveVerdicts } from './cache'
import { judge } from './judge'
import type { Spot } from './kings'
import { type EngineResult, readProblem } from './read'
import { UsiEngine, engineMissing, enginePaths } from './usi'

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    all: { type: 'boolean', default: false },
    jobs: { type: 'string', default: '2' },
    nodes: { type: 'string', default: '3000000' },
  },
})
const NODES = Number(values.nodes)
const HOW = `水匠5 FV_SCALE=24 ${NODES}局面`
const REPORT = join(import.meta.dirname, '../output/yaneuraou-audit.md')

interface Target {
  key: string
  where: string
  item: AuditItem
}

function targets(): Target[] {
  const out = new Map<string, Target>()
  for (const item of [...loadLessonItems(), ...loadSkipItems()]) {
    if (item.kind !== 'board' || item.problem.moveTree.length === 0) continue
    const key = problemKey(item.problem)
    if (out.has(key)) continue
    out.set(key, {
      key,
      item,
      where: `${item.chapter} / ${item.unit} / ${item.lesson} / ${item.step}`,
    })
  }
  return [...out.values()]
}

/** 片方の玉だけがない局面は、玉を置く場所を3通りにして読む（judge.ts は3つともに出る指摘だけを残す） */
function spotsOf(sfen: string): Spot[] {
  const b = sfen.split(' ')[0] ?? ''
  return b.includes('K') !== b.includes('k') ? ['best', 'alt', 'mid'] : ['best']
}

async function readAll(todo: Target[], cache: Record<string, CachedVerdict>) {
  const t0 = Date.now()
  let next = 0
  let done = 0
  const worker = async () => {
    let eng = new UsiEngine()
    await eng.init()
    while (next < todo.length) {
      const t = todo[next++]
      const p = t.item.problem
      const readings: EngineResult[] = []
      for (const spot of spotsOf(p.sfen)) {
        let r = await readProblem(eng, { id: t.key, ...p, where: t.where }, { nodes: NODES, spot })
        if (eng.dead) {
          // 止まったら作り直して、もう一度だけ読む
          eng = new UsiEngine()
          await eng.init()
          r = await readProblem(eng, { id: t.key, ...p, where: t.where }, { nodes: NODES, spot })
          if (eng.dead) {
            eng = new UsiEngine()
            await eng.init()
          }
        }
        readings.push(r)
      }
      const j = judge(readings, p.instruction)
      cache[t.key] = {
        sfen: p.sfen,
        level: j.level,
        kings: j.kings,
        // 玉を置く場所ごとの読みで同じ指摘が重なるので、文で1つにまとめる
        findings: [
          ...new Map(
            j.findings
              .filter((f) => f.level !== 'ok')
              .map(({ kind, level, ply, text }) => [text, { kind, level, ply, text }] as const),
          ).values(),
        ],
        where: t.where,
        how: HOW,
      }
      done++
      if (done % 25 === 0 || done === todo.length) {
        console.error(`  ${done}/${todo.length} 問（${((Date.now() - t0) / 1000).toFixed(0)} 秒）`)
        saveVerdicts(cache)
      }
    }
    await eng.quit()
  }
  const jobs = Math.max(1, Number(values.jobs))
  await Promise.all(Array.from({ length: Math.min(jobs, todo.length) }, worker))
}

function section(
  title: string,
  list: Target[],
  cache: Record<string, CachedVerdict>,
  note: (t: Target) => string,
) {
  const out = [`## ${title}（${list.length}問）`, '']
  if (list.length === 0) out.push('なし', '')
  for (const t of list) {
    const v = cache[t.key]
    const p = t.item.problem
    out.push(`### ${t.where}`, '')
    out.push(`- かぎ: \`${t.key}\`　指示文: 「${p.instruction}」`)
    out.push(`- SFEN: \`${p.sfen}\``)
    out.push(
      `- 正解（moveTree）: ${p.moveTree.map((x) => x.map((s) => (typeof s === 'string' ? s : s.move)).join(' ')).join(' / ')}`,
    )
    for (const f of v?.findings ?? [])
      out.push(`- ${f.ply === 0 ? 'はじめ' : `${f.ply}手目のあと`}: ${f.text}`)
    const n = note(t)
    if (n) out.push(`- ${n}`)
    out.push('', '```', boardText(p.sfen), '```', '')
  }
  return out.join('\n')
}

async function main() {
  const list = targets()
  const cache = { ...loadVerdicts() }
  const decisions = loadDecisions()
  const todo = values.all ? list : list.filter((t) => !cache[t.key])
  const missing = engineMissing()
  let unread = 0
  if (todo.length > 0 && missing) {
    unread = todo.length
    const { bin, evalDir } = enginePaths()
    console.log(
      [
        `やねうら王の点検は飛ばした（${missing}）。`,
        `まだ読んでいない問題が ${todo.length} 問ある。読むには、やねうら王（実行ファイル）と水匠5（nn.bin）を用意して、`,
        `  YANEURAOU_BIN=${bin}`,
        `  YANEURAOU_EVAL_DIR=${evalDir}`,
        '  に置くか、環境変数でその場所を渡す。入れ方は docs/designs/lesson-yaneuraou-check.md。',
        '  実行ファイル・評価ファイルは GPL なので、リポジトリには入れない。',
      ].join('\n'),
    )
  } else if (todo.length > 0) {
    console.error(
      `やねうら王で ${todo.length} 問を読む（並べて ${values.jobs}、1局面 ${NODES} 局面）`,
    )
    await readAll(todo, cache)
  }
  // いまの問題にない「問題なし」の判定は消す（直すべき・要確認は、作り直しで戻らないように残す）
  const now = new Set(list.map((t) => t.key))
  for (const [k, v] of Object.entries(cache)) if (!now.has(k) && v.level === 'ok') delete cache[k]
  saveVerdicts(cache)

  const fix = list.filter((t) => {
    const d = decisions[t.key]?.decision
    return d === 'fix' || (d !== 'keep' && cache[t.key]?.level === 'fix')
  })
  const check = list.filter((t) => !decisions[t.key] && cache[t.key]?.level === 'check')
  const kept = list.filter(
    (t) => decisions[t.key]?.decision === 'keep' && cache[t.key]?.level !== 'ok',
  )
  const md = [
    '# やねうら王の点検',
    '',
    `盤の問題 ${list.length} 問（読み: ${HOW}）。直すべき ${fix.length}、要確認（扱いを決めていない）${check.length}、`,
    `このままでよいと決めた ${kept.length}${unread ? `、まだ読んでいない ${unread}` : ''}。`,
    '',
    '直すべき問題は、生成（pnpm generate:lesson）で差し替わる。要確認は decisions.json に fix（直す）か keep（このままでよい）と理由を書く。',
    '',
    section('直すべき', fix, cache, (t) =>
      decisions[t.key] ? `決めた扱い: 直す（${decisions[t.key].reason}）` : '',
    ),
    section('要確認', check, cache, () => ''),
    section(
      'このままでよいと決めたもの',
      kept,
      cache,
      (t) => `理由: ${decisions[t.key]?.reason ?? ''}`,
    ),
  ].join('\n')
  mkdirSync(join(REPORT, '..'), { recursive: true })
  writeFileSync(REPORT, md)

  console.log(`やねうら王の点検: 盤の問題 ${list.length} 問`)
  console.log(
    `  直すべき ${fix.length} 問${fix.length ? '（pnpm generate:lesson で差し替わる）' : ''}`,
  )
  for (const t of fix) console.log(`    ${t.where}`)
  console.log(`  要確認 ${check.length} 問${check.length ? '（decisions.json に扱いを書く）' : ''}`)
  for (const t of check) console.log(`    ${t.where}  ${t.key}`)
  console.log(`  このままでよいと決めた ${kept.length} 問`)
  if (unread) console.log(`  まだ読んでいない ${unread} 問（やねうら王がないので飛ばした）`)
  console.log(`  一覧: ${REPORT}`)
  if (fix.length > 0 || check.length > 0) process.exitCode = 1
}

main().catch((e) => {
  console.error(e)
  process.exitCode = 2
})
