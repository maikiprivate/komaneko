/**
 * 第7章「戦法」の応用・実戦の局面を、やねうら王で掘る（問題作りは patterns/senpoBank.json を読む）
 *
 * 使い方（packages/admin で）:
 *   npx tsx scripts/lesson-autogen/senpoMine.ts --games 40 --jobs 2
 *   オプション: --senpo shiken,naka,kyusen（既定は3つとも）、--seed 1
 *
 * 1つの局面の作り方:
 *   1. 平手から、先手は戦法の手順（senpoPatterns.ts の SENPO_LINES と、その続きの手）を指す。
 *      後手はその戦法に対するふつうの手（居飛車・四間飛車の組み方）から指し、そのあとはやねうら王の上位の手から選ぶ。
 *      ときどき、少し悪い手（すき）も指す（とがめる問題の元）
 *   2. 先手の番の局面を、やねうら王で軽く読み（MultiPV 2）、いちばんよい手が2番目より十分よいものを候補にする
 *   3. 候補を、点検（content-audit/yaneuraou の audit・strict）と同じ読み方で 3,000,000局面ずつ読み直す:
 *      ▲正解 △相手の最善 ▲次の正解 の3手で、1手目・3手目とも、正解でないどの手（成・不成のちがいは同じ手）より
 *      200点以上よく（点検の基準は150点）、正解の点が -300 より悪くないものだけを残す
 *   4. 解説に使う読み筋（正解のあと・まぎれの手のあと）も残す
 * 読んだ結果は senpoBank.json にだけ書く（ほかの作業のキャッシュにはさわらない）。
 * 掘るのはやねうら王のある Mac だけ。問題作りは senpoBank.json を読むだけ。
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { applyMove } from '../../src/lib/shogi/moveGenerator'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState, Player } from '../../src/lib/shogi/types'
import { encodeUsi, parseSfen as parseSfenEngine, toPosition, toUsi } from '../content-audit/engine'
import { legalMoves as searchLegal } from '../content-audit/matSearch'
import { type Candidate, UsiEngine, engineMissing, isMate } from '../content-audit/yaneuraou/usi'
import { legalMoves, toSfen } from './board'
import { INITIAL_SFEN } from './patterns/joban'
import {
  type BankRead,
  SENPO_BANK_PATH,
  type SenpoBankEntry,
  loadSenpoBank,
} from './patterns/senpoBank'
import { SENPO_LINES, type Senpo } from './patterns/senpoPatterns'
import { type Rng, createRng } from './rng'

const SCREEN_NODES = 300_000
const PLAY_NODES = 80_000
const NODES = 3_000_000
const SCREEN_MARGIN = 210
const MARGIN = 180
const MIN_SCORE = -300

// =============================================================================
// 手順の続き（先手）と、後手の組み方
// =============================================================================

/** 戦法の手順のあとに先手が指してよい手（指せるものを順に。指せなければ飛ばす） */
const SENTE_MORE: Record<Senpo, string[]> = {
  // ７八銀・５六歩・１六歩・９六歩（四間飛車の囲いのあとのふつうの手）
  shiken: ['7i7h', '5g5f', '1g1f', '9g9f', '3g3f'],
  // ９六歩・１六歩・４六歩
  naka: ['1g1f', '9g9f', '4g4f'],
  // １六歩・９六歩・６八銀（棒銀のあと）
  kyusen: ['1g1f', '9g9f', '7i6h'],
}

/** 後手の組み方（居飛車で振り飛車と戦う形）。計画の中は順に、計画どうしはまぜて指す */
const GOTE_IBISHA: string[][] = [
  ['3c3d'],
  ['8c8d', '8d8e'],
  ['5a4b', '4b3b'],
  ['7a6b'],
  ['6a5b'],
  ['1c1d'],
  ['9c9d'],
  ['6c6d', '6b6c'],
  ['7c7d'],
  ['2c2d'],
  ['4a3a'],
  ['3a2b'],
]

