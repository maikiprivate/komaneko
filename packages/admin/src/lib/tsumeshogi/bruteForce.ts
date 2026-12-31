/**
 * 詰将棋を総当たりで読む（確かめ直し用。verify.ts とは別のやり方）
 *
 * verify.ts はアプリの詰将棋の探索（packages/app/lib/tsumeshogi/mateSolver.ts。速い局面表現と置換表）を使う。
 * こちらは管理画面の盤のルール（lib/shogi の getAllLegalMoves・isCheck・isCheckmate。打ち歩詰めは指せない）で、
 * 置換表なしにすべての王手とすべての応手を読む。遅いので、3手詰めの確かめ直しと、直した問題のテストに使う。
 *
 * 前半（mateWithin など）は玉方の応手をすべて1手と数える（無駄合も数える。アプリと同じ数え方）。
 * 後半（BruteRuleSearch・analyzeRuleBrute）は詰将棋のルールどおり、無駄合を数えない。
 */

import { getAllLegalMoves, isCheck, isCheckmate } from '../shogi/rules'
import type { BoardState, Move, Player } from '../shogi/types'
import { applyMove, parseSfen } from './bruteForceBoard'

export interface BruteNode {
  /** USI */
  usi: string
  /** この手のあとの応手と、その先（攻め方の手なら玉方の応手、玉方の手なら攻め方の詰ませる手） */
  children: BruteNode[]
}

function opponent(p: Player): Player {
  return p === 'sente' ? 'gote' : 'sente'
}

const FILES = '987654321'
const RANKS = 'abcdefghi'
const USI_PIECE: Record<string, string> = {
  fu: 'P',
  kyo: 'L',
  kei: 'N',
  gin: 'S',
  kin: 'G',
  kaku: 'B',
  hi: 'R',
}

/** USI 形式（"7g7f"、"7g7f+"、"P*5e"） */
export function moveToUsi(move: Move): string {
  const sq = (p: { row: number; col: number }) => `${FILES[p.col]}${RANKS[p.row]}`
  if (move.type === 'drop') return `${USI_PIECE[move.piece]}*${sq(move.to)}`
  return `${sq(move.from)}${sq(move.to)}${move.promote ? '+' : ''}`
}

/** 攻め方の王手になる合法手（打ち歩詰めは getAllLegalMoves が除く） */
export function checkMoves(state: BoardState, attacker: Player): Move[] {
  const defender = opponent(attacker)
  return getAllLegalMoves(state, attacker).filter((m) =>
    isCheck(applyMove(state, m, attacker).board, defender),
  )
}

/** 攻め方の手番で、plies 手以内に必ず詰むか */
export function mateWithin(state: BoardState, attacker: Player, plies: number): boolean {
  if (plies < 1) return false
  for (const m of checkMoves(state, attacker)) {
    if (defenderMated(applyMove(state, m, attacker), attacker, plies - 1)) return true
  }
  return false
}

/** 玉方の手番（王手されている）で、残り plies 手以内に必ず詰むか */
function defenderMated(state: BoardState, attacker: Player, plies: number): boolean {
  const defender = opponent(attacker)
  if (isCheckmate(state, defender)) return true
  if (plies < 2) return false
  for (const reply of getAllLegalMoves(state, defender)) {
    if (!mateWithin(applyMove(state, reply, defender), attacker, plies - 1)) return false
  }
  return true
}

/** いちばん短く詰む手数（maxPlies 手以内に詰まなければ null） */
export function shortestMateBrute(sfen: string, maxPlies: number): number | null {
  const state = parseSfen(sfen)
  for (let n = 1; n <= maxPlies; n += 2) {
    if (mateWithin(state, state.turn, n)) return n
  }
  return null
}

/** 攻め方の手番で、plies 手以内に詰ませられる手をすべて（USI） */
export function matingMovesBrute(sfen: string, plies: number): string[] {
  const state = parseSfen(sfen)
  return checkMoves(state, state.turn)
    .filter((m) => defenderMated(applyMove(state, m, state.turn), state.turn, plies - 1))
    .map(moveToUsi)
}

/**
 * 詰む手順の木（攻め方は plies 手以内に詰ませる手をすべて、玉方はすべての応手）
 * 3手詰めの確かめ直しで、手順を書き出すのに使う
 */
export function mateTree(sfen: string, plies: number): BruteNode[] {
  const state = parseSfen(sfen)
  return attackerNodes(state, state.turn, plies)
}

