/**
 * 詰将棋のルールどおりに読む仕組み（無駄合を数えない）
 *
 * アプリのソルバー（mateSolver.ts）は無駄合も1手と数える（アプリの玉方も合駒をするので、
 * 「アプリで N 手以内に詰ませられるか」と一致させるため）。こちらは詰将棋のルールで読む。
 *
 * - 攻め方は王手だけ。玉方は合法手で受けるが、無駄合は受けとして数えない
 * - 無駄合: 玉方が持ち駒を打った合駒で、攻め方がそのマスの駒を取って王手を続け、
 *   取った駒を持ち駒から除いても、合駒をする前と同じ残りの手数以内に詰むもの
 *   （取られるだけで、詰み方が変わらない合駒）。盤上の駒を動かす合駒（移動合）は数える
 * - 応手が無駄合しかない王手は、そこで詰みとする
 *
 * 盤と合法手はアプリの CPU 対局の局面（lib/cpu/engine/position.ts）を使う。
 * 管理画面には、盤のルールから別に書いた総当たり（packages/admin/src/lib/tsumeshogi/bruteForce.ts）があり、
 * 2つのやり方の結果が同じになることをテストと確かめ直しで見る。
 */

import {
  type BoardState,
  SearchLimitError,
  SearchPosition,
  appParseSfen,
  dropType,
  isDrop,
  moveFrom,
  moveTo,
} from './appBridge'

const MAX_GEN = 700
const MAX_PLY = 64
const DROP_BASE = 81
const FU = 1
const PROMOTE_BIT = 1 << 14

export { SearchLimitError as RuleSearchLimitError }

export interface RuleSolverOptions {
  /** 読む局面の数の上限（既定 500万） */
  nodeLimit?: number
}

// =============================================================================
// USI と手の数値
// =============================================================================

const USI_TYPE: Record<string, number> = { P: 1, L: 2, N: 3, S: 4, G: 5, B: 6, R: 7 }
const TYPE_USI = ['', 'P', 'L', 'N', 'S', 'G', 'B', 'R']

function sqFromUsi(s: string): number {
  const col = 9 - Number(s[0])
  const row = s.charCodeAt(1) - 97
  return row * 9 + col
}

function sqToUsi(sq: number): string {
  return `${9 - (sq % 9)}${String.fromCharCode(97 + Math.floor(sq / 9))}`
}

export function codeFromUsi(usi: string): number {
  if (usi[1] === '*') return DROP_BASE + USI_TYPE[usi[0]!]! - 1 + (sqFromUsi(usi.slice(2, 4)) << 7)
  const from = sqFromUsi(usi.slice(0, 2))
  const to = sqFromUsi(usi.slice(2, 4))
  return from | (to << 7) | (usi.endsWith('+') ? PROMOTE_BIT : 0)
}

export function codeToUsi(m: number): string {
  const to = sqToUsi(moveTo(m))
  if (isDrop(m)) return `${TYPE_USI[dropType(m)]}*${to}`
  return `${sqToUsi(moveFrom(m))}${to}${m & PROMOTE_BIT ? '+' : ''}`
}

/** 成・不成の違いを無視した手の形 */
function shapeOf(m: number): number {
  return m & ~PROMOTE_BIT
}

// =============================================================================
// ルールどおりの探索
// =============================================================================

export class RuleSolver {
  readonly pos: SearchPosition
  nodes = 0
  private readonly nodeLimit: number
  private readonly bufs: Int32Array[] = []
  private readonly scratch = new Int32Array(MAX_GEN)
  private readonly legalScratch = new Int32Array(MAX_GEN)
  /** 攻め方の局面: 「この手数以内で詰む」とわかった最小の手数 */
  private readonly proven = new Map<number, number>()
  /** 攻め方の局面: 「この手数以内では詰まない」とわかった最大の手数 */
  private readonly disproven = new Map<number, number>()

  constructor(state: BoardState, options: RuleSolverOptions = {}) {
    this.pos = SearchPosition.fromBoardState(state)
    this.pos.fullPromotions = true
    this.nodeLimit = options.nodeLimit ?? 5_000_000
    for (let i = 0; i < MAX_PLY; i++) this.bufs.push(new Int32Array(MAX_GEN))
  }

  static fromSfen(sfen: string, options?: RuleSolverOptions): RuleSolver {
    return new RuleSolver(appParseSfen(sfen), options)
  }

  private key(): number {
    return (this.pos.hashHi & 0x1fffff) * 4294967296 + (this.pos.hashLo >>> 0)
  }

  private countNode() {
    this.nodes++
    if (this.nodes > this.nodeLimit) throw new SearchLimitError()
  }