/** 後手の組み方（四間飛車・美濃囲い） */
const GOTE_SHIKEN: string[][] = [
  ['3c3d', '4c4d', '8b4b'],
  ['5a6b', '6b7b', '7b8b', '7a7b'],
  ['4a5b'],
  ['1c1d'],
  ['9c9d'],
  ['6c6d'],
  ['3a3b'],
]

// =============================================================================
// 盤の小道具
// =============================================================================

const positionOf = (moves: readonly string[]) => {
  const pos = toPosition(parseSfenEngine(INITIAL_SFEN))
  for (const m of moves) pos.doMove(encodeUsi(m))
  return pos
}
const legalUsi = (moves: readonly string[]) => searchLegal(positionOf(moves)).map(toUsi)
const base = (u: string) => u.replace('+', '')

/** 初期配置から moves を指した局面の SFEN（手番は指したあとの側。手数は 1） */
export function sfenAfter(moves: readonly string[]): string {
  let s: BoardState = parseSfen(INITIAL_SFEN)
  for (const [i, u] of moves.entries()) {
    const player: Player = i % 2 === 0 ? 'sente' : 'gote'
    const st = { ...s, turn: player }
    const m = legalMoves(st, player).find((x) => x.sfen === u)
    if (!m) throw new Error(`指せない手: ${u}`)
    s = applyMove(st, m.move)
  }
  const turn: Player = moves.length % 2 === 0 ? 'sente' : 'gote'
  return toSfen({ ...s, turn })
}

// =============================================================================
// 掘る
// =============================================================================

interface Args {
  rng: Rng
  senpo: Senpo
}

async function playGame(e: UsiEngine, { rng, senpo }: Args, out: SenpoBankEntry[]) {
  const plan = [...SENPO_LINES[senpo]]
  const more = [...SENTE_MORE[senpo]]
  const gotePlans = (senpo === 'kyusen' ? GOTE_SHIKEN : GOTE_IBISHA).map((p) => [...p])
  const moves: string[] = []
  let planDone = 0
  let after = 0
  for (let ply = 0; ply < 56; ply++) {
    const legal = legalUsi(moves)
    if (legal.length === 0) return
    const sente = ply % 2 === 0
    if (sente) {
      // 戦法の手順の途中の局面も、候補にする（手順の4手目から）
      if (planDone >= 5 || plan.length === 0) {
        const found = await screen(e, moves, senpo)
        if (found) out.push(found)
      }
      let mv: string | undefined
      const next = plan[0]
      if (next && legal.includes(next.move)) {
        mv = next.move
        plan.shift()
        planDone++
        if (next.reply && legalUsi([...moves, mv]).includes(next.reply)) {
          moves.push(mv, next.reply)
          ply++
          continue
        }
      } else if (next) {
        // 手順の手が指せなくなった（相手が違う手を指した）: その手を飛ばして、やねうら王の手を指す
        plan.shift()
        mv = await pick(e, moves, rng, 0)
      } else {
        after++
        if (after > 12) return
        const m = more.find((x) => legal.includes(x))
        if (m && rng.next() < 0.5) {
          mv = m
          more.splice(more.indexOf(m), 1)
        } else mv = await pick(e, moves, rng, 0)
      }
      if (!mv) return
      moves.push(mv)
    } else {
      // 後手: はじめは組み方の手。そのあと（または組み方の手が指せないとき）はやねうら王の手
      let mv: string | undefined
      const open = gotePlans.filter((p) => p.length > 0 && legal.includes(p[0]))
      if (open.length > 0 && (ply < 22 || rng.next() < 0.5)) {
        const p = rng.pick(open)
        mv = p.shift()
      } else mv = await pick(e, moves, rng, 0.35, senpo, out)
      if (!mv) return
      moves.push(mv)
    }
  }
}

