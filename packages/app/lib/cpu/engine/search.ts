/**
 * αβ探索（反復深化）
 *
 * - 手の並べ替え: 置換表の手 → 駒を取る手（安い駒で高い駒を取る順）・成る手 → キラー手 → 王手 → 履歴
 * - 静止探索: 駒の取り合い（と大駒・歩の成り）が終わるまで読む。王手されていればすべての逃げ方を読む
 * - 王手延長、ヌルムーブ、後ろのほうの静かな手の深さ削減（LMR）、深さ1の見込みのない手の省略
 * - 置換表、千日手（同じ局面に戻る手は引き分け 0 点）
 *
 * 根では「最善からどれだけ悪い手まで正確な点数を出すか（margin）」を選べる。
 * 弱い段は、その点数から重み付きの乱択で手を選ぶ（levels.ts）。
 *
 * search() はジェネレーター: 根の手を1つ読み終えるたびに yield するので、
 * 呼ぶ側はそこで UI に処理を返せる。
 */

import { CAPTURE_GAIN, evaluatePosition } from './evaluate'
import {
  DROP_BASE,
  GOTE_BIT,
  HI,
  KA,
  KY,
  MAX_MOVES,
  OU,
  PROMOTE,
  RY,
  type SearchPosition,
  UM,
  moveFrom,
  movePromote,
  moveTo,
} from './position'

export const MATE = 30000
export const MATE_BOUND = MATE - 1000
const INF = 32000

const MAX_PLY = 64
/** 深さごとの、読む静かな手の数の上限（深さ1〜3） */
const LMP_LIMIT = [0, 8, 14, 24]
// 評価のキャッシュ
const EVAL_BITS = 16
const EVAL_MASK = (1 << EVAL_BITS) - 1
const MAX_QPLY = 10

// 置換表
const TT_BITS = 17
const TT_SIZE = 1 << TT_BITS
const TT_MASK = TT_SIZE - 1
const FLAG_EXACT = 1
const FLAG_LOWER = 2
const FLAG_UPPER = 3

/** 根の手の点数 */
export interface RootMove {
  move: number
  score: number
  /** score が正確な値か（false なら「これより悪い」ことだけ分かっている） */
  exact: boolean
}

export interface SearchLimits {
  /** 読む深さの上限 */
  maxDepth: number
  /** これを過ぎたら次の深さに進まない（ミリ秒、開始から） */
  softTimeMs: number
  /** これを過ぎたら読みを打ち切る（ミリ秒、開始から） */
  hardTimeMs: number
  /** 最善からこの点数までの手は正確な点数を出す（0 なら最善手だけ） */
  margin: number
  /** 静止探索で読む手数の上限（0 なら葉で駒の取り合いを読まない。弱い段は小さくする） */
  qsearchDepth: number
  /** 読む局面の数の上限（端末の速さで強さが変わらないように、時間より先にこちらで区切る） */
  maxNodes: number
  /**
   * 評価に足す小さなゆらぎの幅（0 なら足さない）。局面と noiseSeed で決まるので、同じ読みの中では一定。
   * 根の margin を広げずに、毎局すこし違う手を指すため
   */
  noise?: number
  noiseSeed?: number
  /**
   * 見落とし（弱い段の人間らしい間違い用。省略時はなし）。相手の手番の局面で、相手の駒打ちと、
   * 遠く（overlookRange マス以上）へ動く飛び駒（香・角・飛・馬・竜）の手を読まない。
   * 王手されている局面ではすべての手を読む。見落とした手しかなければ、詰みではなく局面の評価にする
   */
  overlook?: { drops: boolean; range: number }
  /** 根で選ばない手（千日手の連続王手で負けになる手など） */
  excluded?: number[]
  /** 同じ局面に戻ったら引き分けとみなす局面（対局の今までの局面のハッシュ lo） */
  history?: number[]
  now?: () => number
}

export interface SearchResult {
  /** 読み終えた深さ */
  depth: number
  rootMoves: RootMove[]
  nodes: number
}

class Aborted extends Error {}

