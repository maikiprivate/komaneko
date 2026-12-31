/**
 * やねうら王どうしで、戦法を決めた棋譜を作る（やり方C）
 *
 *   pnpm --filter @komaneko/api kifu:yaneuraou:generate --strategy ibisha-bougin-vs-shiken --games 20
 *   pnpm --filter @komaneko/api kifu:yaneuraou:generate --strategy all --games 20 --parallel 2 --nodes 300000
 *
 * やり方C:
 *   1. 戦法の手順（strategies/*.ts）の最初の fixedPlies 手は、そのとおりに指す
 *   2. restrictUntilPly 手目までは、手順に出てくる自分の手だけを指せる手にする（go searchmoves）。
 *      順番はエンジンが選ぶ。しぼったいちばんよい手が、しぼらないときより --margin 点以上悪いなら、しぼらずに指す（外れ）
 *   3. そのあとはエンジンに任せる。--random-until 手目までは、候補3手のうち、いちばんよい手から --window 点以内を確率で選ぶ
 *   4. できた棋譜を判定コード（kifu.classify.ts）で見て、期待した戦型・囲い・攻め方でなければ捨てる
 *
 * - 途中で止めても、もう一度動かせば続きから作る（output/<戦法>/state.json に、試した種と結果を書く）
 * - 同じ種（seed）なら同じ棋譜になる（エンジンを1スレッド・局面の数で止めるため）
 * - やねうら王と評価ファイルは setup.sh で入れる（YANEURAOU_BIN・YANEURAOU_EVAL_DIR で場所を変えられる）
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import {
  Color,
  Record as KifuRecord,
  PieceType,
  Position,
  RecordMetadataKey,
  SpecialMoveType,
  Square,
  exportKIF,
} from 'tsshogi'

import {
  HIRATE_SFEN,
  type KifuClassification,
  STYLE_DECIDE_PLY,
  castleOf,
  classifyKifu,
} from '../../../src/modules/admin/kifu/kifu.classify.js'
import { UsiEngine } from './engine.js'
import { STRATEGIES, findStrategy } from './strategies/index.js'
import { type StrategyDef, dependencies, strategyLines } from './strategy.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const YANEURAOU_HOME = process.env.YANEURAOU_HOME ?? path.join(os.homedir(), '.komaneko/yaneuraou')
export const DEFAULT_OUT = path.join(HERE, 'output')

// ---------------------------------------------------------------------------
// 設定
// ---------------------------------------------------------------------------

export interface GenSettings {
  nodes: number
  margin: number
  randomUntil: number
  window: number
  maxPly: number
}

export interface EngineInfo {
  bin: string
  evalDir: string
  /** やねうら王のコミット（短い形）。わからなければ '' */
  commit: string
  /** nn.bin の sha256 */
  evalSha256: string
}

/** しぼるのをやめる点数（戦法で決めていればそちら） */
export function marginOf(def: StrategyDef, s: GenSettings, side: Side): number {
  const m = def.margin
  if (m === undefined) return s.margin
  if (typeof m === 'number') return m
  return m[side] ?? s.margin
}

function marginText(def: StrategyDef, s: GenSettings): string {
  const a = marginOf(def, s, 'sente')
  const b = marginOf(def, s, 'gote')
  return a === b ? `${a}点` : `先手${a}点・後手${b}点`
}

export function genMethodLabel(def: StrategyDef, s: GenSettings): string {
  return `最初の${def.fixedPlies}手を決め、${def.restrictUntilPly}手目まで戦法の手にしぼる（しぼると${marginText(def, s)}より悪くなる手はしぼらない）。${s.randomUntil}手目までは候補から${s.window}点以内を選ぶ。30手目までは飛車を振り直さない`
}

export function genEvalLabel(e: EngineInfo): string {
  const engine = e.commit ? `やねうら王 ${e.commit}` : 'やねうら王'
  return `${engine} / 水匠5（nn.bin ${e.evalSha256.slice(0, 8)}）`
}

