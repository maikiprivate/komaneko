/**
 * やねうら王どうしで、戦法を決めて対局させ、KIF を作る（試作）
 *
 * 使い方:
 *   YANEURAOU_BIN=... YANEURAOU_EVAL_DIR=... npx tsx selfplay.ts \
 *     --matchup shiken-vs-bougin --method A --games 3 --nodes 200000 --out ../../docs/research/yaneuraou-selfplay-kifu
 *
 * やり方:
 *   A = 序盤の手順（plans.ts の line）をそのまま指してから、エンジンに任せる
 *   C = 戦型を決める最初の数手（plans.ts の core）だけ決めた手順で指し、そのあとは B と同じ
 *   B = 序盤は line に出てくる自分の手だけを指せる手にする（go searchmoves）。順番はエンジンが選ぶ。
 *       ただし、しぼった手のいちばんよい手が、しぼらないときより MARGIN 点以上悪いなら、しぼらずに指す（外れ）
 * ばらつき: 序盤のあと RANDOM_UNTIL 手目までは MultiPV 3 で、いちばんよい手から WINDOW 点以内の手を確率で選ぶ
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  Color,
  PieceType,
  Position,
  Record,
  RecordMetadataKey,
  SpecialMoveType,
  Square,
  exportKIF,
} from 'tsshogi'
import { castleOf, classifyKifu, type KifuClassification } from './classify.ts'
import { UsiEngine } from './engine.ts'
import { type Matchup, type SideShape, findMatchup } from './plans.ts'

// ---------------------------------------------------------------------------
// 引数
// ---------------------------------------------------------------------------

function arg(name: string, def?: string): string {
  const i = process.argv.indexOf(`--${name}`)
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1] as string
  if (def === undefined) throw new Error(`--${name} を指定してください`)
  return def
}

const BIN = process.env.YANEURAOU_BIN ?? ''
const EVAL_DIR = process.env.YANEURAOU_EVAL_DIR ?? ''
if (!BIN || !EVAL_DIR) {
  console.error('YANEURAOU_BIN と YANEURAOU_EVAL_DIR を指定してください')
  process.exit(1)
}

const METHOD_LABEL = {
  A: '序盤の手順を決めてから指させる',
  B: '序盤だけ指せる手をしぼる',
  C: '最初の数手を決め、そのあと序盤だけ指せる手をしぼる',
} as const
const MATCHUP = findMatchup(arg('matchup'))
const METHOD = arg('method', 'A') as 'A' | 'B' | 'C'
const GAMES = Number(arg('games', '3'))
const NODES = Number(arg('nodes', '200000'))
const PARALLEL = Number(arg('parallel', '2'))
const SEED0 = Number(arg('seed', '1'))
const OUT = resolve(arg('out', 'out'))
const MAX_PLY = Number(arg('max-ply', '256'))
const RANDOM_UNTIL = Number(arg('random-until', '60'))
const WINDOW = Number(arg('window', '40'))
const MARGIN = Number(arg('margin', '150'))
/** やり方B で、しぼるのをやめる手数 */
const B_MAX_PLY = Number(arg('b-max-ply', '50'))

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

/** USI のマス（"7g"）→ [筋, 段] */
const sq = (s: string): [number, number] => [Number(s[0]), s.charCodeAt(1) - 96]

/** その手が通るマス（動く前・動いたあと・途中のマス）。駒打ちは打つマスだけ */
function squaresOf(move: string): string[] {
  if (move[1] === '*') return [move.slice(2, 4)]
  const [f1, r1] = sq(move.slice(0, 2))
  const [f2, r2] = sq(move.slice(2, 4))
  const out = [move.slice(0, 2), move.slice(2, 4)]
  const df = Math.sign(f2 - f1)
  const dr = Math.sign(r2 - r1)
  const straight = f1 === f2 || r1 === r2 || Math.abs(f2 - f1) === Math.abs(r2 - r1)
  if (straight) {
    let f = f1 + df
    let r = r1 + dr
    while (f !== f2 || r !== r2) {
      out.push(`${f}${String.fromCharCode(96 + r)}`)
      f += df
      r += dr
    }
  }
  return out
}