  /** 手番の側の合法手 */
  legalMoves(buf: Int32Array): number {
    const pos = this.pos
    const n = pos.generate(this.scratch)
    let k = 0
    for (let i = 0; i < n; i++) {
      const m = this.scratch[i]!
      pos.doMove(m)
      const ok = pos.wasLegal(m, this.legalScratch)
      pos.undoMove(m)
      if (ok) buf[k++] = m
    }
    return k
  }

  /** 手番の側（攻め方）の、王手になる合法手（打ち歩詰めは除く） */
  checkMoves(buf: Int32Array): number {
    const pos = this.pos
    const mover = pos.side
    const n = pos.generate(this.scratch)
    let k = 0
    for (let i = 0; i < n; i++) {
      const m = this.scratch[i]!
      pos.doMove(m)
      let ok = !pos.inCheck(mover) && pos.inCheck(pos.side)
      if (ok && moveFrom(m) === DROP_BASE + FU - 1 && !pos.hasLegalMove(this.legalScratch)) {
        ok = false
      }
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
    const buf = this.bufs[pos.ply]!
    const n = this.checkMoves(buf)
    let result = false
    for (let i = 0; i < n; i++) {
      const m = buf[i]!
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

  /** 玉方の手番（王手されている）で、残り depth 手以内に必ず詰むか（無駄合は受けに数えない） */
  defend(depth: number): boolean {
    this.countNode()
    const pos = this.pos
    const buf = this.bufs[pos.ply]!
    const n = this.legalMoves(buf)
    for (let i = 0; i < n; i++) {
      const m = buf[i]!
      pos.doMove(m)
      let mated: boolean
      if (isDrop(m) && this.futileAfterDrop(moveTo(m), dropType(m), depth)) mated = true
      else mated = depth >= 2 && this.attack(depth - 1)
      pos.undoMove(m)
      if (!mated) return false
    }
    return true
  }

  /**
   * 玉方が sq に type を打った直後（攻め方の手番）。その合駒が無駄合か
   * = 攻め方が sq の駒を取って王手をし、取った駒を持ち駒から除いても、残り depth 手以内に詰む
   */
  private futileAfterDrop(sq: number, type: number, depth: number): boolean {
    const pos = this.pos
    const attacker = pos.side
    const buf = this.bufs[pos.ply]!
    const n = this.legalMoves(buf)
    for (let i = 0; i < n; i++) {
      const m = buf[i]!
      if (isDrop(m) || moveTo(m) !== sq) continue
      pos.doMove(m)
      let futile = false
      if (pos.inCheck(pos.side)) {
        pos.hands[attacker * 8 + type]--
        pos.computeHash()
        futile = this.defend(depth)
        pos.hands[attacker * 8 + type]++
        pos.computeHash()
      }
      pos.undoMove(m)
      if (futile) return true
    }
    return false
  }

  /** 攻め方の手番で、最短の詰みの手数（maxDepth 手以内に詰まなければ null） */
  shortestMate(maxDepth: number): number | null {
    for (let d = 1; d <= maxDepth; d += 2) if (this.attack(d)) return d
    return null
  }

  /** 攻め方の手番で、depth 手以内に詰ませられる手 */
  matingMoves(depth: number): number[] {
    const buf = new Int32Array(MAX_GEN)
    const n = this.checkMoves(buf)
    const out: number[] = []
    for (let i = 0; i < n; i++) {
      const m = buf[i]!
      this.pos.doMove(m)
      if (this.defend(depth - 1)) out.push(m)
      this.pos.undoMove(m)
    }
    return out
  }

  /**
   * 玉方の手番（残り depth 手）。応手ごとに、無駄合か・何手で詰むか（無駄合なら null）
   * mateIn は応手のあとの攻め方の最短の詰み（depth - 1 手以内に詰まなければ null）
   */
  replies(depth: number): { move: number; futile: boolean; mateIn: number | null }[] {
    const buf = new Int32Array(MAX_GEN)
    const n = this.legalMoves(buf)
    const out: { move: number; futile: boolean; mateIn: number | null }[] = []
    for (let i = 0; i < n; i++) {
      const m = buf[i]!
      this.pos.doMove(m)
      const futile = isDrop(m) && this.futileAfterDrop(moveTo(m), dropType(m), depth)
      const mateIn = futile ? null : this.shortestMate(depth - 1)
      this.pos.undoMove(m)
      out.push({ move: m, futile, mateIn })
    }
    return out
  }
}

// =============================================================================
// 1問をルールどおりに確かめる
// =============================================================================

export type RuleIssueKind =
  /** 手数以内に詰まない */
  | 'not_mate'
  /** 無駄合を数えないと、もっと短く詰む */
  | 'shorter'
  /** 途中の攻め方の手で、ほかの手でも詰む（余詰） */
  | 'alternative'
  /** 手順の攻め方の手が、残りの手数以内に詰ませない */
  | 'line_not_mate'
  /** 手順の玉方の手が無駄合 */
  | 'futile_in_line'
  /** 手順の玉方の手より長く粘る手がある */
  | 'not_longest'
  /** 手順の手が指せない */
  | 'illegal'

export interface RuleIssue {
  kind: RuleIssueKind
  /** 何手目か（1 始まり） */
  ply?: number
  /** 手順の手（USI） */
  usi?: string
  /** 余詰の手・粘る手など（USI） */
  moves?: string[]
}

export interface RuleAnalysis {
  /** ルールどおりの最短の詰み（moveCount 手以内に詰まなければ null） */
  ruleLength: number | null
  /** ルールどおりの手順（入れた手順に沿い、合わないところはルールどおりの手に替えたもの） */
  line: string[]
  /** 最後の1手のほかの詰ませ方（傷ではない） */
  lastAlternatives: string[]
  issues: RuleIssue[]
  nodes: number
}

/**
 * sfen の問題を、詰将棋のルールどおりに確かめる
 * @param line 正解手順（USI）。足りないところや合わないところは、ルールどおりの手で埋める
 */
export function analyzeRule(
  sfen: string,
  moveCount: number,
  line: string[] = [],
  options: RuleSolverOptions = {},
): RuleAnalysis {
  const solver = RuleSolver.fromSfen(sfen, options)
  const issues: RuleIssue[] = []
  const ruleLength = solver.shortestMate(moveCount)
  const result = (out: string[], last: string[]): RuleAnalysis => ({
    ruleLength,
    line: out,
    lastAlternatives: last,
    issues,
    nodes: solver.nodes,
  })
  if (ruleLength === null) {
    issues.push({ kind: 'not_mate' })
    return result([], [])
  }
  const total = ruleLength
  if (ruleLength < moveCount) issues.push({ kind: 'shorter' })
  // 短いときは、短い手順に沿って調べる（入れた手順はそのまま当てない）
  const given = ruleLength < moveCount ? [] : line
  const out: string[] = []
  let last: string[] = []
  const played: number[] = []
  for (let ply = 1; ply <= total; ply++) {
    const remaining = total - ply + 1
    const want = given[ply - 1]
    let wantCode: number | null = null
    if (want !== undefined) {
      try {
        wantCode = codeFromUsi(want)
      } catch {
        wantCode = null
      }
    }
    let chosen: number
    if (ply % 2 === 1) {
      const mates = solver.matingMoves(remaining)
      if (mates.length === 0) break
      const hit = wantCode === null ? undefined : mates.find((m) => m === wantCode)
      if (want !== undefined && hit === undefined) {
        issues.push({ kind: 'line_not_mate', ply, usi: want })
      }
      chosen = hit ?? mates[0]!
      const others = [
        ...new Map(
          mates.filter((m) => shapeOf(m) !== shapeOf(chosen)).map((m) => [shapeOf(m), m]),
        ).values(),
      ].map(codeToUsi)
      if (remaining === 1) last = others
      else if (others.length > 0)
        issues.push({ kind: 'alternative', ply, usi: codeToUsi(chosen), moves: others })
    } else {
      const replies = solver.replies(remaining)
      const counted = replies.filter((r) => !r.futile)
      if (counted.length === 0) break
      const longest = Math.max(...counted.map((r) => r.mateIn ?? Number.POSITIVE_INFINITY))
      const best = counted.filter((r) => (r.mateIn ?? Number.POSITIVE_INFINITY) === longest)
      const hit = wantCode === null ? undefined : replies.find((r) => r.move === wantCode)
      if (want !== undefined) {
        if (!hit) issues.push({ kind: 'illegal', ply, usi: want })
        else if (hit.futile)
          issues.push({
            kind: 'futile_in_line',
            ply,
            usi: want,
            moves: best.map((r) => codeToUsi(r.move)),
          })
        else if ((hit.mateIn ?? Number.POSITIVE_INFINITY) < longest) {
          issues.push({
            kind: 'not_longest',
            ply,
            usi: want,
            moves: best.map((r) => codeToUsi(r.move)),
          })
        }
      }
      chosen =
        hit && !hit.futile && (hit.mateIn ?? Number.POSITIVE_INFINITY) === longest
          ? hit.move
          : best[0]!.move
    }
    out.push(codeToUsi(chosen))
    solver.pos.doMove(chosen)
    played.push(chosen)
  }
  for (let i = played.length - 1; i >= 0; i--) solver.pos.undoMove(played[i]!)
  return result(out, last)
}