export function engineInfo(): EngineInfo {
  const bin = process.env.YANEURAOU_BIN ?? path.join(YANEURAOU_HOME, 'YaneuraOu')
  const evalDir = process.env.YANEURAOU_EVAL_DIR ?? path.join(YANEURAOU_HOME, 'eval')
  const nn = path.join(evalDir, 'nn.bin')
  if (!existsSync(bin) || !existsSync(nn)) {
    throw new Error(
      `やねうら王（${bin}）か評価ファイル（${nn}）がありません。pnpm --filter @komaneko/api kifu:yaneuraou:setup を動かしてください`,
    )
  }
  let commit = ''
  try {
    commit = execFileSync(
      'git',
      ['-C', path.join(YANEURAOU_HOME, 'src'), 'rev-parse', '--short', 'HEAD'],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    ).trim()
  } catch {
    // ソースのないところに入れたとき
  }
  const evalSha256 = createHash('sha256').update(readFileSync(nn)).digest('hex')
  return { bin, evalDir, commit, evalSha256 }
}

// ---------------------------------------------------------------------------
// 小さな道具
// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Side = 'sente' | 'gote'
const sideOf = (ply: number): Side => (ply % 2 === 0 ? 'sente' : 'gote')

/** 戦型 → その側から見た飛車の筋（居飛車は null = １〜４筋） */
const ROOK_FILE: Record<string, number | null> = {
  ibisha: null,
  naka: 5,
  shiken: 6,
  sankan: 7,
  mukai: 8,
  furi_other: 9,
}

interface ShapeTrack {
  rookAchieved: number | null
  rookBroken: number | null
  castleAchieved: number | null
  castleBroken: number | null
  /** 80手目までになった囲い */
  castlesSeen: string[]
}

const newTrack = (): ShapeTrack => ({
  rookAchieved: null,
  rookBroken: null,
  castleAchieved: null,
  castleBroken: null,
  castlesSeen: [],
})

function rookHeld(pos: Position, side: Side, style: string): boolean {
  const color = side === 'sente' ? Color.BLACK : Color.WHITE
  const want = ROOK_FILE[style] ?? null
  for (const square of Square.all) {
    const p = pos.board.at(square)
    if (!p || p.color !== color || p.type !== PieceType.ROOK) continue
    const ownFile = side === 'sente' ? square.file : 10 - square.file
    if (want === null ? ownFile <= 4 : ownFile === want) return true
  }
  return false
}

function updateTrack(t: ShapeTrack, pos: Position, ply: number, side: Side, def: StrategyDef) {
  const exp = def.expect[side]
  const r = rookHeld(pos, side, exp.style)
  if (r && t.rookAchieved === null) t.rookAchieved = ply
  if (!r && t.rookAchieved !== null && t.rookBroken === null) t.rookBroken = ply
  const c = castleOf(pos, side)
  if (c && ply <= 80 && !t.castlesSeen.includes(c)) t.castlesSeen.push(c)
  if (exp.castles) {
    const ok = c !== null && exp.castles.includes(c)
    if (ok && t.castleAchieved === null) t.castleAchieved = ply
    if (!ok && t.castleAchieved !== null && t.castleBroken === null) t.castleBroken = ply
  }
}

/**
 * 飛車の見張り: 戦型が決まる手数（30手目）までは、飛車を自陣の２段目より後ろ（その側から見て８・９段目）の
 * ほかの筋へ動かす手を選ばない（振り直し・居飛車が振る手）。戦型が変わって捨てる局を減らすため
 */
export function rookGuardViolation(
  pos: Position,
  move: string,
  side: Side,
  style: string,
): boolean {
  if (move[1] === '*' || move.length < 4) return false
  const from = new Square(Number(move[0]), move.charCodeAt(1) - 96)
  const piece = pos.board.at(from)
  if (!piece || piece.type !== PieceType.ROOK) return false
  const toFile = Number(move[2])
  const toRank = move.charCodeAt(3) - 96
  const ownFile = side === 'sente' ? toFile : 10 - toFile
  const ownRank = side === 'sente' ? toRank : 10 - toRank
  if (ownRank < 8) return false
  const want = ROOK_FILE[style] ?? null
  return want === null ? ownFile > 4 : ownFile !== want
}