/** やねうら王の上位の手から選ぶ（slip: 少し悪い手を選ぶ割合） */
async function pick(
  e: UsiEngine,
  moves: string[],
  rng: Rng,
  slip: number,
  senpo?: Senpo,
  out?: SenpoBankEntry[],
) {
  const top = await e.search(INITIAL_SFEN, moves, { nodes: PLAY_NODES, multipv: slip > 0 ? 8 : 4 })
  if (top.length === 0) return undefined
  const best = top[0].score
  if (isMate(best)) return top[0].move
  const close = top.filter((c) => c.score >= best - 80)
  const loose = top.filter((c) => c.score < best - 150 && c.score >= best - 600)
  // 後手の少し悪い手（すき）のあとの局面も、候補にする（とがめる問題の元）。2つまで
  if (senpo && out)
    for (const c of loose.slice(0, 2)) {
      const found = await screen(e, [...moves, c.move], senpo)
      if (found) out.push(found)
    }
  if (loose.length > 0 && rng.next() < slip) return rng.pick(loose).move
  return rng.pick(close).move
}

/** 飛車の筋（先手の戦法: 四間飛車は６筋、中飛車は５筋、居飛車は２筋。居飛車の急戦の相手は４筋） */
const ROOK_FILE: Record<Senpo, number> = { shiken: 6, naka: 5, kyusen: 2 }

/** 戦法の形が残っているか（飛車が戦法の筋にいる。居飛車の急戦は、相手の飛車が２〜６筋） */
function senpoShape(moves: readonly string[], senpo: Senpo): boolean {
  const board = sfenAfter(moves).split(' ')[0] ?? ''
  const rows = board.split('/')
  const fileOf = (ch: string) => {
    for (const row of rows) {
      let f = 9
      for (const c of row.replace(/\+/g, '')) {
        if (/\d/.test(c)) f -= Number(c)
        else {
          if (c === ch) return f
          f--
        }
      }
    }
    return null
  }
  if (fileOf('R') !== ROOK_FILE[senpo]) return false
  // 居飛車の急戦: 相手の飛車が振った側にいる（四間飛車の飛車が動いたあとも数える）
  if (senpo === 'kyusen') {
    const r = fileOf('r')
    if (r === null || r < 2 || r > 6) return false
  }
  return true
}

/** 先手の番の局面を軽く読み、候補なら深く読み直す */
async function screen(e: UsiEngine, moves: string[], senpo: Senpo): Promise<SenpoBankEntry | null> {
  if (!senpoShape(moves, senpo)) return null
  STATS.screened++
  const top = await e.search(INITIAL_SFEN, moves, { nodes: SCREEN_NODES, multipv: 2 })
  if (top.length < 2) return null
  const [a, b] = top
  if (isMate(a.score) || a.score < MIN_SCORE || a.score > 1200) return null
  if (base(a.move) === base(b.move)) return null
  if (a.score - b.score < SCREEN_MARGIN) return null
  return verify(e, moves, senpo)
}

/** 正解（answer）と、正解でない手（成・不成のちがいは同じ手）のいちばんよい手を読む */
async function readChoice(
  e: UsiEngine,
  moves: string[],
  answer: string,
): Promise<{ answer: BankRead; other: BankRead } | null> {
  const legal = legalUsi(moves)
  const rest = legal.filter((u) => base(u) !== base(answer))
  if (rest.length === 0) return null
  const [ra] = await e.search(INITIAL_SFEN, moves, {
    nodes: NODES,
    multipv: 1,
    searchmoves: [answer],
  })
  const [ro] = await e.search(INITIAL_SFEN, moves, { nodes: NODES, multipv: 1, searchmoves: rest })
  if (!ra || !ro) return null
  // 成・不成のちがいの手（正解でない手に数えないが、同じくらいよいなら使わない）
  const twin = legal.find((u) => u !== answer && base(u) === base(answer))
  if (twin) {
    const [rt] = await e.search(INITIAL_SFEN, moves, {
      nodes: NODES,
      multipv: 1,
      searchmoves: [twin],
    })
    if (rt && rt.score > ra.score - MARGIN) return null
  }
  const cut = (c: Candidate): BankRead => ({ move: c.move, score: c.score, pv: c.pv.slice(0, 8) })
  return { answer: cut(ra), other: cut(ro) }
}

