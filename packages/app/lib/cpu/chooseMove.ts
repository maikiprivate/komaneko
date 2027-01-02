/**
 * CPU の手の選び方
 *
 * 1. 局面を探索用の形（engine/position.ts）にする
 * 2. αβ探索（engine/search.ts）で根の手に点数を付ける。深さ・局面の数・時間は段（levels.ts）ごと
 * 3. 最善に近い手から、点数の差に応じた重み付きの乱択で1手選ぶ
 *
 * 探索は根の手を1つ読むごとに区切れるので、chooseMoveAsync は数ミリ秒ごとに UI に処理を返す。
 * 禁じ手（二歩・行き所のない駒・打ち歩詰め・王手放置）は探索の合法手に入らない。
 * 連続王手の千日手で負けになる手も選ばない（対局の記録を渡したとき）。
 */

import { type GameRecord, opponentOf, playMoveUnchecked } from '../shogi/game'
import type { BoardState, Move } from '../shogi/types'
import { isNaturalMove } from './engine/natural'
import { SearchPosition } from './engine/position'
import { MATE_BOUND, type RootMove, type SearchResult, Searcher } from './engine/search'
import { type CpuLevel, type CpuLevelId, getCpuLevel } from './levels'

/** 0 以上 1 未満の乱数を返す関数 */
export type Rng = () => number

/** 種から同じ並びの乱数を作る（テスト・CPU 同士の対局用） */
export function createSeededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface ChooseMoveOptions {
  rng?: Rng
  /** 考える時間の上限（ミリ秒）。省略時は段の timeMs */
  timeBudgetMs?: number
  /** 現在時刻（テストで差し替える） */
  now?: () => number
  /**
   * いまの対局の記録（最後の局面が state）。渡すと、前に出た局面に戻る手を引き分けとみなし、
   * 連続王手の千日手で負けになる手を指さない
   */
  game?: GameRecord
  /**
   * 指してよい手（レッスンの対局で駒猫の手をしぼる。lib/lesson/match/cpu.ts）。
   * 渡すと、これが false の手は読まない。指してよい手が1つもなければ、しぼらない
   */
  allowMove?: (move: Move) => boolean
}

/** 考えた結果（テスト・計測用） */
export interface ThinkResult {
  move: Move | null
  /** 読み終えた深さ */
  depth: number
  nodes: number
  /** 選んだ手の点数（手番の側から見て。歩 = 90） */
  score: number
}

function resolveLevel(level: CpuLevel | CpuLevelId): CpuLevel {
  return typeof level === 'string' ? getCpuLevel(level) : level
}

/**
 * 点数から重み付きの乱択で1手選ぶ
 * natural を渡すと、最善手以外の候補は人間が考えそうな手（engine/natural.ts）だけにする
 */
export function pickRootMove(
  rootMoves: RootMove[],
  level: CpuLevel,
  rng: Rng,
  natural: (move: number) => boolean = () => true,
): RootMove {
  const best = rootMoves.reduce((a, b) => (b.score > a.score ? b : a))
  // 詰ませられるときは必ず詰ませる（いちばん早い詰み）
  if (best.score >= MATE_BOUND) return best
  const pool = rootMoves.filter(
    (r) => r === best || (r.exact && r.score >= best.score - level.margin && natural(r.move)),
  )
  if (level.temperature <= 0 || pool.length === 1) {
    const tops = pool.filter((r) => r.score === best.score)
    return tops[Math.floor(rng() * tops.length)]
  }
  const weights = pool.map((r) => Math.exp((r.score - best.score) / level.temperature))
  const total = weights.reduce((sum, w) => sum + w, 0)
  let x = rng() * total
  for (let i = 0; i < pool.length; i++) {
    x -= weights[i]
    if (x < 0) return pool[i]
  }
  return pool[pool.length - 1]
}

interface Prepared {
  pos: SearchPosition
  searcher: Searcher
  steps: Generator<void, SearchResult, void>
}

