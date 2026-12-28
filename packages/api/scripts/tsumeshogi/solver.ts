/**
 * 詰将棋を解く仕組み（ソルバー）
 *
 * 攻め方（手番の側）は王手だけを指し、玉方はすべての合法手（合駒・無駄合も含む）で受ける。
 * 「d 手以内に詰むか」を深さを決めて読み切る（AND/OR 木の全幅探索 + 置換表）。
 *
 * - 盤と合法手は CPU 対局の探索用の局面（app/lib/cpu/engine/position.ts）を使う
 * - 打ち歩詰めは反則（SearchPosition.wasLegal が確かめる）
 * - 歩・角・飛の不成も読む（fullPromotions）
 * - 無駄合も1手と数える。アプリの玉方も合駒をするので、アプリで「N手以内に詰ませる」ことができるかと一致する
 *
 * 読む局面の数に上限を付け、超えたら「わからない」（null）を返す。
 */

import { SearchPosition, appParseSfen } from './appBridge'

/** 1局面で出る手の数の上限（将棋の合法手は最大593） */
const MAX_GEN = 700
/** 読む深さの上限（手数 + 余裕） */
const MAX_PLY = 32

export class NodeLimitError extends Error {
  constructor() {
    super('node limit exceeded')
  }
}

export interface SolverOptions {
  /** 読む局面の数の上限（既定 200万） */
  nodeLimit?: number
}

/**
 * 1つの局面を解く。同じ局面に対して何度も聞いても置換表が効く
 */
export class MateSolver {
  readonly pos: SearchPosition
  /** 攻め方の手番のまま最初に渡された手番 */
  readonly attacker: number
  nodes = 0
  private readonly nodeLimit: number
  private readonly bufs: Int32Array[] = []
  private readonly scratch = new Int32Array(MAX_GEN)
  /** 合法かどうか（打ち歩詰め）を確かめるときの作業用 */
  private readonly legalScratch = new Int32Array(MAX_GEN)
  /** 攻め方の局面: 「この手数以内で詰む」とわかった最小の手数 */
  private readonly proven = new Map<number, number>()
  /** 攻め方の局面: 「この手数以内では詰まない」とわかった最大の手数 */
  private readonly disproven = new Map<number, number>()

  constructor(sfen: string, options: SolverOptions = {}) {
    this.pos = SearchPosition.fromBoardState(appParseSfen(sfen))
    this.pos.fullPromotions = true
    this.attacker = this.pos.side
    this.nodeLimit = options.nodeLimit ?? 2_000_000
    for (let i = 0; i < MAX_PLY; i++) this.bufs.push(new Int32Array(MAX_GEN))
  }

  private key(): number {
    return (this.pos.hashHi & 0x1fffff) * 4294967296 + (this.pos.hashLo >>> 0)
  }

  /** 手番の側の合法手を buf に書き、数を返す */
  legalMoves(buf: Int32Array): number {
    const pos = this.pos
    const n = pos.generate(this.scratch)
    let k = 0
    for (let i = 0; i < n; i++) {
      const m = this.scratch[i]
      pos.doMove(m)
      const ok = pos.wasLegal(m, this.legalScratch)
      pos.undoMove(m)
      if (ok) buf[k++] = m
    }
    return k
  }

  /** 攻め方の王手になる合法手を buf に書き、数を返す */
  checkMoves(buf: Int32Array): number {
    const pos = this.pos
    const n = this.legalMoves(buf)
    let k = 0
    for (let i = 0; i < n; i++) {
      const m = buf[i]
      pos.doMove(m)
      const check = pos.inCheck(pos.side)
      pos.undoMove(m)
      if (check) buf[k++] = m
    }
    return k
  }

  /**
   * 攻め方の手番で、depth 手（奇数）以内に詰むか
   */
  attack(depth: number): boolean {
    if (depth < 1) return false
    const key = this.key()
    const p = this.proven.get(key)
    if (p !== undefined && p <= depth) return true
    const d = this.disproven.get(key)
    if (d !== undefined && d >= depth) return false
    if (++this.nodes > this.nodeLimit) throw new NodeLimitError()

    const pos = this.pos
    const buf = this.bufs[pos.ply]
    const n = this.checkMoves(buf)
    let result = false
    for (let i = 0; i < n; i++) {
      const m = buf[i]
      pos.doMove(m)
      const mated = this.defend(depth - 1)
      pos.undoMove(m)
      if (mated) {
        result = true
        break
      }
    }
    if (result) this.proven.set(key, Math.min(depth, p ?? depth))
    else this.disproven.set(key, Math.max(depth, d ?? depth))
    return result
  }

  /**
   * 玉方の手番（王手されている）で、残り depth 手以内に必ず詰むか
   */
  defend(depth: number): boolean {
    const pos = this.pos
    if (depth < 2) return !pos.hasLegalMove(this.legalScratch)
    if (++this.nodes > this.nodeLimit) throw new NodeLimitError()
    const buf = this.bufs[pos.ply]
    const n = this.legalMoves(buf)
    for (let i = 0; i < n; i++) {
      const m = buf[i]
      pos.doMove(m)
      const mated = this.attack(depth - 1)
      pos.undoMove(m)
      if (!mated) return false
    }
    return true
  }

  /**
   * いまの局面（攻め方の手番）で、詰むまでの最短の手数。maxDepth 手以内に詰まなければ null
   */
  shortestMate(maxDepth: number): number | null {
    for (let d = 1; d <= maxDepth; d += 2) {
      if (this.attack(d)) return d
    }
    return null
  }

  /**
   * いまの局面（攻め方の手番）で、depth 手以内に詰ませられる最初の手をすべて返す
   */
  matingMoves(depth: number): number[] {
    const pos = this.pos
    const buf = new Int32Array(MAX_GEN)
    const n = this.checkMoves(buf)
    const result: number[] = []
    for (let i = 0; i < n; i++) {
      const m = buf[i]
      pos.doMove(m)
      const mated = this.defend(depth - 1)
      pos.undoMove(m)
      if (mated) result.push(m)
    }
    return result
  }

  /**
   * いまの局面（攻め方の手番）で、いちばん早く詰む手と、その手数。詰まなければ null
   */
  fastestMatingMove(maxDepth: number): { move: number; depth: number } | null {
    const pos = this.pos
    const buf = new Int32Array(MAX_GEN)
    const n = this.checkMoves(buf)
    for (let d = 1; d <= maxDepth; d += 2) {
      for (let i = 0; i < n; i++) {
        const m = buf[i]
        pos.doMove(m)
        const mated = this.defend(d - 1)
        pos.undoMove(m)
        if (mated) return { move: m, depth: d }
      }
    }
    return null
  }

  /**
   * いまの局面（玉方の手番）で、詰みまでいちばん長く粘れる応手と、その手数（玉方の手を含む残り手数）
   */
  longestDefense(maxDepth: number): { move: number; depth: number } | null {
    const pos = this.pos
    const buf = new Int32Array(MAX_GEN)
    const n = this.legalMoves(buf)
    let best: { move: number; depth: number } | null = null
    for (let i = 0; i < n; i++) {
      const m = buf[i]
      pos.doMove(m)
      const mate = this.shortestMate(maxDepth - 1)
      pos.undoMove(m)
      if (mate === null) return null
      if (!best || mate + 1 > best.depth) best = { move: m, depth: mate + 1 }
    }
    return best
  }
}
