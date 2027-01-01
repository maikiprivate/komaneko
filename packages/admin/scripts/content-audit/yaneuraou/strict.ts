/**
 * 厳しい点検（第2章のかわし方の evasion.ts と同じ基準を、盤の問題すべてに回す）
 *
 * 使い方（packages/admin で）:
 *   npx tsx scripts/content-audit/yaneuraou/strict.ts            # 読んでいない局面だけ読み、章ごとの数を出す
 *   オプション: --jobs 4、--nodes 3000000、--chapters 第1章,第3章（既定は第2章のほかの全部と飛び級）
 *
 * 自分の番の局面（moveTree の頭から、自分が指す所）ごとに、やねうら王で
 *   - 正解の手だけを読んだ点数（searchmoves）
 *   - 正解でない手（成・不成のちがいだけの手は正解と同じに見る）だけを読んだ、いちばんよい手
 * を読み、次の2つを見る（勝ち負けが大きくても差を見る。judge.ts の「どちらも2000点以上なら問わない」を使わない）:
 *   - lost: 正解でも負け（-1500 より悪い）
 *   - close: 正解でない手が、正解より150点以上悪くない（正解が1つに決まらない）
 * 差を問えない型（詰ます問題・駒の動かし方・指示文が手を決める問題など）は、理由を付けて分けて数える（strictExempt）。
 *
 * 結果は strict.json に残す（リポジトリに入れる。問題作りはこれを読んで、直すべき問題を差し替える。strictIssue）。
 * 一覧は output/yaneuraou-strict.md。
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { auditProblem, goalOf } from '../auditCore'
import { encodeUsi, parseSfen, toPosition, toUsi } from '../engine'
import { legalMoves } from '../matSearch'
import { type AuditItem, type Step, loadLessonItems, loadSkipItems, stepMove } from '../sources'
import { boardText } from './board'
import { loadDecisions, problemKey } from './cache'
import { moveKindOf } from './judge'
import { placeKings } from './kings'
import { UsiEngine, engineMissing, isMate, mateLen } from './usi'

const DIR = import.meta.dirname
export const STRICT_PATH = join(DIR, 'strict.json')
const REPORT = join(DIR, '../output/yaneuraou-strict.md')
export const STRICT_MARGIN = 150
export const STRICT_LOST = -1500

export interface StrictNode {
  /** はじめの局面からの手（USI） */
  prefix: string[]
  listed: string[]
  answer: { move: string; score: number } | null
  other: { move: string; score: number } | null
  /** 正解の手の、成・不成を入れかえた手（正解に入っていないもの）を1つずつ読んだ点数 */
  variants?: { move: string; of: string; score: number }[]
}

export interface StrictRead {
  sfen: string
  readSfen: string
  added: string[]
  nodes: StrictNode[]
  how: string
  /** 読み方の版（2: 成・不成を入れかえた手も読む） */
  v?: number
  error?: string
}

