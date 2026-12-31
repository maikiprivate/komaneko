/**
 * サーバーの CPU（やねうら王）の段と、アプリの自作 CPU を対局させる（手元用。強さの調整）
 *
 *   YANEURAOU_BIN=... YANEURAOU_EVAL_DIR=... npx tsx scripts/cpu/match.ts --level oyo --games 30 --out /tmp/match
 *
 * - やねうら王の側は API と同じ部品（CpuService）で指す。自作 CPU はアプリのコードをそのまま使う
 * - 先後を1局ごとに入れ替える。320手で終わらなければ引き分け
 * - 終わったあと、別のやねうら王（--ref-nodes 局面。既定 20万）で全部の局面に点数を付け、
 *   1手で大きく損した手（悪手）を数える
 *
 * 引数: --level（oyo / jokyu / shodan）--games --seed --out --ref-nodes
 *       --opponent（自作 CPU の段。既定 honki）
 *       --nodes --multipv --temperature --max-loss（段の値を上書きして試す）
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

import { chooseMove, createSeededRng } from '../../../app/lib/cpu/chooseMove'
import { type CpuLevelId, getCpuLevel } from '../../../app/lib/cpu/levels'
import { fromUsiMove, toUsiMove } from '../../../app/lib/cpu/server/usi'
import { createGame, currentState, playMoveUnchecked } from '../../../app/lib/shogi/game'
import {
  SERVER_CPU_LEVELS,
  type ServerCpuLevel,
  isServerCpuLevelId,
} from '../../src/modules/cpu/cpu.levels.js'
import { CpuService } from '../../src/modules/cpu/cpu.service.js'
import { createYaneuraouPool } from '../../src/modules/cpu/engine-pool.js'
import { MATE_SCORE, UsiEngine } from '../../src/modules/cpu/usi-engine.js'

const { values } = parseArgs({
  options: {
    level: { type: 'string', default: 'oyo' },
    games: { type: 'string', default: '10' },
    seed: { type: 'string', default: '1' },
    out: { type: 'string', default: '' },
    'ref-nodes': { type: 'string', default: '200000' },
    opponent: { type: 'string', default: 'honki' },
    nodes: { type: 'string' },
    multipv: { type: 'string' },
    temperature: { type: 'string' },
    'max-loss': { type: 'string' },
    'max-plies': { type: 'string', default: '320' },
    'opp-nodes': { type: 'string' },
    'opp-multipv': { type: 'string' },
    'opp-temperature': { type: 'string' },
    'opp-max-loss': { type: 'string' },
  },
})

const bin = process.env.YANEURAOU_BIN ?? ''
const evalDir = process.env.YANEURAOU_EVAL_DIR ?? ''
if (!isServerCpuLevelId(values.level)) throw new Error(`段がちがう: ${values.level}`)
const base = SERVER_CPU_LEVELS[values.level]
const level: ServerCpuLevel = {
  ...base,
  nodes: values.nodes ? Number(values.nodes) : base.nodes,
  multipv: values.multipv ? Number(values.multipv) : base.multipv,
  temperature: values.temperature ? Number(values.temperature) : base.temperature,
  maxLoss: values['max-loss'] ? Number(values['max-loss']) : base.maxLoss,
}
// 相手: アプリの自作 CPU の段（honki など）か、サーバーの段（oyo など。--opp-nodes などで上書き）
const opponentIsServer = isServerCpuLevelId(values.opponent)
const opponent = opponentIsServer
  ? String(values.opponent)
  : (getCpuLevel(values.opponent).id as CpuLevelId)
const games = Number(values.games)
const seed = Number(values.seed)
const refNodes = Number(values['ref-nodes'])
const maxPlies = Number(values['max-plies'])

// 段の値を上書きして使う（このスクリプトの中だけ）。相手もサーバーの段なら、別の名前で入れておく
const OPP_ID = '__opponent' as ServerCpuLevel['id']
SERVER_CPU_LEVELS[level.id] = level
if (opponentIsServer && isServerCpuLevelId(values.opponent)) {
  const ob = SERVER_CPU_LEVELS[values.opponent]
  ;(SERVER_CPU_LEVELS as Record<string, ServerCpuLevel>)[OPP_ID] = {
    ...ob,
    nodes: values['opp-nodes'] ? Number(values['opp-nodes']) : ob.nodes,
    multipv: values['opp-multipv'] ? Number(values['opp-multipv']) : ob.multipv,
    temperature: values['opp-temperature'] ? Number(values['opp-temperature']) : ob.temperature,
    maxLoss: values['opp-max-loss'] ? Number(values['opp-max-loss']) : ob.maxLoss,
  }
}

const pool = createYaneuraouPool(
  { bin, evalDir, hashMb: 16 },
  { size: 1, maxQueue: 1, queueTimeoutMs: 60_000 },
)
const ref = await UsiEngine.start({ bin, evalDir, hashMb: 64 })

/** 点数の上限（これより大きい差は同じとみなす） */
const CLIP = 3000
const clip = (v: number) => Math.max(-CLIP, Math.min(CLIP, v))

interface GameLog {
  index: number
  yaneuraouIsSente: boolean
  winner: 'yaneuraou' | 'opponent' | 'draw'
  reason: string
  plies: number
  moves: string[]
  /** やねうら王の手にかかった時間（サーバーの中、ミリ秒） */
  yaneuraouMs: number[]
  /** 1手ごとの損（参照のエンジンで見た点数の差。正なら損） */
  drops: number[]
  /** 1手前の局面の点数（指す側から見て） */
  before: number[]
}