function pickWeighted(
  cands: { move: string; score: number }[],
  window: number,
  rnd: () => number,
): string {
  const best = Math.max(...cands.map((c) => c.score))
  const pool = cands.filter((c) => c.score >= best - window && c.move)
  const weights = pool.map((c) => Math.exp(-(best - c.score) / 20))
  const sum = weights.reduce((a, b) => a + b, 0)
  let x = rnd() * sum
  for (let i = 0; i < pool.length; i++) {
    x -= weights[i] as number
    if (x <= 0) return (pool[i] as { move: string }).move
  }
  return (pool[0] as { move: string }).move
}

/** 日本時間の「2026/12/31 18:00:00」 */
function jstNow(): string {
  const d = new Date(Date.now() + 9 * 3600 * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`
}

// ---------------------------------------------------------------------------
// 期待どおりか
// ---------------------------------------------------------------------------

const STYLE_JA: Record<string, string> = {
  ibisha: '居飛車',
  naka: '中飛車',
  shiken: '四間飛車',
  sankan: '三間飛車',
  mukai: '向かい飛車',
  furi_other: 'その他の振り飛車',
}

/** 期待した戦型・囲い・攻め方と違うところ（空なら期待どおり） */
export function expectationProblems(
  def: StrategyDef,
  c: KifuClassification,
  castlesSeen: { sente: readonly string[]; gote: readonly string[] },
): string[] {
  const out: string[] = []
  for (const side of ['sente', 'gote'] as const) {
    const ja = side === 'sente' ? '先手' : '後手'
    const exp = def.expect[side]
    const style = side === 'sente' ? c.senteStyle : c.goteStyle
    if (style !== exp.style) out.push(`${ja}の戦型が${style ? STYLE_JA[style] : '決まらない'}`)
    if (exp.castles && !exp.castles.some((k) => castlesSeen[side].includes(k))) {
      out.push(`${ja}の囲いができない`)
    }
    const attack = side === 'sente' ? c.senteAttack : c.goteAttack
    if (exp.attack && attack !== exp.attack) out.push(`${ja}の攻め方が${attack ?? 'なし'}`)
  }
  return out
}

// ---------------------------------------------------------------------------
// 1局
// ---------------------------------------------------------------------------

export interface GameSummary {
  strategy: string
  strategyLabel: string
  seed: number
  branch: { sente: number; gote: number }
  genMethod: string
  genEval: string
  settings: GenSettings
  engine: { commit: string; evalSha256: string }
  plies: number
  result: 'sente' | 'gote' | 'draw'
  endReason: string
  seconds: number
  /** しぼっている間に外れた手（手数・側・指した手・しぼると何点悪いか） */
  deviations: { ply: number; side: Side; move: string; diff: number }[]
  /** 戦法の手を指した数 */
  planMovesPlayed: { sente: number; gote: number }
  shape: { sente: ShapeTrack; gote: ShapeTrack }
  classification: KifuClassification
  problems: string[]
  usi: string
  /**
   * しぼり終わり（restrictUntilPly 手目まで指した局面）の評価値。先手から見た点数。
   * 序盤の手順がどちらかに傾いていないかを見る（古い棋譜は opening-eval.ts で足す）
   */
  openingScore?: number | null
}

/** 手番の側から見た点数を、先手から見た点数にする */
export function toSenteScore(score: number, side: Side): number {
  return side === 'sente' ? score : -score
}

async function playGame(
  def: StrategyDef,
  seed: number,
  settings: GenSettings,
  info: EngineInfo,
): Promise<{ summary: GameSummary; kif: string }> {
  const rnd = mulberry32(seed * 7919 + 17)
  const started = Date.now()
  const lines = strategyLines(def)
  if (lines instanceof Error) throw lines
  const line = lines[(seed - 1) % lines.length] as (typeof lines)[number]
  const plan = line.moves
  const deps = dependencies(plan)

  const engines = {
    sente: new UsiEngine({ bin: info.bin, evalDir: info.evalDir }),
    gote: new UsiEngine({ bin: info.bin, evalDir: info.evalDir }),
  }
  await Promise.all([engines.sente.init(), engines.gote.init()])

  const record = new KifuRecord()
  const position = Position.newBySFEN(HIRATE_SFEN) as Position
  const moves: string[] = []
  const played = new Set<number>()
  const planMovesPlayed = { sente: 0, gote: 0 }
  const deviations: GameSummary['deviations'] = []
  let openingScore: number | null = null
  const track = { sente: newTrack(), gote: newTrack() }
  let result: GameSummary['result'] = 'draw'
  let endReason = 'max_moves'
  let special: SpecialMoveType = SpecialMoveType.MAX_MOVES
  const comments = new Map<number, string>()

  /** 候補から1手選ぶ（飛車の見張りに合わない手は外す。全部外れるなら外さない） */
  const choose = (
    cands: { move: string; score: number }[],
    bestmove: string,
    ply: number,
    side: Side,
    randomize: boolean,
  ): string => {
    if (bestmove === 'resign' || bestmove === 'win' || cands.length === 0) return bestmove
    const style = def.expect[side].style
    const ok =
      ply < STYLE_DECIDE_PLY
        ? cands.filter((c) => !rookGuardViolation(position, c.move, side, style))
        : cands
    const pool = ok.length > 0 ? ok : cands
    if (!randomize) return pool === cands ? bestmove : (pool[0] as { move: string }).move
    return pickWeighted(pool, settings.window, rnd)
  }

  try {
    for (let ply = 0; ply < settings.maxPly; ply++) {
      const side = sideOf(ply)
      const engine = engines[side]
      const randomize = ply < settings.randomUntil
      // 戦型が決まるまでは、飛車の見張りで外す手があっても選べるよう候補を多めに出す
      const multipv = ply < STYLE_DECIDE_PLY ? 5 : randomize ? 3 : 1
      let move: string

      if (ply < def.fixedPlies) {
        move = plan[ply] as string
        played.add(ply)
        planMovesPlayed[side]++
        if (ply === def.fixedPlies - 1) {
          comments.set(
            ply + 1,
            `（ここまで決めた手順。${def.restrictUntilPly}手目までは戦法の手にしぼる）`,
          )
        }
      } else {
        const allowed: { move: string; idx: number }[] = []
        if (ply < def.restrictUntilPly) {
          for (let i = side === 'sente' ? 0 : 1; i < plan.length; i += 2) {
            if (played.has(i) || !(deps[i] as number[]).every((d) => played.has(d))) continue
            const mv = position.createMoveByUSI(plan[i] as string)
            if (mv && position.isValidMove(mv)) allowed.push({ move: plan[i] as string, idx: i })
          }
        }
        if (allowed.length > 0) {
          const restricted = await engine.search(moves, {
            nodes: settings.nodes,
            multipv: Math.min(3, allowed.length),
            searchmoves: allowed.map((a) => a.move),
          })
          const free = await engine.search(moves, { nodes: settings.nodes, multipv })
          const rBest = restricted.candidates[0]?.score ?? -100000
          // くらべるのは、飛車の見張りに合う手のうち、いちばんよい手
          const style = def.expect[side].style
          const freeOk =
            ply < STYLE_DECIDE_PLY
              ? free.candidates.filter((c) => !rookGuardViolation(position, c.move, side, style))
              : free.candidates
          const fBest = (freeOk.length > 0 ? freeOk : free.candidates)[0]?.score ?? -100000
          if (restricted.bestmove === 'resign' || fBest - rBest > marginOf(def, settings, side)) {
            move = choose(free.candidates, free.bestmove, ply, side, randomize)
            deviations.push({ ply: ply + 1, side, move, diff: fBest - rBest })
            comments.set(ply + 1, `（戦法の手から外れた: しぼると ${fBest - rBest} 点悪い）`)
          } else {
            move =
              randomize && restricted.candidates.length > 0
                ? pickWeighted(restricted.candidates, settings.window, rnd)
                : restricted.bestmove
          }
          const hit = allowed.find((a) => a.move === move)
          if (hit) {
            played.add(hit.idx)
            planMovesPlayed[side]++
          }
        } else {
          const r = await engine.search(moves, { nodes: settings.nodes, multipv })
          if (ply === def.restrictUntilPly && r.candidates[0]) {
            openingScore = toSenteScore(r.candidates[0].score, side)
          }
          move = choose(r.candidates, r.bestmove, ply, side, randomize)
        }
      }

      if (move === 'resign') {
        result = side === 'sente' ? 'gote' : 'sente'
        endReason = 'resign'
        special = SpecialMoveType.RESIGN
        break
      }
      if (move === 'win') {
        result = side
        endReason = 'jishogi'
        special = SpecialMoveType.ENTERING_OF_KING
        break
      }
      const mv = record.position.createMoveByUSI(move)
      if (!mv || !record.append(mv)) throw new Error(`指せない手: ${move}（${ply + 1}手目）`)
      position.doMove(
        position.createMoveByUSI(move) as NonNullable<ReturnType<Position['createMoveByUSI']>>,
      )
      moves.push(move)
      const c = comments.get(ply + 1)
      if (c) record.current.comment = c
      updateTrack(track.sente, position, ply + 1, 'sente', def)
      updateTrack(track.gote, position, ply + 1, 'gote', def)
      if (record.getRepetitionCount(record.position) >= 4) {
        result = 'draw'
        endReason = 'sennichite'
        special = SpecialMoveType.REPETITION_DRAW
        break
      }
    }
  } finally {
    await Promise.all([engines.sente.quit(), engines.gote.quit()])
  }
  record.append(special)

  const genMethod = genMethodLabel(def, settings)
  const genEval = genEvalLabel(info)
  const md = record.metadata
  md.setStandardMetadata(RecordMetadataKey.TITLE, `${def.label}（やねうら王 自己対局）`)
  md.setStandardMetadata(RecordMetadataKey.BLACK_NAME, `やねうら王（水匠5） ${def.sente.label}`)
  md.setStandardMetadata(RecordMetadataKey.WHITE_NAME, `やねうら王（水匠5） ${def.gote.label}`)
  md.setStandardMetadata(RecordMetadataKey.START_DATETIME, jstNow())
  md.setStandardMetadata(RecordMetadataKey.STRATEGY, def.label)
  md.setStandardMetadata(
    RecordMetadataKey.NOTE,
    `${genMethod}。1手 ${settings.nodes} 局面。${genEval}。seed=${seed}・分かれ ${line.senteBranch + 1}-${line.goteBranch + 1}`,
  )

  const classification = classifyKifu(HIRATE_SFEN, moves)
  const problems = expectationProblems(def, classification, {
    sente: track.sente.castlesSeen,
    gote: track.gote.castlesSeen,
  })
  if (moves.length < 30) problems.push(`短すぎる（${moves.length}手）`)
  return {
    kif: exportKIF(record),
    summary: {
      strategy: def.key,
      strategyLabel: def.label,
      seed,
      branch: { sente: line.senteBranch + 1, gote: line.goteBranch + 1 },
      genMethod,
      genEval,
      settings,
      engine: { commit: info.commit, evalSha256: info.evalSha256 },
      plies: moves.length,
      result,
      endReason,
      seconds: Math.round((Date.now() - started) / 100) / 10,
      deviations,
      planMovesPlayed,
      shape: track,
      classification,
      problems,
      usi: moves.join(' '),
      openingScore,
    },
  }
}

// ---------------------------------------------------------------------------
// 1戦法を N 局（続きから）
// ---------------------------------------------------------------------------

export interface StrategyState {
  strategy: string
  attempts: { [seed: string]: { accepted: boolean; problems: string[]; seconds: number } }
}

export const gameFileName = (key: string, seed: number) => `${key}-${String(seed).padStart(4, '0')}`

export function readState(dir: string, key: string): StrategyState {
  const file = path.join(dir, 'state.json')
  if (!existsSync(file)) return { strategy: key, attempts: {} }
  return JSON.parse(readFileSync(file, 'utf8')) as StrategyState
}

async function generateStrategy(
  def: StrategyDef,
  opts: { games: number; parallel: number; outDir: string; maxAttempts: number },
  settings: GenSettings,
  info: EngineInfo,
) {
  const dir = path.join(opts.outDir, def.key)
  mkdirSync(dir, { recursive: true })
  const state = readState(dir, def.key)
  const save = () =>
    writeFileSync(path.join(dir, 'state.json'), `${JSON.stringify(state, null, 2)}\n`)
  const accepted = () => Object.values(state.attempts).filter((a) => a.accepted).length
  const tried = () => Object.keys(state.attempts).length
  let nextSeed = Math.max(0, ...Object.keys(state.attempts).map(Number)) + 1
  let running = 0
  const started = Date.now()
  console.log(
    `${def.key}（${def.label}）: いま ${accepted()} 局（試した ${tried()} 局）。${opts.games} 局まで作る`,
  )

  const worker = async () => {
    while (accepted() + running < opts.games && tried() + running < opts.maxAttempts) {
      const seed = nextSeed++
      running++
      try {
        const { summary, kif } = await playGame(def, seed, settings, info)
        const ok = summary.problems.length === 0
        if (ok) {
          const name = gameFileName(def.key, seed)
          writeFileSync(path.join(dir, `${name}.kif`), kif)
          writeFileSync(path.join(dir, `${name}.json`), `${JSON.stringify(summary, null, 2)}\n`)
        }
        state.attempts[String(seed)] = {
          accepted: ok,
          problems: summary.problems,
          seconds: summary.seconds,
        }
        save()
        console.log(
          `  seed ${seed}: ${ok ? '採用' : `捨てた（${summary.problems.join('・')}）`} ${summary.plies}手 ${summary.result} ${summary.seconds}秒`,
        )
      } finally {
        running--
      }
    }
  }
  await Promise.all(Array.from({ length: opts.parallel }, worker))

  const rejected = Object.values(state.attempts).filter((a) => !a.accepted)
  const reasons = new Map<string, number>()
  for (const r of rejected) for (const p of r.problems) reasons.set(p, (reasons.get(p) ?? 0) + 1)
  const sec = ((Date.now() - started) / 1000).toFixed(0)
  console.log(
    `${def.key}: 採用 ${accepted()} 局・捨てた ${rejected.length} 局（${sec} 秒）${[...reasons].map(([k, v]) => ` ${k}×${v}`).join('')}`,
  )
  if (accepted() < opts.games) {
    console.log(
      `  ${opts.games} 局に届きませんでした（試すのは ${opts.maxAttempts} 局まで）。戦法の手順を見直してください`,
    )
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      strategy: { type: 'string' },
      games: { type: 'string', default: '20' },
      parallel: { type: 'string', default: '2' },
      nodes: { type: 'string', default: '300000' },
      out: { type: 'string', default: DEFAULT_OUT },
      margin: { type: 'string', default: '150' },
      'random-until': { type: 'string', default: '60' },
      window: { type: 'string', default: '40' },
      'max-ply': { type: 'string', default: '256' },
      'max-attempts': { type: 'string' },
      list: { type: 'boolean', default: false },
    },
  })
  if (values.list || !values.strategy) {
    console.log('戦法（--strategy に key を書く。all ですべて。カンマで区切って複数）:')
    for (const s of STRATEGIES) console.log(`  ${s.key.padEnd(30)} ${s.label}`)
    if (!values.strategy) process.exitCode = values.list ? 0 : 1
    return
  }
  const defs =
    values.strategy === 'all'
      ? STRATEGIES
      : values.strategy.split(',').map((k) => findStrategy(k.trim()))
  const games = Number(values.games)
  const settings: GenSettings = {
    nodes: Number(values.nodes),
    margin: Number(values.margin),
    randomUntil: Number(values['random-until']),
    window: Number(values.window),
    maxPly: Number(values['max-ply']),
  }
  const info = engineInfo()
  console.log(
    `エンジン: ${genEvalLabel(info)}。1手 ${settings.nodes} 局面・同時に ${values.parallel} 局`,
  )
  for (const def of defs) {
    await generateStrategy(
      def,
      {
        games,
        parallel: Number(values.parallel),
        outDir: path.resolve(values.out ?? DEFAULT_OUT),
        maxAttempts: values['max-attempts'] ? Number(values['max-attempts']) : games * 3,
      },
      settings,
      info,
    )
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