let cache: Record<string, StrictRead> | null = null
export function loadStrict(): Record<string, StrictRead> {
  cache ??= existsSync(STRICT_PATH)
    ? (JSON.parse(readFileSync(STRICT_PATH, 'utf8')) as Record<string, StrictRead>)
    : {}
  return cache
}
function saveStrict(c: Record<string, StrictRead>) {
  const sorted = Object.fromEntries(Object.entries(c).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(STRICT_PATH, `${JSON.stringify(sorted, null, 2)}\n`)
}

export interface StrictProblem {
  sfen: string
  instruction: string
  moveTree: Step[][]
}

/**
 * 差を問えない型なら、その理由（厳しい点検の数から外す）
 * - 詰ます問題: 詰みの速さで比べる（judge.ts の mate-*。点数の差は詰みの手数の差しか出ない）
 * - 指示文が手を決める問題（棋譜の手・「王手をかける」ほか）: 答えは指示文どおりの手
 * - 駒の動かし方・形を作る問題（ねらいが「その他」）: 動かし方が合っていれば正解で、良し悪しは問わない
 */
export function strictExempt(p: StrictProblem): string | null {
  const goal = goalOf(p.instruction)
  if (goal === 'mate' || /速く勝て/.test(p.instruction)) return '詰ます問題（詰みの速さで比べる）'
  if (/詰めろをかけ|必至をかけ/.test(p.instruction))
    return '詰めろ・必至をかける問題（詰みの速さで比べる）'
  if (/[「『][▲△]/.test(p.instruction)) return '指示文が棋譜の手を決めている'
  if (moveKindOf(p.instruction) === 'check') return '王手をかける手の中から選ぶ問題'
  // 指示文が、動かす駒と向き（または取り返す駒）を言っている（量を上げる計画で、指示文から答えを消す）
  if (
    /(斜め前|まっすぐ前|斜めうしろ|真後ろ|1つ前|1マス進め|右へ|左へ|寄せる|振る|振って|取り返す|上がって|上がる|成りこむ)/.test(
      p.instruction,
    ) &&
    /(飛車|角|金|銀|桂|香|歩|玉)/.test(p.instruction)
  )
    return '指示文が動かす駒と向きを決めている問題（答えを言っている。量を上げる計画で直す）'
  // 遊び駒・筋を通す（第5章）は、どの駒をどう動かすかを考える問題なので差を見る
  if (goal === 'other' && !/遊び駒|筋を通す|いちばんよい|次の一手/.test(p.instruction))
    return '指示文が動かす駒・向き・形を決めている問題（駒の動かし方・囲いの組み方）'
  return null
}

/** 玉が両方ある局面か（やねうら王の点数をそのまま使える） */
export const bothKings = (sfen: string) => {
  const b = sfen.split(' ')[0] ?? ''
  return b.includes('K') && b.includes('k')
}

const PIECE_CHARS: [RegExp, string][] = [
  [/飛車/, '飛'],
  [/角/, '角'],
  [/金/, '金'],
  [/銀/, '銀'],
  [/桂/, '桂'],
  [/香/, '香'],
  [/歩/, '歩'],
  [/玉/, '玉'],
  [/龍/, '龍'],
  [/馬/, '馬'],
]

/**
 * 指示文が決めている手の種類（「飛車で」「持ち駒の銀を打って」）に合う手か。
 * 玉のない局面の駒の損得の読みで、指示にない手（指示と違う駒・打たない手）は比べない
 */
function fitsInstruction(instruction: string, m: { usi: string; ja: string }): boolean {
  const drop = /持ち駒の.{1,3}を打|打って|を打つ/.test(instruction)
  if (drop && !m.usi.includes('*')) return false
  const named = instruction.match(
    /(飛車|角|金|銀|桂|香|歩|玉|龍|馬)(で|を動かして|を打|を進め|を、)/,
  )
  if (named) {
    const ch = PIECE_CHARS.find(([re]) => re.test(named[1]))?.[1]
    if (
      ch &&
      !m.ja.includes(ch) &&
      !(ch === '飛' && m.ja.includes('龍')) &&
      !(ch === '角' && m.ja.includes('馬'))
    )
      return false
  }
  return true
}

export type MaterialFlag = 'better' | 'equal' | 'loss' | 'nogain'

/**
 * 玉が両方ない局面の厳しい点検（やねうら王の点数は玉どうしの競争が入ってあてにならないので、
 * 駒の損得を根から5手読む auditCore で見る）。指示文の決める種類の手の中で:
 * - better: 正解より駒の損得がよい手がある（成る得も数える）
 * - equal: 正解と同じだけ得な手がある（正解が1つに決まらない。別解に入れるか、局面を変える）
 * - loss: 正解の手順のあと、駒損になる
 * - nogain: 取る・得をする問題なのに、正解のあとで得が残らない（ねらった駒に逃げられる）
 */
export function strictMaterialFlags(p: StrictProblem): { flag: MaterialFlag; text: string }[] {
  const a = auditProblem(p as never, undefined, 5)
  if (a.error) return []
  const out: { flag: MaterialFlag; text: string }[] = []
  if (a.correctMate !== null) return out
  const fit = (ms: { usi: string; ja: string; gain: number }[]) =>
    ms.filter((m) => fitsInstruction(p.instruction, m))
  const better = fit([...a.wrongBetter, ...a.wrongBetterPromo])
  const equal = fit(a.wrongEqual)
  const list = (ms: { ja: string; gain: number }[]) =>
    ms
      .slice(0, 5)
      .map((m) => `${m.ja}（${m.gain > 0 ? '+' : ''}${m.gain}）`)
      .join('、') + (ms.length > 5 ? ` ほか${ms.length - 5}` : '')
  const cg = Math.min(...a.lines.map((l) => l.gain))
  if (better.length > 0)
    out.push({ flag: 'better', text: `正解（${cg}）より駒の損得がよい手: ${list(better)}` })
  if (a.goal !== 'other' && equal.length > 0)
    out.push({ flag: 'equal', text: `正解（${cg}）と同じだけ得な手: ${list(equal)}` })
  if (a.flags.includes('P1-loss'))
    out.push({
      flag: 'loss',
      text: `正解の手順のあと駒損（${cg}）。読み筋 ${a.lines[0]?.pv ?? ''}`,
    })
  if (a.flags.includes('P1-nogain'))
    out.push({
      flag: 'nogain',
      text: `取る・ねらう問題なのに、正解のあと得が残らない（${cg}）。読み筋 ${a.lines.find((l) => l.gain === cg)?.pv ?? ''}`,
    })
  return out
}

/**
 * 成・不成を問う問題か（指示文が「成る」「成らず」を決めていない・詰ます問題でない）。
 * 詰ます問題の成・不成は、詰将棋のソルバーが詰む手を全部正解に入れている
 */
function promoAsked(p: StrictProblem): boolean {
  if (/成る|成って|成り|成らず|成らない/.test(p.instruction)) return false
  if (goalOf(p.instruction) === 'mate' || /詰めろ|必至|速く勝て|速い手/.test(p.instruction))
    return false
  return true
}

/** 正解の手に、成・不成を入れかえた手（正解にない）がありうるか（盤の上だけで見る。読むかどうかを決める） */
function promoNeeded(p: StrictProblem): boolean {
  if (!promoAsked(p)) return false
  try {
    const pos = toPosition(parseSfen(p.sfen))
    const legal = new Set(legalMoves(pos).map((m) => toUsi(m)))
    const first = new Set(p.moveTree.map((x) => stepMove(x[0])))
    for (const a of first) {
      const v = a.endsWith('+') ? a.slice(0, -1) : `${a}+`
      if (!first.has(v) && legal.has(v)) return true
    }
    // 2手目からの自分の手は、読まないと分からないので読む
    return p.moveTree.some((x) => x.length >= 3)
  } catch {
    return false
  }
}

/** 自分の番の局面ごとの、正解の手 */
function senteNodes(p: StrictProblem, bad: number[]): { prefix: string[]; listed: string[] }[] {
  const tree = p.moveTree.map((path) => path.map(stepMove))
  const nodes = new Map<string, { prefix: string[]; listed: Set<string> }>()
  for (const [pi, path] of tree.entries())
    for (let i = 0; i < path.length; i += 2) {
      if (bad.includes(pi) && i > 0) break
      const prefix = path.slice(0, i)
      const k = prefix.join(' ')
      if (!nodes.has(k)) nodes.set(k, { prefix, listed: new Set() })
      nodes.get(k)?.listed.add(path[i])
    }
  return [...nodes.values()].map((n) => ({ prefix: n.prefix, listed: [...n.listed] }))
}

const keyOf = (p: StrictProblem) => problemKey(p)

async function readOne(
  eng: UsiEngine,
  p: StrictProblem,
  nodes: number,
  /** 成・不成だけを見る（玉が両方ない局面） */
  answerOnly = false,
): Promise<StrictRead> {
  const how = `水匠5 ${nodes}局面`
  try {
    const placed = placeKings(p.sfen, p.moveTree, 'best')
    const placedSides = new Set(placed.added.map((k) => (k.startsWith('先玉') ? 0 : 1)))
    const out: StrictRead = {
      sfen: p.sfen,
      readSfen: placed.sfen,
      added: placed.added,
      nodes: [],
      how,
      v: 2,
    }
    for (const n of senteNodes(p, placed.badPaths)) {
      const pos = toPosition(parseSfen(placed.sfen))
      for (const m of n.prefix) pos.doMove(encodeUsi(m))
      const legal = legalMoves(pos).map((m) => {
        pos.doMove(m)
        // 置いた相手の玉に王手をかける手は、もとの問題にない手なので数えない
        const chk = placedSides.has(1) && pos.inCheck(1)
        pos.undoMove(m)
        return { usi: toUsi(m), chk }
      })
      const base = (u: string) => u.replace('+', '')
      const listed = n.listed.filter((m) => legal.some((x) => base(x.usi) === base(m)))
      if (listed.length === 0) continue
      const others = legal
        .filter((x) => !x.chk && !listed.some((a) => base(a) === base(x.usi)))
        .map((x) => x.usi)
      const [answer] = await eng.search(placed.sfen, n.prefix, {
        nodes,
        multipv: 1,
        searchmoves: listed,
      })
      const [other] =
        !answerOnly && others.length > 0
          ? await eng.search(placed.sfen, n.prefix, { nodes, multipv: 1, searchmoves: others })
          : []
      // 成・不成を入れかえた手（合法で、正解に入っていないもの）
      const variants: { move: string; of: string; score: number }[] = []
      for (const a of listed) {
        const v = a.endsWith('+') ? a.slice(0, -1) : `${a}+`
        if (listed.includes(v) || !legal.some((x) => x.usi === v)) continue
        const [vr] = await eng.search(placed.sfen, n.prefix, {
          nodes,
          multipv: 1,
          searchmoves: [v],
        })
        const [ar] = await eng.search(placed.sfen, n.prefix, {
          nodes,
          multipv: 1,
          searchmoves: [a],
        })
        if (vr && ar) variants.push({ move: v, of: a, score: vr.score - ar.score })
      }
      out.nodes.push({
        prefix: n.prefix,
        listed,
        answer: answer ? { move: answer.move, score: answer.score } : null,
        other: answerOnly ? null : other ? { move: other.move, score: other.score } : null,
        ...(variants.length > 0 ? { variants } : {}),
      })
    }
    return out
  } catch (e) {
    return { sfen: p.sfen, readSfen: '', added: [], nodes: [], how, error: String(e) }
  }
}

export type StrictFlag = 'lost' | 'close' | 'promo'

/** 1つの局面の判定（置いた玉の詰みは大きな点数に丸める） */
export function strictFlagsOf(r: StrictRead): { ply: number; flag: StrictFlag; text: string }[] {
  const out: { ply: number; flag: StrictFlag; text: string }[] = []
  const norm = (s: number) => {
    if (isMate(s) && r.added.length > 0) return s > 0 ? 30000 : -30000
    return s
  }
  const fmt = (s: number) => {
    const m = mateLen(s)
    return m === null ? `${s > 0 ? '+' : ''}${s}` : m > 0 ? `${m}手詰め` : `${-m}手で詰まされる`
  }
  for (const n of r.nodes) {
    // 成・不成のどちらも同じくらいよいのに、片方しか正解にない（score は正解の手からの差）
    for (const v of n.variants ?? [])
      if (v.score > -STRICT_MARGIN)
        out.push({
          ply: n.prefix.length,
          flag: 'promo',
          text: `正解 ${v.of} の成・不成を入れかえた ${v.move} も同じくらいよい（差 ${v.score}）のに、正解にない`,
        })
    if (!n.answer) continue
    const a = norm(n.answer.score)
    if (a < STRICT_LOST)
      out.push({
        ply: n.prefix.length,
        flag: 'lost',
        text: `正解 ${n.answer.move} でも ${fmt(n.answer.score)}（負け）`,
      })
    if (n.other) {
      const o = norm(n.other.score)
      // どちらも詰ませるなら、詰みの速さで比べる（正解より遅い詰みは、正解を1つに決める）
      const am = mateLen(n.answer.score)
      const om = mateLen(n.other.score)
      const bothMate = r.added.length === 0 && am !== null && om !== null && am > 0 && om > 0
      if (bothMate ? om <= am : o > a - STRICT_MARGIN)
        out.push({
          ply: n.prefix.length,
          flag: 'close',
          text: `正解でない ${n.other.move}（${fmt(n.other.score)}）が、正解 ${n.answer.move}（${fmt(n.answer.score)}）と${o > a ? 'くらべてよい' : '同じくらい'}（差 ${a - o}）`,
        })
    }
  }
  return out
}

export interface StrictFinding {
  ply: number
  flag: StrictFlag | MaterialFlag
  text: string
}

/**
 * 1問の厳しい点検の指摘。差を問えない型は空。玉が両方ある局面はやねうら王の読み（strict.json。読んでいなければ null）、
 * ない局面は駒の損得の読み
 */
export function strictFindings(p: StrictProblem): StrictFinding[] | null {
  const exempt = strictExempt(p)
  if (exempt && !promoAsked(p)) return []
  const r = loadStrict()[keyOf(p)]
  if (exempt) {
    if (!r || r.error) return null
    return strictFlagsOf(r).filter((f) => f.flag === 'promo')
  }
  if (!bothKings(p.sfen)) {
    const mat = strictMaterialFlags(p).map((f) => ({ ply: 0, ...f }))
    if (!promoNeeded(p)) return mat
    // 成/不成をまだ読んでいなくても、駒の損得の指摘はそのまま返す
    if (!r || r.error) return mat.length > 0 ? mat : null
    return [...mat, ...strictFlagsOf(r).filter((f) => f.flag === 'promo')]
  }
  if (!r || r.error) return null
  return strictFlagsOf(r)
}

/** 問題作りで使う: 厳しい点検に落ちた問題（差を問えない型と keep と決めた問題は除く） */
export function strictIssue(p: StrictProblem): string | null {
  if (strictExempt(p)) return null
  const d = loadDecisions()[`strict:${keyOf(p)}`]
  if (d?.decision === 'keep') return null
  const f = strictFindings(p)
  if (!f || f.length === 0) return null
  return `STRICT（${[...new Set(f.map((x) => x.flag))].join('・')}）`
}

interface Target {
  key: string
  where: string
  item: AuditItem
}

function targets(chapters: string[] | null): Target[] {
  const out = new Map<string, Target>()
  for (const item of [...loadLessonItems(), ...loadSkipItems()]) {
    if (item.kind !== 'board' || item.problem.moveTree.length === 0) continue
    if (
      chapters ? !chapters.some((c) => item.chapter.includes(c)) : item.chapter.startsWith('第2章')
    )
      continue
    const key = keyOf(item.problem)
    if (!out.has(key))
      out.set(key, {
        key,
        item,
        where: `${item.chapter} / ${item.unit} / ${item.lesson} / ${item.step}`,
      })
  }
  return [...out.values()]
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== '--'),
    options: {
      jobs: { type: 'string', default: '4' },
      nodes: { type: 'string', default: '3000000' },
      chapters: { type: 'string' },
    },
  })
  const nodes = Number(values.nodes)
  const list = targets(values.chapters ? values.chapters.split(',') : null)
  const c = loadStrict()
  const full = (t: Target) => bothKings(t.item.problem.sfen) && !strictExempt(t.item.problem)
  const todo = list.filter((t) => c[t.key]?.v !== 2 && (full(t) || promoNeeded(t.item.problem)))
  const missing = engineMissing()
  if (todo.length > 0 && missing) console.log(`やねうら王がないので読まない（${missing}）。`)
  else if (todo.length > 0) {
    console.error(`厳しい点検: ${todo.length} 問を読む（並べて ${values.jobs}）`)
    const t0 = Date.now()
    let next = 0
    let done = 0
    const worker = async () => {
      let eng = new UsiEngine()
      await eng.init()
      while (next < todo.length) {
        const t = todo[next++]
        let r = await readOne(eng, t.item.problem, nodes, !full(t))
        if (eng.dead) {
          eng = new UsiEngine()
          await eng.init()
          r = await readOne(eng, t.item.problem, nodes, !full(t))
        }
        c[t.key] = r
        done++
        if (done % 20 === 0 || done === todo.length) {
          console.error(`  ${done}/${todo.length}（${((Date.now() - t0) / 1000).toFixed(0)} 秒）`)
          saveStrict(c)
        }
      }
      await eng.quit()
    }
    await Promise.all(Array.from({ length: Math.min(Number(values.jobs), todo.length) }, worker))
    saveStrict(c)
  }

  // いまの問題にない読み（作り直して消えた問題・玉が両方ない問題）は消す。
  // ただし引っかかった読みは残す（消すと、問題作りが同じ問題をまた採ってしまう）
  const now = new Set(list.filter((t) => full(t) || promoNeeded(t.item.problem)).map((t) => t.key))
  for (const k of Object.keys(c))
    if (!now.has(k) && (c[k].error || strictFlagsOf(c[k]).length === 0)) delete c[k]
  saveStrict(c)

  // 章ごとの数
  const decisions = loadDecisions()
  const byChapter = new Map<
    string,
    {
      all: number
      exempt: Map<string, number>
      read: number
      lost: number
      close: number
      kept: number
      unread: number
    }
  >()
  const flagged: { t: Target; flags: StrictFinding[]; kept: boolean }[] = []
  for (const t of list) {
    const ch = t.item.chapter
    if (!byChapter.has(ch))
      byChapter.set(ch, {
        all: 0,
        exempt: new Map(),
        read: 0,
        lost: 0,
        close: 0,
        kept: 0,
        unread: 0,
      })
    const s = byChapter.get(ch) as NonNullable<ReturnType<typeof byChapter.get>>
    s.all++
    const ex = strictExempt(t.item.problem)
    if (ex) {
      s.exempt.set(ex, (s.exempt.get(ex) ?? 0) + 1)
      continue
    }
    const flags = strictFindings(t.item.problem)
    if (!flags) {
      s.unread++
      continue
    }
    s.read++
    if (flags.length === 0) continue
    const kept = decisions[`strict:${t.key}`]?.decision === 'keep'
    if (kept) s.kept++
    else {
      if (flags.some((f) => f.flag === 'lost' || f.flag === 'loss' || f.flag === 'nogain')) s.lost++
      if (
        flags.some(
          (f) =>
            f.flag === 'close' || f.flag === 'equal' || f.flag === 'better' || f.flag === 'promo',
        )
      )
        s.close++
    }
    flagged.push({ t, flags, kept })
  }
  const md = [
    '# やねうら王の厳しい点検',
    '',
    `基準: 正解が、正解でないどの手より ${STRICT_MARGIN}点以上よい（勝ち負けが大きくても差を見る）。正解で負け（${STRICT_LOST} より悪い）でない。`,
    '',
    '| 章 | 盤の問題 | 差を問えない型 | 見た | 負け・駒損・得が残らない | 正解が1つに決まらない・もっとよい手 | このままでよいと決めた | 読んでいない |',
    '|---|---|---|---|---|---|---|---|',
    ...[...byChapter.entries()].map(
      ([ch, s]) =>
        `| ${ch} | ${s.all} | ${[...s.exempt.values()].reduce((a, b) => a + b, 0)} | ${s.read} | ${s.lost} | ${s.close} | ${s.kept} | ${s.unread} |`,
    ),
    '',
    '## 差を問えない型（数から外したもの）',
    '',
    ...[...byChapter.entries()].flatMap(([ch, s]) =>
      [...s.exempt.entries()].map(([why, n]) => `- ${ch}: ${why} … ${n}問`),
    ),
    '',
    '## 引っかかった問題',
    '',
    ...flagged.flatMap(({ t, flags, kept }) => [
      `### ${t.where}${kept ? '（このままでよいと決めた）' : ''}`,
      '',
      `- かぎ: \`${t.key}\`　指示文: 「${t.item.problem.instruction}」`,
      `- SFEN: \`${t.item.problem.sfen}\`${c[t.key]?.added.length ? `（読むときに置いた玉: ${c[t.key]?.added.join('、')}）` : ''}`,
      `- 正解: ${t.item.problem.moveTree.map((x) => x.map(stepMove).join(' ')).join(' / ')}`,
      ...flags.map((f) => `- ${f.ply === 0 ? 'はじめ' : `${f.ply}手目のあと`}: ${f.text}`),
      ...(kept ? [`- 理由: ${decisions[`strict:${t.key}`]?.reason ?? ''}`] : []),
      '',
      '```',
      boardText(t.item.problem.sfen),
      '```',
      '',
    ]),
  ].join('\n')
  writeFileSync(REPORT, md)
  console.log(md.split('## 引っかかった問題')[0])
  console.log(`一覧: ${REPORT}`)
  const bad = [...byChapter.values()].reduce((a, s) => a + s.lost + s.close, 0)
  // 同じ問題が負けと決まらないの両方で数えられることがあるので、問題の数でも出す
  console.log(`引っかかった問題（keep を除く）: ${flagged.filter((f) => !f.kept).length}`)
  if (bad > 0) process.exitCode = 1
}

if (process.argv[1]?.endsWith('strict.ts'))
  main().catch((e) => {
    console.error(e)
    process.exitCode = 2
  })
