/**
 * 駒の損得だけを読む探索（点検用）
 *
 * 盤と手は CPU 対局の探索用の局面（packages/app/lib/cpu/engine/position.ts）を使う。
 * 評価は駒の価値だけ（アプリの PIECE_VALUES。と・成香・成桂・成銀は元の駒の価値。馬・龍は既定では角・飛と同じ、
 * countPromotions(true) で馬 10・龍 12）。
 * CPU の評価（玉の守り・駒の働き）を入れないのは、レッスンの小さな局面（玉がない、駒が数枚）では
 * それらの点が大きくぶれて、「駒を損したか」が読みにくくなるため。
 *
 * - 全部の手を depth 手まで読み、その先は駒を取る手（と大駒・歩の成り）だけを読む（静止探索）
 * - 玉があって指せる手がなければ負け（MATE − 手数）。玉がない側は、指せる手がなければその局面の駒の損得
 * - 打ち歩詰めは反則（position の wasLegal）
 */

import type * as positionNs from '../../../app/lib/cpu/engine/position'
import * as posNs from '../../../app/lib/cpu/engine/position'
import { unwrap } from '../lesson-autogen/appLogic'

const P = unwrap(posNs, 'SearchPosition')
const fns = P
type SearchPosition = positionNs.SearchPosition

export const MAT_MATE = 1000
export const MAT_MATE_BOUND = 900

/** 種類（0〜14）の価値。promotions が false なら成駒は元の駒の価値（レッスンの生成と同じ数え方） */
const WITH_PROMOTION = [0, 1, 3, 4, 5, 6, 8, 10, 0, 1, 3, 4, 5, 10, 12]
const WITHOUT_PROMOTION = [0, 1, 3, 4, 5, 6, 8, 10, 0, 1, 3, 4, 5, 8, 10]
let VALUE = WITHOUT_PROMOTION
/** 馬・龍の成りの得（+2）を数えるか */
export function countPromotions(on: boolean) {
  VALUE = on ? WITH_PROMOTION : WITHOUT_PROMOTION
}
const HAND = [0, 1, 3, 4, 5, 6, 8, 10]

/** 駒の損得（先手 − 後手） */
export function senteMaterial(pos: SearchPosition): number {
  let v = 0
  for (let s = 0; s < 81; s++) {
    const c = pos.board[s]
    if (!c) continue
    v += (c & 16 ? -1 : 1) * VALUE[c & 15]
  }
  for (let t = 1; t <= 7; t++) v += (pos.hands[t] - pos.hands[8 + t]) * HAND[t]
  return v
}

const sideMaterial = (pos: SearchPosition) => (pos.side === 0 ? 1 : -1) * senteMaterial(pos)

const MAX_PLY = 32
const bufs = Array.from({ length: MAX_PLY + 8 }, () => new Int32Array(700))
const order = Array.from({ length: MAX_PLY + 8 }, () => new Int32Array(700))
const scratch = new Int32Array(700)

let nodes = 0
let nodeLimit = Number.POSITIVE_INFINITY
export class NodeLimit extends Error {}

/** 手を並べる（取る手を先に、取る駒の価値が大きい順） */
function sortMoves(pos: SearchPosition, buf: Int32Array, n: number, ply: number) {
  const sc = order[ply]
  for (let i = 0; i < n; i++) {
    const m = buf[i]
    const v = pos.board[fns.moveTo(m)]
    sc[i] = (v ? 100 + VALUE[v & 15] * 10 : 0) + (fns.movePromote(m) ? 5 : 0)
  }
  // 挿入ソート（降順）
  for (let i = 1; i < n; i++) {
    const m = buf[i]
    const s = sc[i]
    let j = i - 1
    while (j >= 0 && sc[j] < s) {
      buf[j + 1] = buf[j]
      sc[j + 1] = sc[j]
      j--
    }
    buf[j + 1] = m
    sc[j + 1] = s
  }
}