export class Searcher {
  private pos: SearchPosition
  private moveBuf: Int32Array[] = []
  private scoreBuf: Int32Array[] = []
  private scratch = new Int32Array(MAX_MOVES)
  private ttKey = new Int32Array(TT_SIZE)
  private ttCheck = new Int32Array(TT_SIZE)
  private ttMove = new Int32Array(TT_SIZE)
  private ttScore = new Int16Array(TT_SIZE)
  private ttDepth = new Int8Array(TT_SIZE)
  private ttFlag = new Uint8Array(TT_SIZE)
  private killers = new Int32Array(MAX_PLY * 2)
  private historyTable = new Int32Array(32 * 81)
  private pathHash = new Int32Array(MAX_PLY + MAX_QPLY + 8)
  private gameHistory = new Set<number>()
  private nodes = 0
  private deadline = Number.POSITIVE_INFINITY
  private now: () => number = Date.now
  private evalKey = new Int32Array(1 << EVAL_BITS)
  private evalCheck = new Int32Array(1 << EVAL_BITS)
  private evalValue = new Int32Array(1 << EVAL_BITS)
  private qsearchLimit = MAX_QPLY
  private noise = 0
  private overlookDrops = false
  private overlookRange = 0
  private noiseSeed = 0
  private nodeLimit = Number.POSITIVE_INFINITY
  private rootDepth = 1

  constructor(pos: SearchPosition) {
    this.pos = pos
    for (let i = 0; i < MAX_PLY + MAX_QPLY + 4; i++) {
      this.moveBuf.push(new Int32Array(MAX_MOVES))
      this.scoreBuf.push(new Int32Array(MAX_MOVES))
    }
  }

  /** 根の合法手 */
  legalRootMoves(): number[] {
    const pos = this.pos
    const buf = this.moveBuf[0]
    const n = pos.generate(buf)
    const legal: number[] = []
    for (let i = 0; i < n; i++) {
      const m = buf[i]
      pos.doMove(m)
      if (pos.wasLegal(m, this.scratch)) legal.push(m)
      pos.undoMove(m)
    }
    return legal
  }