function attackerNodes(state: BoardState, attacker: Player, plies: number): BruteNode[] {
  const nodes: BruteNode[] = []
  for (const m of checkMoves(state, attacker)) {
    const after = applyMove(state, m, attacker)
    if (!defenderMated(after, attacker, plies - 1)) continue
    const defender = opponent(attacker)
    const children = isCheckmate(after, defender)
      ? []
      : getAllLegalMoves(after, defender).map((reply) => ({
          usi: moveToUsi(reply),
          children: attackerNodes(applyMove(after, reply, defender), attacker, plies - 2),
        }))
    nodes.push({ usi: moveToUsi(m), children })
  }
  return nodes
}

// =============================================================================
// 詰将棋のルールどおり（無駄合を数えない）の総当たり
// =============================================================================
//
// packages/api/scripts/tsumeshogi/ruleSolver.ts（アプリの局面で読む）と同じルールを、
// 管理画面の盤のルールで別に書いたもの。2つの結果が同じになることを確かめ直しに使う。
//
// - 無駄合: 玉方が持ち駒を打った合駒で、攻め方がそのマスの駒を取って王手をし、取った駒を持ち駒から除いても、
//   合駒をする前と同じ残りの手数以内に詰むもの。受けとして数えない。盤上の駒を動かす合駒は数える
// - 応手が無駄合しかない王手は、そこで詰み
// - 同じ局面を何度も読まないように、局面ごとに「何手以内で詰む・詰まない」を覚える（読む手は減らさない）

export type BruteRuleIssueKind =
  | 'not_mate'
  | 'shorter'
  | 'alternative'
  | 'line_not_mate'
  | 'futile_in_line'
  | 'not_longest'
  | 'illegal'

export interface BruteRuleIssue {
  kind: BruteRuleIssueKind
  ply?: number
  usi?: string
  moves?: string[]
}

export interface BruteRuleAnalysis {
  ruleLength: number | null
  line: string[]
  lastAlternatives: string[]
  issues: BruteRuleIssue[]
}

const PIECE_CHAR: Record<string, string> = {
  fu: 'p',
  kyo: 'l',
  kei: 'n',
  gin: 's',
  kin: 'g',
  kaku: 'b',
  hi: 'r',
  ou: 'k',
  to: 'q',
  narikyo: 'm',
  narikei: 'o',
  narigin: 't',
  uma: 'h',
  ryu: 'd',
}

function stateKey(state: BoardState): string {
  let key = ''
  for (const row of state.board) {
    for (const p of row) {
      if (!p) key += '.'
      else key += p.owner === 'sente' ? PIECE_CHAR[p.type]!.toUpperCase() : PIECE_CHAR[p.type]!
    }
  }
  for (const player of ['sente', 'gote'] as const) {
    key += '|'
    for (const t of ['hi', 'kaku', 'kin', 'gin', 'kei', 'kyo', 'fu'] as const) {
      key += String(state.capturedPieces[player][t] ?? 0)
    }
  }
  return key + state.turn
}

function sameSquare(a: { row: number; col: number }, b: { row: number; col: number }): boolean {
  return a.row === b.row && a.col === b.col
}

/** 成・不成の違いを無視した手の形（USI の末尾の + を外す） */
function shapeOfUsi(usi: string): string {
  return usi.replace(/\+$/, '')
}

export class BruteRuleSearch {
  private readonly proven = new Map<string, number>()
  private readonly disproven = new Map<string, number>()
  nodes = 0
  readonly attacker: Player

  constructor(attacker: Player) {
    this.attacker = attacker
  }

  get defender(): Player {
    return opponent(this.attacker)
  }

  /** 攻め方の手番で、plies 手以内に詰むか */
  mate(state: BoardState, plies: number): boolean {
    if (plies < 1) return false
    const key = stateKey(state)
    const p = this.proven.get(key)
    if (p !== undefined && p <= plies) return true
    const d = this.disproven.get(key)
    if (d !== undefined && d >= plies) return false
    this.nodes++
    let result = false
    for (const m of checkMoves(state, this.attacker)) {
      if (this.mated(applyMove(state, m, this.attacker), plies - 1)) {
        result = true
        break
      }
    }
    if (result) this.proven.set(key, Math.min(plies, p ?? plies))
    else this.disproven.set(key, Math.max(plies, d ?? plies))
    return result
  }

  /** 玉方の手番（王手されている）で、残り plies 手以内に必ず詰むか（無駄合は受けに数えない） */
  mated(state: BoardState, plies: number): boolean {
    this.nodes++
    for (const reply of getAllLegalMoves(state, this.defender)) {
      const after = applyMove(state, reply, this.defender)
      if (reply.type === 'drop' && this.futile(after, reply, plies)) continue
      if (plies < 2 || !this.mate(after, plies - 1)) return false
    }
    return true
  }