const DECOY_NODES = 1_000_000

/** 1手目の、正解でない取る手・王手（成・不成はまとめる）を読む */
async function readDecoys(e: UsiEngine, moves: string[], answer: string): Promise<BankRead[]> {
  const pos = positionOf(moves)
  const out: BankRead[] = []
  const seen = new Set<string>()
  for (const m of searchLegal(pos)) {
    const u = toUsi(m)
    if (base(u) === base(answer) || seen.has(base(u))) continue
    const captures = isCapture(moves, u)
    pos.doMove(m)
    const check = pos.inCheck(pos.side)
    pos.undoMove(m)
    if (!captures && !check) continue
    seen.add(base(u))
    const [r] = await e.search(INITIAL_SFEN, moves, {
      nodes: DECOY_NODES,
      multipv: 1,
      searchmoves: [u],
    })
    if (r) out.push({ move: r.move, score: r.score, pv: r.pv.slice(0, 8) })
  }
  return out.sort((a, b) => b.score - a.score)
}

/** 手 u が相手の駒を取る手か */
function isCapture(moves: readonly string[], u: string): boolean {
  if (u.includes('*')) return false
  const board = (sfenAfter(moves).split(' ')[0] ?? '').split('/')
  const file = Number(u[2])
  const rank = u.charCodeAt(3) - 96
  let f = 9
  for (const tok of board[rank - 1].match(/\+?[A-Za-z]|\d/g) ?? []) {
    if (/\d/.test(tok)) f -= Number(tok)
    else {
      if (f === file) return tok.replace('+', '') === tok.replace('+', '').toLowerCase()
      f--
    }
  }
  return false
}

/** 掘った数（どこで落ちたか） */
export const STATS = { screened: 0, screenPass: 0, firstFail: 0, thirdFail: 0, found: 0 }

async function verify(e: UsiEngine, moves: string[], senpo: Senpo): Promise<SenpoBankEntry | null> {
  STATS.screenPass++
  const top = await e.search(INITIAL_SFEN, moves, { nodes: NODES, multipv: 2 })
  const t = top[0]
  if (!t || !top[1] || t.score - top[1].score < MARGIN || t.score < MIN_SCORE) {
    STATS.firstFail++
    return null
  }
  const first = await readChoice(e, moves, t.move)
  if (!first || first.answer.score < MIN_SCORE || first.answer.score - first.other.score < MARGIN) {
    STATS.firstFail++
    return null
  }
  const m1 = [...moves, t.move]
  const replies = await e.search(INITIAL_SFEN, m1, { nodes: NODES, multipv: 2 })
  const best = replies[0]
  if (!best) return null
  const m2 = [...m1, best.move]
  const cut = (c: Candidate): BankRead => ({ move: c.move, score: c.score, pv: c.pv.slice(0, 8) })
  const base = {
    sfen: sfenAfter(moves),
    senpo,
    line: [...moves],
    first,
    reply: { best: cut(best), second: replies[1] ? cut(replies[1]) : null },
    nodes: NODES,
  }
  const [t3, t3b] = await e.search(INITIAL_SFEN, m2, { nodes: NODES, multipv: 2 })
  if (!t3) return null
  // 3手目もはっきり1つなら3手の問題。そうでなければ ▲正解 △応手 の2手の問題（3手目は解説に使うだけ）
  const third =
    t3b && t3.score - t3b.score >= MARGIN && t3.score >= MIN_SCORE
      ? await readChoice(e, m2, t3.move)
      : null
  const decoys = await readDecoys(e, moves, t.move)
  if (
    third &&
    third.answer.score >= MIN_SCORE &&
    third.answer.score - third.other.score >= MARGIN
  ) {
    STATS.found++
    return { ...base, moves: [t.move, best.move, t3.move], third, decoys }
  }
  STATS.thirdFail++
  return { ...base, moves: [t.move, best.move], follow: cut(t3), decoys }
}