async function playOne(index: number): Promise<GameLog> {
  const rng = createSeededRng(seed * 1000 + index)
  const service = new CpuService(pool, rng)
  const yaneuraouIsSente = index % 2 === 0
  let game = createGame()
  const moves: string[] = []
  const yaneuraouMs: number[] = []
  let reason = 'maxPlies'
  while (!game.result && moves.length < maxPlies) {
    const state = currentState(game)
    const yaTurn = (state.turn === 'sente') === yaneuraouIsSente
    let move: ReturnType<typeof fromUsiMove>
    if (yaTurn) {
      const r = await service.getMove({ level: level.id, moves })
      yaneuraouMs.push(r.elapsedMs)
      move = fromUsiMove(state, r.move)
      if (!move) throw new Error(`やねうら王の手が指せない: ${r.move} (${moves.join(' ')})`)
    } else if (opponentIsServer) {
      const r = await service.getMove({ level: OPP_ID, moves })
      move = fromUsiMove(state, r.move)
      if (!move) throw new Error(`相手の手が指せない: ${r.move}`)
    } else {
      move = chooseMove(state, opponent as CpuLevelId, { rng, game })
      if (!move) break
    }
    moves.push(toUsiMove(move))
    game = playMoveUnchecked(game, move)
  }
  let winner: GameLog['winner'] = 'draw'
  if (game.result) {
    reason = game.result.reason
    if (game.result.winner) {
      winner = (game.result.winner === 'sente') === yaneuraouIsSente ? 'yaneuraou' : 'opponent'
    }
  }
  // 全部の局面に点数を付ける（指す側から見て）
  const scores: number[] = []
  for (let k = 0; k <= moves.length; k++) {
    if (k === moves.length && game.result?.reason === 'checkmate') {
      scores.push(-MATE_SCORE)
      continue
    }
    const r = await ref.search({
      position: 'startpos',
      moves: moves.slice(0, k),
      nodes: refNodes,
      timeMs: 10_000,
      multipv: 1,
    })
    scores.push(r.candidates[0]?.score ?? 0)
  }
  const drops: number[] = []
  const before: number[] = []
  for (let k = 0; k < moves.length; k++) {
    before.push(clip(scores[k] ?? 0))
    drops.push(clip(scores[k] ?? 0) - clip(-(scores[k + 1] ?? 0)))
  }
  return {
    index,
    yaneuraouIsSente,
    winner,
    reason,
    plies: moves.length,
    moves,
    yaneuraouMs,
    drops,
    before,
  }
}

const logs: GameLog[] = []
const started = Date.now()
for (let i = 0; i < games; i++) {
  const log = await playOne(i)
  logs.push(log)
  console.log(
    `${i + 1}/${games} ${log.yaneuraouIsSente ? '先' : '後'} ${log.winner} ${log.reason} ${log.plies}手 (${Math.round((Date.now() - started) / 1000)}s)`,
  )
}

/** 悪手: まだ勝負が決まっていない局面（±1500点の中）で、1手で threshold 点以上損した手 */
function blunderRate(side: 'yaneuraou' | 'opponent', threshold: number) {
  let moves = 0
  let blunders = 0
  for (const log of logs) {
    for (let k = 0; k < log.plies; k++) {
      const senteMoved = k % 2 === 0
      const isYa = senteMoved === log.yaneuraouIsSente
      if ((side === 'yaneuraou') !== isYa) continue
      const before = log.before[k] ?? 0
      if (Math.abs(before) > 1500) continue
      moves++
      if ((log.drops[k] ?? 0) >= threshold) blunders++
    }
  }
  return { moves, blunders, rate: moves ? blunders / moves : 0 }
}

const wins = logs.filter((l) => l.winner === 'yaneuraou').length
const losses = logs.filter((l) => l.winner === 'opponent').length
const draws = logs.length - wins - losses
const allMs = logs.flatMap((l) => l.yaneuraouMs).sort((a, b) => a - b)
const pct = (p: number) => allMs[Math.min(allMs.length - 1, Math.floor(allMs.length * p))] ?? 0
const summary = {
  level,
  opponent: opponentIsServer
    ? (SERVER_CPU_LEVELS as Record<string, ServerCpuLevel>)[OPP_ID]
    : opponent,
  games: logs.length,
  wins,
  losses,
  draws,
  winRate: (wins + draws / 2) / logs.length,
  avgPlies: logs.reduce((s, l) => s + l.plies, 0) / logs.length,
  thinkMs: { p50: pct(0.5), p95: pct(0.95), max: allMs[allMs.length - 1] ?? 0 },
  blunder500: { yaneuraou: blunderRate('yaneuraou', 500), opponent: blunderRate('opponent', 500) },
  blunder1000: {
    yaneuraou: blunderRate('yaneuraou', 1000),
    opponent: blunderRate('opponent', 1000),
  },
  refNodes,
  seed,
}
console.log(JSON.stringify(summary, null, 2))
if (values.out) {
  mkdirSync(values.out, { recursive: true })
  const name = `${level.id}-n${level.nodes}-pv${level.multipv}-t${level.temperature}-l${level.maxLoss}-vs-${opponentIsServer ? `${opponent}${values['opp-nodes'] ?? ''}` : opponent}-s${seed}`
  writeFileSync(join(values.out, `${name}.json`), JSON.stringify({ summary, logs }, null, 1))
}
await pool.close()
await ref.quit()