/** 手順の中の、同じ側の手どうしの「先にこれを指しておく」関係（同じマスを使う手） */
function dependencies(line: string[]): number[][] {
  return line.map((m, j) => {
    const mine = new Set(squaresOf(m))
    const deps: number[] = []
    for (let i = j - 2; i >= 0; i -= 2) {
      if (squaresOf(line[i] as string).some((s) => mine.has(s))) deps.push(i)
    }
    return deps
  })
}

const sideOf = (ply: number) => (ply % 2 === 0 ? 'sente' : 'gote') as 'sente' | 'gote'

// ---------------------------------------------------------------------------
// 形を見る
// ---------------------------------------------------------------------------

interface ShapeTrack {
  rookAchieved: number | null
  rookBroken: number | null
  castleAchieved: number | null
  castleBroken: number | null
  lastCastle: string | null
  bouginAchieved: number | null
}

const newTrack = (): ShapeTrack => ({
  rookAchieved: null,
  rookBroken: null,
  castleAchieved: null,
  castleBroken: null,
  lastCastle: null,
  bouginAchieved: null,
})

function rookHeld(pos: Position, side: 'sente' | 'gote', shape: SideShape): boolean {
  const color = side === 'sente' ? Color.BLACK : Color.WHITE
  for (const square of Square.all) {
    const p = pos.board.at(square)
    if (!p || p.color !== color || p.type !== PieceType.ROOK) continue
    if (shape.rookFile === 'ibisha') {
      const ownFile = side === 'sente' ? square.file : 10 - square.file
      if (ownFile <= 4) return true
    } else if (square.file === shape.rookFile) return true
  }
  return false
}

function bougin(pos: Position, side: 'sente' | 'gote', shape: SideShape): boolean {
  if (!shape.bouginSquares) return false
  const color = side === 'sente' ? Color.BLACK : Color.WHITE
  return shape.bouginSquares.some((s) => {
    const [f, r] = sq(s)
    const p = pos.board.at(new Square(f, r))
    return !!p && p.color === color && p.type === PieceType.SILVER
  })
}

function updateTrack(t: ShapeTrack, pos: Position, ply: number, side: 'sente' | 'gote', shape: SideShape) {
  const r = rookHeld(pos, side, shape)
  if (r && t.rookAchieved === null) t.rookAchieved = ply
  if (!r && t.rookAchieved !== null && t.rookBroken === null) t.rookBroken = ply
  const c = castleOf(pos, side)
  const ok = c !== null && shape.castles.includes(c)
  if (ok && t.castleAchieved === null) t.castleAchieved = ply
  if (ok) t.lastCastle = c
  if (!ok && t.castleAchieved !== null && t.castleBroken === null) t.castleBroken = ply
  if (bougin(pos, side, shape) && t.bouginAchieved === null) t.bouginAchieved = ply
}

// ---------------------------------------------------------------------------
// 1局
// ---------------------------------------------------------------------------

interface GameResult {
  file: string
  matchup: string
  method: 'A' | 'B' | 'C'
  seed: number
  moves: string[]
  plies: number
  result: string
  seconds: number
  /** やり方B: 戦法の手として指した手の数・外れた手 */
  planMovesPlayed: { sente: number; gote: number }
  deviations: Array<{ ply: number; side: string; free: string; diff: number }>
  /** 序盤（決めた手順 / しぼった手）が終わった手数 */
  openingEndPly: number
  shape: { sente: ShapeTrack; gote: ShapeTrack }
  classification: KifuClassification
}

function pickWeighted(cands: { move: string; score: number }[], rnd: () => number): string {
  const best = Math.max(...cands.map((c) => c.score))
  const pool = cands.filter((c) => c.score >= best - WINDOW && c.move)
  const weights = pool.map((c) => Math.exp(-(best - c.score) / 20))
  const sum = weights.reduce((a, b) => a + b, 0)
  let x = rnd() * sum
  for (let i = 0; i < pool.length; i++) {
    x -= weights[i] as number
    if (x <= 0) return (pool[i] as { move: string }).move
  }
  return (pool[0] as { move: string }).move
}