  /**
   * 反復深化で読む。根の手を1つ読み終えるたびに yield する
   * 戻り値は最後に読み終えた深さの結果（深さ1も読み終えられなければ、並べ替えだけの結果）
   */
  *search(limits: SearchLimits): Generator<void, SearchResult, void> {
    this.now = limits.now ?? Date.now
    const start = this.now()
    this.deadline = start + limits.hardTimeMs
    this.qsearchLimit = Math.min(MAX_QPLY, limits.qsearchDepth)
    this.noise = limits.noise ?? 0
    this.noiseSeed = limits.noiseSeed ?? 0
    this.overlookDrops = limits.overlook?.drops ?? false
    this.overlookRange = limits.overlook?.range ?? 0
    this.nodeLimit = limits.maxNodes
    this.nodes = 0
    this.killers.fill(0)
    this.historyTable.fill(0)
    this.gameHistory = new Set(limits.history ?? [])

    const pos = this.pos
    const excluded = new Set(limits.excluded ?? [])
    let legal = this.legalRootMoves()
    if (legal.some((m) => !excluded.has(m))) legal = legal.filter((m) => !excluded.has(m))
    let rootMoves: RootMove[] = legal.map((move) => ({
      move,
      score: -INF,
      exact: false,
    }))
    if (rootMoves.length === 0) return { depth: 0, rootMoves, nodes: 0 }

    // まずは静かな並べ替え（取る手・成る手が先）
    const order = rootMoves.map((r) => this.orderScore(r.move, 0, 0))
    rootMoves = rootMoves
      .map((r, i) => ({ r, s: order[i] }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.r)

    let completed: RootMove[] = rootMoves.map((r) => ({ ...r }))
    let completedDepth = 0
    for (let depth = 1; depth <= limits.maxDepth; depth++) {
      if (depth > 1 && this.now() - start > limits.softTimeMs) break
      // 次の深さはだいたい今までの数倍かかるので、残りが少なければ始めない
      if (depth > 1 && this.nodes * 3 > limits.maxNodes) break
      this.rootDepth = depth
      let alpha = -INF
      const beta = INF
      let best = -INF
      let aborted = false
      const current: RootMove[] = []
      for (let i = 0; i < rootMoves.length; i++) {
        const move = rootMoves[i].move
        const lower = limits.margin > 0 ? best - limits.margin : best
        alpha = Math.max(-INF, lower)
        let score: number
        const restore = pos.snapshot()
        try {
          pos.doMove(move)
          this.pathHash[0] = pos.hashLo
          if (i === 0 || limits.margin > 0) {
            score = -this.negamax(depth - 1, -beta, -alpha, 1, true)
          } else {
            score = -this.negamax(depth - 1, -alpha - 1, -alpha, 1, true)
            if (score > alpha) score = -this.negamax(depth - 1, -beta, -alpha, 1, true)
          }
          pos.undoMove(move)
        } catch (e) {
          if (!(e instanceof Aborted)) throw e
          // 打ち切り: 局面を根に戻す
          restore()
          aborted = true
          break
        }
        current.push({ move, score, exact: score > alpha || i === 0 })
        if (score > best) best = score
        yield
      }
      if (aborted) {
        // 途中まで読めた手のうち、前の深さの最善手より良いと分かった手があれば使う
        if (current.length > 0 && completedDepth > 0) {
          const prevBest = completed[0]
          const first = current[0]
          const better = current.filter((c) => c.exact && c.score > first.score)
          if (first.move === prevBest.move && better.length > 0) {
            const top = better.reduce((a, b) => (b.score > a.score ? b : a))
            completed = [top, ...completed.filter((c) => c.move !== top.move)]
          }
        }
        break
      }
      // 点数の高い順に並べ替えて、次の深さはこの順で読む
      current.sort((a, b) => b.score - a.score)
      completed = current
      completedDepth = depth
      rootMoves = current.map((c) => ({ ...c }))
      // 詰みが見えたらそれ以上読まない
      if (Math.abs(best) >= MATE_BOUND) break
    }
    return { depth: completedDepth, rootMoves: completed, nodes: this.nodes }
  }

  /** 評価（同じ局面は覚えておいたものを使う） */
  private evaluateCached(): number {
    const pos = this.pos
    const i = pos.hashLo & EVAL_MASK
    if (this.evalKey[i] === pos.hashLo && this.evalCheck[i] === pos.hashHi) return this.evalValue[i]
    let v = evaluatePosition(pos)
    if (this.noise > 0) {
      const h = Math.imul(pos.hashLo ^ this.noiseSeed, 0x9e3779b1) >>> 0
      v += (h % (2 * this.noise + 1)) - this.noise
    }
    this.evalKey[i] = pos.hashLo
    this.evalCheck[i] = pos.hashHi
    this.evalValue[i] = v
    return v
  }

  private checkTime() {
    if (++this.nodes > this.nodeLimit) throw new Aborted()
    if ((this.nodes & 1023) === 0 && this.now() > this.deadline) throw new Aborted()
  }

  private isRepetition(ply: number): boolean {
    const h = this.pos.hashLo
    // 手番が同じ局面は2手前ごと
    for (let p = ply - 3; p >= 0; p -= 2) {
      if (this.pathHash[p] === h) return true
    }
    return this.gameHistory.has(h)
  }

  /** 並べ替えの点数 */
  private orderScore(m: number, ttMove: number, ply: number): number {
    if (m === ttMove) return 10_000_000
    const pos = this.pos
    const to = moveTo(m)
    const from = moveFrom(m)
    const victim = pos.board[to]
    let s = 0
    if (victim) {
      const attacker = from >= DROP_BASE ? 0 : pos.board[from] & 15
      s = 1_000_000 + CAPTURE_GAIN[victim & 15] * 8 - CAPTURE_GAIN[attacker] / 8
    }
    if (movePromote(m)) {
      const t = pos.board[from] & 15
      s += 500_000 + (CAPTURE_GAIN[PROMOTE[t]] - CAPTURE_GAIN[t]) * 4
    }
    if (s > 0) return s
    if (m === this.killers[ply * 2]) return 400_000
    if (m === this.killers[ply * 2 + 1]) return 390_000
    if (from >= DROP_BASE) {
      if ((this.dropChecks[to] >> (from - DROP_BASE + 1)) & 1) return 300_000
    } else if (pos.givesDirectCheck(m)) return 300_000
    const piece =
      from >= DROP_BASE ? from - DROP_BASE + 1 + (pos.side ? GOTE_BIT : 0) : pos.board[from]
    return this.historyTable[piece * 81 + to]
  }

  private dropChecks = new Uint8Array(81)

  private sortMoves(
    moves: Int32Array,
    n: number,
    ttMove: number,
    ply: number,
    scores: Int32Array,
    start = 0,
  ) {
    this.pos.computeDropChecks(this.dropChecks)
    for (let i = start; i < n; i++) scores[i] = this.orderScore(moves[i], ttMove, ply)
  }

  /** i 番目以降でいちばん点数の高い手を i 番目に持ってくる */
  private pickNext(moves: Int32Array, scores: Int32Array, i: number, n: number) {
    let bi = i
    for (let j = i + 1; j < n; j++) if (scores[j] > scores[bi]) bi = j
    if (bi !== i) {
      const tm = moves[i]
      moves[i] = moves[bi]
      moves[bi] = tm
      const ts = scores[i]
      scores[i] = scores[bi]
      scores[bi] = ts
    }
  }

  private negamax(
    depthIn: number,
    alphaIn: number,
    beta: number,
    ply: number,
    allowNull: boolean,
  ): number {
    let depth = depthIn
    let alpha = alphaIn
    this.checkTime()
    const pos = this.pos
    if (ply > 0 && this.isRepetition(ply)) return 0
    if (ply >= MAX_PLY) return evaluatePosition(pos)

    const inCheck = pos.inCheck()
    // 王手されたら1手深く読む（王手の連続で読みが終わらなくならないよう、根の深さの2倍まで）
    if (inCheck && ply < this.rootDepth * 2) depth++
    if (depth <= 0) return this.qsearch(alpha, beta, ply, 0)

    // 置換表
    const idx = pos.hashLo & TT_MASK
    let ttMove = 0
    if (this.ttKey[idx] === pos.hashLo && this.ttCheck[idx] === pos.hashHi) {
      ttMove = this.ttMove[idx]
      if (this.ttDepth[idx] >= depth) {
        const s = this.fromTT(this.ttScore[idx], ply)
        const f = this.ttFlag[idx]
        if (f === FLAG_EXACT) return s
        if (f === FLAG_LOWER && s >= beta) return s
        if (f === FLAG_UPPER && s <= alpha) return s
      }
    }

    const pvNode = beta - alpha > 1
    // 静的評価は PV 以外の枝刈り（静的な見切り・ヌルムーブ・見込みのない手の省略）に使う
    let staticEval = 0
    const canPrune = !pvNode && !inCheck
    if (canPrune) staticEval = this.evaluateCached()

    // 静的な見切り: 浅い深さで、いまの評価が beta を十分に上回るなら読まない
    if (canPrune && depth <= 3 && beta < MATE_BOUND && staticEval - 110 * depth >= beta) {
      return staticEval
    }

    // ヌルムーブ: 手番をパスしても beta を超えるなら、ここは読まなくてよい
    if (canPrune && allowNull && depth >= 3 && staticEval >= beta) {
      const r = depth >= 6 ? 3 : 2
      pos.doNullMove()
      this.pathHash[ply] = pos.hashLo
      const score = -this.negamax(depth - 1 - r, -beta, -beta + 1, ply + 1, false)
      pos.undoNullMove()
      if (score >= beta && score < MATE_BOUND) return beta
    }

    const moves = this.moveBuf[ply]
    const scores = this.scoreBuf[ply]
    const n = pos.generate(moves)
    // 置換表の手があれば、ほかの手に点数を付ける前にまず読む（それで打ち切れることが多い）
    let first = 0
    if (ttMove) {
      for (let i = 0; i < n; i++) {
        if (moves[i] === ttMove) {
          moves[i] = moves[0]
          moves[0] = ttMove
          first = 1
          break
        }
      }
    }
    let sorted = false

    // 深さ1〜2で、静かな手を指しても alpha に届きそうにない
    const futile = canPrune && depth <= 2 && staticEval + 200 * depth <= alpha
    // 深さ1〜3で、静かな手をこれより多く読んだら残りは読まない（後ろの手ほど良くないことが多い）
    const quietLimit = canPrune && depth <= 3 ? LMP_LIMIT[depth] : 1 << 30
    let quietCount = 0
    let best = -INF
    let bestMove = 0
    let legal = 0
    let overlooked = false
    const alphaOrig = alpha
    for (let i = 0; i < n; i++) {
      if (i >= first) {
        if (!sorted) {
          this.sortMoves(moves, n, ttMove, ply, scores, first)
          sorted = true
        }
        this.pickNext(moves, scores, i, n)
      }
      const m = moves[i]
      if (!inCheck && this.overlooks(m, ply)) {
        overlooked = true
        continue
      }
      const isCapture = pos.board[moveTo(m)] !== 0 && moveFrom(m) < DROP_BASE
      const quiet = !isCapture && !movePromote(m)
      if (quiet && legal > 0 && m !== ttMove) {
        const killer = m === this.killers[ply * 2] || m === this.killers[ply * 2 + 1]
        if ((futile || quietCount >= quietLimit) && !killer && !pos.givesDirectCheck(m)) continue
      }
      pos.doMove(m)
      if (!pos.wasLegal(m, this.scratch)) {
        pos.undoMove(m)
        continue
      }
      legal++
      if (quiet) quietCount++
      const givesCheck = pos.inCheck()
      this.pathHash[ply] = pos.hashLo
      let score: number
      if (legal === 1) {
        score = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true)
      } else {
        // 後ろのほうの静かな手は浅く読む
        let reduction = 0
        if (depth >= 3 && quiet && !givesCheck && !inCheck && legal > 3) {
          reduction = 1 + (legal > 10 ? 1 : 0) + (legal > 24 && depth >= 6 ? 1 : 0)
          if (pvNode) reduction--
          if (reduction > depth - 2) reduction = depth - 2
        }
        score = -this.negamax(depth - 1 - reduction, -alpha - 1, -alpha, ply + 1, true)
        if (score > alpha && reduction > 0) {
          score = -this.negamax(depth - 1, -alpha - 1, -alpha, ply + 1, true)
        }
        if (score > alpha && score < beta) {
          score = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true)
        }
      }
      pos.undoMove(m)
      if (score > best) {
        best = score
        bestMove = m
        if (score > alpha) {
          alpha = score
          if (score >= beta) {
            if (quiet) {
              if (this.killers[ply * 2] !== m) {
                this.killers[ply * 2 + 1] = this.killers[ply * 2]
                this.killers[ply * 2] = m
              }
              const from = moveFrom(m)
              const piece =
                from >= DROP_BASE
                  ? from - DROP_BASE + 1 + (pos.side ? GOTE_BIT : 0)
                  : pos.board[from]
              this.historyTable[piece * 81 + moveTo(m)] += depth * depth
            }
            break
          }
        }
      }
    }