// =============================================================================
// 実行
// =============================================================================

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== '--'),
    options: {
      games: { type: 'string', default: '20' },
      jobs: { type: 'string', default: '2' },
      senpo: { type: 'string', default: 'shiken,naka,kyusen' },
      seed: { type: 'string', default: '1' },
      // 前に掘った局面に、まぎれの手の読み（decoys）を足すだけ
      backfill: { type: 'boolean', default: false },
    },
  })
  const missing = engineMissing()
  if (missing) throw new Error(missing)
  const games = Number(values.games)
  const jobs = Number(values.jobs)
  const senpos = (values.senpo as string).split(',') as Senpo[]
  const rng = createRng(Number(values.seed))
  const bank = loadSenpoBank()
  if (values.backfill) {
    const todo = bank.filter((b) => !b.decoys)
    let i = 0
    const w = async () => {
      const e = new UsiEngine()
      await e.init()
      while (i < todo.length) {
        const b = todo[i++]
        b.decoys = await readDecoys(e, b.line, b.moves[0])
      }
      await e.quit()
    }
    await Promise.all(Array.from({ length: Number(values.jobs) }, w))
    bank.sort((a, b) => a.senpo.localeCompare(b.senpo) || a.sfen.localeCompare(b.sfen))
    writeFileSync(SENPO_BANK_PATH, `${JSON.stringify(bank, null, 2)}\n`)
    console.log(`decoys: ${todo.length}`)
    return
  }
  const seen = new Set(bank.map((b) => b.sfen))
  let next = 0
  let found = 0
  // 同時に何本か動かしても、ほかのプロセスが書いた局面を消さない（書く前にファイルを読み直して、合わせる）
  const save = () => {
    const onDisk = existsSync(SENPO_BANK_PATH)
      ? (JSON.parse(readFileSync(SENPO_BANK_PATH, 'utf8')) as SenpoBankEntry[])
      : []
    const mine = new Map(bank.map((b) => [b.sfen, b]))
    const merged = [...onDisk.filter((b) => !mine.has(b.sfen)), ...bank]
    merged.sort((a, b) => a.senpo.localeCompare(b.senpo) || a.sfen.localeCompare(b.sfen))
    writeFileSync(SENPO_BANK_PATH, `${JSON.stringify(merged, null, 2)}\n`)
  }
  const worker = async () => {
    const e = new UsiEngine()
    await e.init()
    while (next < games) {
      const g = next++
      const senpo = senpos[g % senpos.length]
      const own = createRng(rng.int(0, 2 ** 30))
      const out: SenpoBankEntry[] = []
      try {
        await playGame(e, { rng: own, senpo }, out)
      } catch (err) {
        console.error(`game ${g}: ${String(err)}`)
      }
      for (const x of out) {
        if (seen.has(x.sfen)) continue
        seen.add(x.sfen)
        bank.push(x)
        found++
        console.log(
          `${senpo} ${x.moves.join(' ')} ${x.first.answer.score}/${x.first.other.score} ${x.sfen}`,
        )
      }
      save()
      console.error(`game ${g + 1}/${games} (${senpo}) found ${found} ${JSON.stringify(STATS)}`)
    }
    await e.quit()
  }
  await Promise.all(Array.from({ length: jobs }, worker))
  save()
  console.log(`bank: ${bank.length}（今回 ${found}）`)
}

if (process.argv[1]?.endsWith('senpoMine.ts')) await main()