function quiesce(
  pos: SearchPosition,
  alpha0: number,
  beta: number,
  ply: number,
  qdepth: number,
): number {
  if (++nodes > nodeLimit) throw new NodeLimit()
  const stand = sideMaterial(pos)
  if (stand >= beta || qdepth <= 0 || ply >= MAX_PLY) return stand
  let alpha = alpha0
  if (stand > alpha) alpha = stand
  const buf = bufs[ply]
  const n = pos.generate(buf, true)
  sortMoves(pos, buf, n, ply)
  for (let i = 0; i < n; i++) {
    const m = buf[i]
    pos.doMove(m)
    if (!pos.wasLegal(m, scratch)) {
      pos.undoMove(m)
      continue
    }
    const s = -quiesce(pos, -beta, -alpha, ply + 1, qdepth - 1)
    pos.undoMove(m)
    if (s >= beta) return s
    if (s > alpha) alpha = s
  }
  return alpha
}

/** 手番の側から見た点数 */
export function negamax(
  pos: SearchPosition,
  depth: number,
  alpha: number,
  beta: number,
  ply = 0,
): number {
  if (depth <= 0) return quiesce(pos, alpha, beta, ply, 8)
  if (++nodes > nodeLimit) throw new NodeLimit()
  const buf = bufs[ply]
  const n = pos.generate(buf)
  sortMoves(pos, buf, n, ply)
  let any = false
  let best = -100000
  for (let i = 0; i < n; i++) {
    const m = buf[i]
    pos.doMove(m)
    if (!pos.wasLegal(m, scratch)) {
      pos.undoMove(m)
      continue
    }
    any = true
    const s = -negamax(pos, depth - 1, -beta, -Math.max(alpha, best), ply + 1)
    pos.undoMove(m)
    if (s > best) {
      best = s
      if (best >= beta) return best
    }
  }
  if (!any) {
    const hasKing = pos.kingSq[pos.side] >= 0
    return hasKing ? -MAT_MATE + ply : sideMaterial(pos)
  }
  return best
}

/** 手番の側の合法手 */
export function legalMoves(pos: SearchPosition): number[] {
  const buf = new Int32Array(700)
  const n = pos.generate(buf)
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const m = buf[i]
    pos.doMove(m)
    if (pos.wasLegal(m, scratch)) out.push(m)
    pos.undoMove(m)
  }
  return out
}

/** 根の手それぞれの点数（手番の側から見た値）。depth は根の手を含む手数 */
export function rootScores(
  pos: SearchPosition,
  depth: number,
  limit = 5_000_000,
): Map<number, number> {
  nodes = 0
  nodeLimit = limit
  const out = new Map<number, number>()
  for (const m of legalMoves(pos)) {
    pos.doMove(m)
    out.set(m, -negamax(pos, depth - 1, -100000, 100000, 1))
    pos.undoMove(m)
  }
  return out
}

/** 手番の側のいちばん良い点数（指せる手がなければ負け、玉がなければその局面の点） */
export function best(pos: SearchPosition, depth: number, limit = 5_000_000): number {
  nodes = 0
  nodeLimit = limit
  return negamax(pos, depth, -100000, 100000, 0)
}

export function fromState(
  state: Parameters<typeof P.SearchPosition.fromBoardState>[0],
): SearchPosition {
  const pos = P.SearchPosition.fromBoardState(state)
  pos.fullPromotions = true
  return pos
}

/** 読み筋（いちばん良い手を順にたどる。手番が交互に変わる） */
export function principalVariation(pos: SearchPosition, depth: number): number[] {
  const line: number[] = []
  for (let d = depth; d >= 1; d--) {
    const scores = rootScores(pos, d)
    if (scores.size === 0) break
    let bm = 0
    let bs = Number.NEGATIVE_INFINITY
    for (const [m, s] of scores) if (s > bs) [bm, bs] = [m, s]
    line.push(bm)
    pos.doMove(bm)
  }
  for (let i = line.length - 1; i >= 0; i--) pos.undoMove(line[i])
  return line
}