  /** 玉方が合駒 drop を打った直後の局面 after で、その合駒が無駄合か */
  futile(after: BoardState, drop: Move & { type: 'drop' }, plies: number): boolean {
    for (const m of getAllLegalMoves(after, this.attacker)) {
      if (m.type !== 'move' || !sameSquare(m.to, drop.to)) continue
      const next = applyMove(after, m, this.attacker)
      if (!isCheck(next.board, this.defender)) continue
      const hand = { ...next.capturedPieces[this.attacker] }
      hand[drop.piece] = (hand[drop.piece] ?? 0) - 1
      if (hand[drop.piece] === 0) delete hand[drop.piece]
      const without: BoardState = {
        ...next,
        capturedPieces: { ...next.capturedPieces, [this.attacker]: hand },
      }
      if (this.mated(without, plies)) return true
    }
    return false
  }

  shortest(state: BoardState, maxPlies: number): number | null {
    for (let n = 1; n <= maxPlies; n += 2) if (this.mate(state, n)) return n
    return null
  }

  matingMoves(state: BoardState, plies: number): Move[] {
    return checkMoves(state, this.attacker).filter((m) =>
      this.mated(applyMove(state, m, this.attacker), plies - 1),
    )
  }

  replies(
    state: BoardState,
    plies: number,
  ): { move: Move; futile: boolean; mateIn: number | null }[] {
    return getAllLegalMoves(state, this.defender).map((move) => {
      const after = applyMove(state, move, this.defender)
      const futile = move.type === 'drop' && this.futile(after, move, plies)
      return { move, futile, mateIn: futile ? null : this.shortest(after, plies - 1) }
    })
  }
}

/**
 * sfen の問題を、詰将棋のルールどおりに総当たりで確かめる（ruleSolver.ts の analyzeRule と同じ形の結果）
 * @param line 正解手順（USI）。足りないところや合わないところは、ルールどおりの手で埋める
 */
export function analyzeRuleBrute(
  sfen: string,
  moveCount: number,
  line: string[] = [],
): BruteRuleAnalysis {
  let state = parseSfen(sfen)
  const search = new BruteRuleSearch(state.turn)
  const issues: BruteRuleIssue[] = []
  const ruleLength = search.shortest(state, moveCount)
  if (ruleLength === null) {
    issues.push({ kind: 'not_mate' })
    return { ruleLength, line: [], lastAlternatives: [], issues }
  }
  if (ruleLength < moveCount) issues.push({ kind: 'shorter' })
  const given = ruleLength < moveCount ? [] : line
  const out: string[] = []
  let last: string[] = []
  const INF = Number.POSITIVE_INFINITY
  for (let ply = 1; ply <= ruleLength; ply++) {
    const remaining = ruleLength - ply + 1
    const want = given[ply - 1]
    let chosen: Move
    if (ply % 2 === 1) {
      const mates = search.matingMoves(state, remaining)
      if (mates.length === 0) break
      const hit = mates.find((m) => moveToUsi(m) === want)
      if (want !== undefined && !hit) issues.push({ kind: 'line_not_mate', ply, usi: want })
      chosen = hit ?? mates[0]!
      const chosenShape = shapeOfUsi(moveToUsi(chosen))
      const others = [
        ...new Map(
          mates
            .map(moveToUsi)
            .filter((u) => shapeOfUsi(u) !== chosenShape)
            .map((u) => [shapeOfUsi(u), u]),
        ).values(),
      ]
      if (remaining === 1) last = others
      else if (others.length > 0) {
        issues.push({ kind: 'alternative', ply, usi: moveToUsi(chosen), moves: others })
      }
      state = applyMove(state, chosen, search.attacker)
    } else {
      const replies = search.replies(state, remaining)
      const counted = replies.filter((r) => !r.futile)
      if (counted.length === 0) break
      const longest = Math.max(...counted.map((r) => r.mateIn ?? INF))
      const best = counted.filter((r) => (r.mateIn ?? INF) === longest)
      const hit = replies.find((r) => moveToUsi(r.move) === want)
      if (want !== undefined) {
        const bestUsi = best.map((r) => moveToUsi(r.move))
        if (!hit) issues.push({ kind: 'illegal', ply, usi: want })
        else if (hit.futile) issues.push({ kind: 'futile_in_line', ply, usi: want, moves: bestUsi })
        else if ((hit.mateIn ?? INF) < longest) {
          issues.push({ kind: 'not_longest', ply, usi: want, moves: bestUsi })
        }
      }
      chosen = hit && !hit.futile && (hit.mateIn ?? INF) === longest ? hit.move : best[0]!.move
      state = applyMove(state, chosen, search.defender)
    }
    out.push(moveToUsi(chosen))
  }
  return { ruleLength, line: out, lastAlternatives: last, issues }
}