function prepare(state: BoardState, level: CpuLevel, options: ChooseMoveOptions): Prepared {
  const pos = SearchPosition.fromBoardState(state)
  const searcher = new Searcher(pos)
  const history: number[] = []
  const excluded: number[] = []
  const game = options.game
  if (game) {
    // いまの局面より前の局面（同じ局面に戻る手は引き分け）
    for (let i = 0; i < game.states.length - 1; i++) {
      history.push(SearchPosition.fromBoardState(game.states[i]).hashLo)
    }
    const seen = new Set(history)
    // 前に出た局面に戻る手のうち、千日手で負けになる手（連続王手）は選ばない
    for (const m of searcher.legalRootMoves()) {
      pos.doMove(m)
      const repeats = seen.has(pos.hashLo)
      pos.undoMove(m)
      if (!repeats) continue
      const after = playMoveUnchecked(game, pos.toMove(m))
      if (after.result && after.result.winner === opponentOf(state.turn)) excluded.push(m)
    }
  }
  // 指してよい手だけを読む（しぼった手が1つもなければ、探索がしぼらずに読む）
  const allowMove = options.allowMove
  if (allowMove) {
    for (const m of searcher.legalRootMoves()) {
      if (!allowMove(pos.toMove(m))) excluded.push(m)
    }
  }
  const rng = options.rng ?? Math.random
  // ときどき相手の手を見落とす（弱い段）
  const overlook =
    level.overlook > 0 && rng() < level.overlook
      ? { drops: true, range: level.overlookRange }
      : undefined
  const timeMs = options.timeBudgetMs ?? level.timeMs
  const steps = searcher.search({
    maxDepth: level.maxDepth,
    maxNodes: level.maxNodes,
    qsearchDepth: level.qsearchDepth,
    margin: level.margin,
    noise: level.noise,
    noiseSeed: Math.floor(rng() * 0x7fffffff),
    overlook,
    softTimeMs: timeMs * 0.5,
    hardTimeMs: timeMs,
    history,
    excluded,
    now: options.now,
  })
  return { pos, searcher, steps }
}

function finish(prepared: Prepared, result: SearchResult, level: CpuLevel, rng: Rng): ThinkResult {
  if (result.rootMoves.length === 0) return { move: null, depth: 0, nodes: 0, score: 0 }
  const pos = prepared.pos
  const chosen = pickRootMove(result.rootMoves, level, rng, (m) => isNaturalMove(pos, m))
  return {
    move: prepared.pos.toMove(chosen.move),
    depth: result.depth,
    nodes: result.nodes,
    score: chosen.score,
  }
}

/** 考える（同期版。テスト・CPU 同士の対局用） */
export function think(
  state: BoardState,
  levelOrId: CpuLevel | CpuLevelId,
  options: ChooseMoveOptions = {},
): ThinkResult {
  const level = resolveLevel(levelOrId)
  const prepared = prepare(state, level, options)
  let step = prepared.steps.next()
  while (!step.done) step = prepared.steps.next()
  return finish(prepared, step.value, level, options.rng ?? Math.random)
}

/**
 * CPU の手を選ぶ（同期版。テスト・CPU 同士の対局用）
 * 指せる手がなければ null
 */
export function chooseMove(
  state: BoardState,
  levelOrId: CpuLevel | CpuLevelId,
  options: ChooseMoveOptions = {},
): Move | null {
  return think(state, levelOrId, options).move
}

export interface ChooseMoveAsyncOptions extends ChooseMoveOptions {
  /** 一度に続けて考える時間（ミリ秒）。過ぎたら UI に処理を返す。既定 12 */
  sliceMs?: number
  /** true になったら考えるのをやめて null を返す（待った・画面を閉じたとき） */
  isCancelled?: () => boolean
}

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/**
 * CPU の手を選ぶ（非同期版。アプリ用）
 * 数ミリ秒ごとに UI へ処理を返すので、考えている間も画面は止まらない
 */
export async function chooseMoveAsync(
  state: BoardState,
  levelOrId: CpuLevel | CpuLevelId,
  options: ChooseMoveAsyncOptions = {},
): Promise<Move | null> {
  const level = resolveLevel(levelOrId)
  const now = options.now ?? Date.now
  const sliceMs = options.sliceMs ?? 12
  const isCancelled = options.isCancelled ?? (() => false)

  await yieldToUi()
  if (isCancelled()) return null
  const started = now()
  const prepared = prepare(state, level, options)
  let sliceStart = now()
  let step = prepared.steps.next()
  while (!step.done) {
    if (now() - sliceStart > sliceMs) {
      await yieldToUi()
      if (isCancelled()) return null
      sliceStart = now()
    }
    step = prepared.steps.next()
  }
  const result = finish(prepared, step.value, level, options.rng ?? Math.random)
  logThink(level, result, now() - started)
  return result.move
}

/** 開発中だけ、読んだ深さ・局面の数・時間をログに出す（端末での読みの深さの確かめ用） */
function logThink(level: CpuLevel, result: ThinkResult, ms: number) {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.log(
      `[cpu] ${level.id} depth ${result.depth} nodes ${result.nodes} ${ms}ms score ${result.score}`,
    )
  }
}