    if (legal === 0) {
      // 見落とした手しかなかった: 詰みとは思わず、いまの局面の評価にする
      return overlooked ? this.evaluateCached() : -MATE + ply
    }
    if (best === -INF) {
      // すべて省略した（深さ1の見込みのない手だけだった）
      return alpha
    }

    const flag = best >= beta ? FLAG_LOWER : best > alphaOrig ? FLAG_EXACT : FLAG_UPPER
    this.ttKey[idx] = pos.hashLo
    this.ttCheck[idx] = pos.hashHi
    this.ttMove[idx] = bestMove
    this.ttScore[idx] = this.toTT(best, ply)
    this.ttDepth[idx] = depth
    this.ttFlag[idx] = flag
    return best
  }

  private qsearch(alphaIn: number, beta: number, ply: number, qply: number): number {
    let alpha = alphaIn
    this.checkTime()
    const pos = this.pos
    const inCheck = pos.inCheck()
    const moves = this.moveBuf[ply]
    const scores = this.scoreBuf[ply]

    if (inCheck) {
      // 王手されている: すべての逃げ方を読む。逃げられなければ詰み
      const n = pos.generate(moves)
      this.sortMoves(moves, n, 0, Math.min(ply, MAX_PLY - 1), scores)
      let best = -INF
      let legal = 0
      for (let i = 0; i < n; i++) {
        this.pickNext(moves, scores, i, n)
        const m = moves[i]
        pos.doMove(m)
        if (!pos.wasLegal(m, this.scratch)) {
          pos.undoMove(m)
          continue
        }
        legal++
        const score =
          qply >= MAX_QPLY
            ? -evaluatePosition(pos)
            : -this.qsearch(-beta, -alpha, ply + 1, qply + 1)
        pos.undoMove(m)
        if (score > best) {
          best = score
          if (score > alpha) {
            alpha = score
            if (score >= beta) break
          }
        }
      }
      if (legal === 0) return -MATE + ply
      return best
    }

    const standPat = this.evaluateCached()
    if (qply >= this.qsearchLimit) return standPat
    if (standPat >= beta) return standPat
    if (standPat > alpha) alpha = standPat

    const n = pos.generate(moves, true)
    this.sortMoves(moves, n, 0, Math.min(ply, MAX_PLY - 1), scores)
    let best = standPat
    for (let i = 0; i < n; i++) {
      this.pickNext(moves, scores, i, n)
      const m = moves[i]
      if (this.overlooks(m, ply)) continue
      const victim = pos.board[moveTo(m)]
      // 取っても alpha に届かない手は読まない
      let gain = victim ? CAPTURE_GAIN[victim & 15] : 0
      if (movePromote(m)) {
        const t = pos.board[moveFrom(m)] & 15
        gain += CAPTURE_GAIN[PROMOTE[t]] - CAPTURE_GAIN[t]
      }
      if ((victim & 15) !== OU && standPat + gain + 150 <= alpha) continue
      // 安い駒を高い駒で取って、取り返される手は読まない（駒の取り合いで損）
      if (victim && !movePromote(m)) {
        const attacker = pos.board[moveFrom(m)] & 15
        if (
          CAPTURE_GAIN[attacker] > CAPTURE_GAIN[victim & 15] + 50 &&
          pos.isAttacked(moveTo(m), pos.side ^ 1)
        ) {
          continue
        }
      }
      pos.doMove(m)
      if (!pos.wasLegal(m, this.scratch)) {
        pos.undoMove(m)
        continue
      }
      const score = -this.qsearch(-beta, -alpha, ply + 1, qply + 1)
      pos.undoMove(m)
      if (score > best) {
        best = score
        if (score > alpha) {
          alpha = score
          if (score >= beta) break
        }
      }
    }
    return best
  }

  /** 見落とす手か（相手の手番 = 根から奇数手目の局面だけ） */
  private overlooks(m: number, ply: number): boolean {
    if ((ply & 1) === 0) return false
    const from = moveFrom(m)
    if (from >= DROP_BASE) return this.overlookDrops
    if (this.overlookRange <= 0) return false
    const t = this.pos.board[from] & 15
    if (t !== KY && t !== KA && t !== HI && t !== UM && t !== RY) return false
    const to = moveTo(m)
    const dr = Math.abs(((from / 9) | 0) - ((to / 9) | 0))
    const dc = Math.abs((from % 9) - (to % 9))
    return Math.max(dr, dc) >= this.overlookRange
  }

  private toTT(score: number, ply: number): number {
    if (score >= MATE_BOUND) return score + ply
    if (score <= -MATE_BOUND) return score - ply
    return score
  }

  private fromTT(score: number, ply: number): number {
    if (score >= MATE_BOUND) return score - ply
    if (score <= -MATE_BOUND) return score + ply
    return score
  }
}