async function playGame(m: Matchup, index: number): Promise<GameResult> {
  const seed = SEED0 * 1000 + index
  const rnd = mulberry32(seed)
  const started = Date.now()
  const engines = {
    sente: new UsiEngine({ bin: BIN, evalDir: EVAL_DIR }),
    gote: new UsiEngine({ bin: BIN, evalDir: EVAL_DIR }),
  }
  await Promise.all([engines.sente.init(), engines.gote.init()])

  const record = new Record()
  const position = Position.newBySFEN(record.initialPosition.sfen) as Position
  const moves: string[] = []
  const deps = dependencies(m.line)
  const playedLine = new Set<number>()
  const bDone = { sente: false, gote: false }
  const planMovesPlayed = { sente: 0, gote: 0 }
  const deviations: GameResult['deviations'] = []
  const track = { sente: newTrack(), gote: newTrack() }
  const comments = new Map<number, string>()
  let openingEndPly = METHOD === 'A' ? m.line.length : 0
  let result = '最大手数'
  let special: SpecialMoveType = SpecialMoveType.MAX_MOVES

  updateTrack(track.sente, position, 0, 'sente', m.sente)
  updateTrack(track.gote, position, 0, 'gote', m.gote)

  for (let ply = 0; ply < MAX_PLY; ply++) {
    const side = sideOf(ply)
    const engine = engines[side]
    let move: string

    if (METHOD === 'A' && ply < m.line.length) {
      move = m.line[ply] as string
      if (ply === m.line.length - 1) comments.set(ply + 1, '（ここまで決めた手順）')
    } else if (METHOD === 'C' && ply < m.core) {
      // やり方C: 戦型を決める最初の数手だけ決めた手順で指す
      move = m.line[ply] as string
      playedLine.add(ply)
      planMovesPlayed[side]++
      if (ply === m.core - 1) comments.set(ply + 1, '（ここまで決めた手順。ここからは戦法の手だけにしぼる）')
    } else {
      // やり方B: 戦法の手のうち、いま指せる手
      let allowed: { move: string; idx: number }[] = []
      if (METHOD !== 'A' && !bDone[side] && ply < B_MAX_PLY) {
        for (let i = side === 'sente' ? 0 : 1; i < m.line.length; i += 2) {
          if (playedLine.has(i)) continue
          if (!(deps[i] as number[]).every((d) => playedLine.has(d))) continue
          const mv = position.createMoveByUSI(m.line[i] as string)
          if (mv && position.isValidMove(mv)) allowed.push({ move: m.line[i] as string, idx: i })
        }
        if (allowed.length === 0) {
          bDone[side] = true
          if (bDone.sente && bDone.gote && openingEndPly === 0) openingEndPly = ply
        }
      }
      const randomize = ply < RANDOM_UNTIL
      const multipv = randomize ? 3 : 1
      if (allowed.length > 0) {
        const restricted = await engine.search(moves, {
          nodes: NODES,
          multipv: Math.min(multipv, allowed.length),
          searchmoves: allowed.map((a) => a.move),
        })
        const free = await engine.search(moves, { nodes: NODES, multipv })
        const rBest = restricted.candidates[0]?.score ?? -100000
        const fBest = free.candidates[0]?.score ?? -100000
        if (restricted.bestmove === 'resign' || fBest - rBest > MARGIN) {
          move = randomize && free.candidates.length > 0 ? pickWeighted(free.candidates, rnd) : free.bestmove
          deviations.push({ ply: ply + 1, side, free: move, diff: fBest - rBest })
          comments.set(ply + 1, `（戦法の手から外れた: しぼると ${fBest - rBest} 点悪い）`)
        } else {
          move =
            randomize && restricted.candidates.length > 0
              ? pickWeighted(restricted.candidates, rnd)
              : restricted.bestmove
        }
        const hit = allowed.find((a) => a.move === move)
        if (hit) {
          playedLine.add(hit.idx)
          planMovesPlayed[side]++
        }
        if (free.bestmove === 'resign' && fBest < -3000) move = 'resign'
      } else {
        if (METHOD !== 'A' && !bDone[side]) {
          bDone[side] = true
        }
        if (METHOD !== 'A' && bDone.sente && bDone.gote && openingEndPly === 0) openingEndPly = ply
        const r = await engine.search(moves, { nodes: NODES, multipv })
        move =
          r.bestmove === 'resign' || r.bestmove === 'win' || !randomize || r.candidates.length === 0
            ? r.bestmove
            : pickWeighted(r.candidates, rnd)
      }
    }

    if (move === 'resign') {
      result = `${side === 'sente' ? '後手' : '先手'}の勝ち（投了）`
      special = SpecialMoveType.RESIGN
      break
    }
    if (move === 'win') {
      result = `${side === 'sente' ? '先手' : '後手'}の勝ち（入玉宣言）`
      special = SpecialMoveType.ENTERING_OF_KING
      break
    }
    const mv = record.position.createMoveByUSI(move)
    if (!mv || !record.append(mv)) throw new Error(`指せない手: ${move}（${ply + 1}手目）`)
    position.doMove(position.createMoveByUSI(move) as NonNullable<ReturnType<Position['createMoveByUSI']>>)
    moves.push(move)
    const c = comments.get(ply + 1)
    if (c) record.current.comment = c
    updateTrack(track.sente, position, ply + 1, 'sente', m.sente)
    updateTrack(track.gote, position, ply + 1, 'gote', m.gote)
    if (record.getRepetitionCount(record.position) >= 4) {
      result = '千日手'
      special = SpecialMoveType.REPETITION_DRAW
      break
    }
  }
  if (METHOD !== 'A' && openingEndPly === 0) openingEndPly = Math.min(B_MAX_PLY, moves.length)
  record.append(special)
  await Promise.all([engines.sente.quit(), engines.gote.quit()])

  const name = `${METHOD}-${String(index + 1).padStart(2, '0')}`
  const md = record.metadata
  md.setStandardMetadata(RecordMetadataKey.TITLE, `やねうら王 自己対局（試作） ${m.label}`)
  md.setStandardMetadata(RecordMetadataKey.BLACK_NAME, `やねうら王（水匠5） ${m.sente.label}`)
  md.setStandardMetadata(RecordMetadataKey.WHITE_NAME, `やねうら王（水匠5） ${m.gote.label}`)
  md.setStandardMetadata(RecordMetadataKey.STRATEGY, m.label)
  md.setStandardMetadata(
    RecordMetadataKey.NOTE,
    `やり方${METHOD}（${METHOD_LABEL[METHOD]}） nodes=${NODES} seed=${seed}`,
  )
  const dir = join(OUT, m.key)
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${name}.kif`)
  writeFileSync(file, exportKIF(record))

  return {
    file,
    matchup: m.key,
    method: METHOD,
    seed,
    moves,
    plies: moves.length,
    result,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    planMovesPlayed,
    deviations,
    openingEndPly,
    shape: track,
    classification: classifyKifu(record.initialPosition.sfen, moves),
  }
}

// ---------------------------------------------------------------------------
// まとめて
// ---------------------------------------------------------------------------

async function main() {
  const results: GameResult[] = []
  let next = 0
  const workers = Array.from({ length: PARALLEL }, async () => {
    while (next < GAMES) {
      const i = next++
      const r = await playGame(MATCHUP, i)
      console.log(
        `${MATCHUP.key} ${r.method}-${i + 1}: ${r.plies}手 ${r.result} ${r.seconds}秒 戦型=${r.classification.senteStyle}/${r.classification.goteStyle} 囲い=${r.classification.senteCastle}/${r.classification.goteCastle} 外れ=${r.deviations.length}`,
      )
      results.push(r)
    }
  })
  await Promise.all(workers)
  results.sort((a, b) => a.file.localeCompare(b.file))

  // ばらつき: 2局ずつ比べて、はじめて違う手になった手数
  const diverge: number[] = []
  for (let i = 0; i < results.length; i++)
    for (let j = i + 1; j < results.length; j++) {
      const a = (results[i] as GameResult).moves
      const b = (results[j] as GameResult).moves
      let k = 0
      while (k < a.length && k < b.length && a[k] === b[k]) k++
      diverge.push(k + 1)
    }

  const summaryFile = join(OUT, MATCHUP.key, `${METHOD}-summary.json`)
  writeFileSync(
    summaryFile,
    `${JSON.stringify({ matchup: MATCHUP.key, method: METHOD, nodes: NODES, diverge, games: results.map(({ moves, ...r }) => ({ ...r, file: r.file.replace(`${OUT}/`, ''), usi: moves.join(' ') })) }, null, 2)}\n`,
  )
  console.log(`まとめ: ${summaryFile}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
