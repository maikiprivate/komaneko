/**
 * 詰将棋を解く仕組み（ソルバー）
 *
 * 攻め方は王手だけを指し、玉方はすべての合法手（合駒・無駄合も含む）で受ける。
 * 「d 手以内に詰むか」を深さを決めて読み切る（AND/OR 木の全幅探索 + 置換表）。
 *
 * - 盤と合法手は CPU 対局の探索用の局面（lib/cpu/engine/position.ts）を使う
 * - 打ち歩詰めは反則（攻め方の歩を打つ王手で、玉方に指せる手がなければ指せない）
 * - 歩・角・飛の不成も読む（fullPromotions）
 * - 無駄合も1手と数える（アプリの玉方も合駒をするので、「N 手以内に詰ませられるか」と一致する）
 *
 * 詰将棋画面の玉方の応手（defense.ts）と、問題選びのスクリプト（packages/api/scripts/tsumeshogi）で使う。
 * このファイルは相対パスだけで import する（api のスクリプトから tsx で読むため）。
 */

import { DROP_BASE, FU, SearchPosition, moveFrom } from '../cpu/engine/position'
import type { BoardState } from '../shogi/types'

/** 1局面で出る手の数の上限（将棋の合法手は最大593） */
const MAX_GEN = 700
/** 読む深さの上限 */
const MAX_PLY = 40
/** 時間を確かめる間隔（局面の数） */
const TIME_CHECK_INTERVAL = 256

/** 読む局面の数・時間の上限を超えた */
export class SearchLimitError extends Error {
  constructor() {
    super('search limit exceeded')
  }
}

export interface SolverOptions {
  /** 読む局面の数の上限（既定 200万） */
  nodeLimit?: number
  /** 読み終える時刻（Date.now() の値）。過ぎたら SearchLimitError */
  deadline?: number
}

function isPawnDrop(m: number): boolean {
  return moveFrom(m) === DROP_BASE + FU - 1
}

/**
 * 1つの局面を解く。指す・戻すで局面を動かしながら何度も聞ける（置換表が効く）
 */
export class MateSolver {
  readonly pos: SearchPosition
  nodes = 0
  private readonly nodeLimit: number
  private readonly deadline: number
  private readonly bufs: Int32Array[] = []
  private readonly scratch = new Int32Array(MAX_GEN)
  /** 打ち歩詰め・詰みの判定（hasLegalMove）の作業用 */
  private readonly legalScratch = new Int32Array(MAX_GEN)
  /** 攻め方の局面: 「この手数以内で詰む」とわかった最小の手数 */
  private readonly proven = new Map<number, number>()
  /** 攻め方の局面: 「この手数以内では詰まない」とわかった最大の手数 */
  private readonly disproven = new Map<number, number>()

  constructor(state: BoardState, options: SolverOptions = {}) {
    this.pos = SearchPosition.fromBoardState(state)
    this.pos.fullPromotions = true
    this.nodeLimit = options.nodeLimit ?? 2_000_000
    this.deadline = options.deadline ?? Number.POSITIVE_INFINITY
    for (let i = 0; i < MAX_PLY; i++) this.bufs.push(new Int32Array(MAX_GEN))
  }

  private key(): number {
    return (this.pos.hashHi & 0x1fffff) * 4294967296 + (this.pos.hashLo >>> 0)
  }

  private countNode() {
    this.nodes++
    if (this.nodes > this.nodeLimit) throw new SearchLimitError()
    if (this.nodes % TIME_CHECK_INTERVAL === 0 && Date.now() > this.deadline) {
      throw new SearchLimitError()
    }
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

  /** 手番の側（攻め方）の、王手になる合法手を buf に書き、数を返す */
  checkMoves(buf: Int32Array): number {
    const pos = this.pos
    const mover = pos.side
    const n = pos.generate(this.scratch)
    let k = 0
    for (let i = 0; i < n; i++) {
      const m = this.scratch[i]
      pos.doMove(m)
      let ok = !pos.inCheck(mover) && pos.inCheck(pos.side)
      // 歩を打って王手: 相手に指せる手がなければ打ち歩詰め（反則）
      if (ok && isPawnDrop(m) && !pos.hasLegalMove(this.legalScratch)) ok = false
      pos.undoMove(m)
      if (ok) buf[k++] = m
    }
    return k
  }

  /** 攻め方の手番で、depth 手以内に詰むか */
  attack(depth: number): boolean {
    if (depth < 1) return false
    const key = this.key()
    const p = this.proven.get(key)
    if (p !== undefined && p <= depth) return true
    const d = this.disproven.get(key)
    if (d !== undefined && d >= depth) return false
    this.countNode()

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

  /** 玉方の手番（王手されている）で、残り depth 手以内に必ず詰むか */
  defend(depth: number): boolean {
    const pos = this.pos
    if (depth < 2) return !pos.hasLegalMove(this.legalScratch)
    this.countNode()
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

  /** 攻め方の手番で、詰むまでの最短の手数。maxDepth 手以内に詰まなければ null */
  shortestMate(maxDepth: number): number | null {
    for (let d = 1; d <= maxDepth; d += 2) {
      if (this.attack(d)) return d
    }
    return null
  }

  /** 攻め方の手番で、depth 手以内に詰ませられる手をすべて返す */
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

  /** 攻め方の手番で、いちばん早く詰む手と、その手数。maxDepth 手以内に詰まなければ null */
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
   * 玉方の手番で、詰みまでいちばん長く粘れる応手を選ぶ（candidates の順が同じ長さのときの優先順）
   *
   * 1手詰め・3手詰め…と浅い順に、まだ詰まない応手だけを残していく。
   * - maxDepth 手以内に詰まない応手が残れば、その先頭（逃れる手）
   * - ある深さで全部が詰むなら、1つ前の深さまで残っていた応手の先頭（いちばん長く粘る手）
   * - 上限（局面の数・時間）に達したら、読み終えた深さまで残っていた応手の先頭
   */
  longestDefense(
    candidates: number[],
    maxDepth: number,
  ): { move: number; mateIn: number | null; complete: boolean } | null {
    if (candidates.length === 0) return null
    const pos = this.pos
    // 上限で読みを打ち切ると、局面が途中まで進んだままになるので戻せるようにしておく
    const restore = pos.snapshot()
    let survivors = candidates
    for (let d = 1; d <= maxDepth; d += 2) {
      const next: number[] = []
      try {
        for (const m of survivors) {
          pos.doMove(m)
          const mated = this.attack(d)
          pos.undoMove(m)
          if (!mated) next.push(m)
        }
      } catch (e) {
        restore()
        if (e instanceof SearchLimitError)
          return { move: survivors[0], mateIn: null, complete: false }
        throw e
      }
      // この深さで全部詰む → 1つ前の深さまで残っていたものが、いちばん長く粘る（d 手で詰む）
      if (next.length === 0) return { move: survivors[0], mateIn: d, complete: true }
      survivors = next
    }
    return { move: survivors[0], mateIn: null, complete: true }
  }
}
