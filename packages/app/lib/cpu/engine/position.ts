/**
 * 探索用の局面（CPU の中だけで使う、速さ優先の表現）
 *
 * lib/shogi の BoardState は1手ごとに盤を丸ごと写すので、何万局面も読む探索には遅い。
 * ここでは盤を数値の配列で持ち、手を「指す・戻す」で書き換えて使う。
 *
 * - マス: row * 9 + col（row 0 が一段目、col 0 が9筋。lib/shogi の Position と同じ向き）
 * - 駒: 種類（1〜14）+ 後手なら 16。空きマスは 0
 * - 手: from | to << 7 | 成り << 14（打つ手は from = 81 + 駒の種類 - 1）
 */

import type { BoardState, Move, PieceType, Player } from '../../shogi/types'

// 駒の種類
export const FU = 1
export const KY = 2
export const KE = 3
export const GI = 4
export const KI = 5
export const KA = 6
export const HI = 7
export const OU = 8
export const TO = 9
export const NY = 10
export const NK = 11
export const NG = 12
export const UM = 13
export const RY = 14

export const GOTE_BIT = 16

export const SENTE = 0
export const GOTE = 1

const TYPE_TO_CODE: Record<PieceType, number> = {
  fu: FU,
  kyo: KY,
  kei: KE,
  gin: GI,
  kin: KI,
  kaku: KA,
  hi: HI,
  ou: OU,
  to: TO,
  narikyo: NY,
  narikei: NK,
  narigin: NG,
  uma: UM,
  ryu: RY,
}

const CODE_TO_TYPE: PieceType[] = [
  'fu', // 0（使わない）
  'fu',
  'kyo',
  'kei',
  'gin',
  'kin',
  'kaku',
  'hi',
  'ou',
  'to',
  'narikyo',
  'narikei',
  'narigin',
  'uma',
  'ryu',
]

export function codeToType(code: number): PieceType {
  return CODE_TO_TYPE[code]
}

/** 成ったあとの種類（成れない駒は 0） */
export const PROMOTE = new Int8Array([0, TO, NY, NK, NG, 0, UM, RY, 0, 0, 0, 0, 0, 0, 0])
/** 元の種類（持ち駒になるとき） */
export const UNPROMOTE = new Int8Array([0, FU, KY, KE, GI, KI, KA, HI, OU, FU, KY, KE, GI, KA, HI])

// 8方向（先手から見て）。i と 7 - i が逆向き
const DR = [-1, -1, -1, 0, 0, 1, 1, 1]
const DC = [-1, 0, 1, -1, 1, -1, 0, 1]

const bits = (...dirs: number[]) => dirs.reduce((m, d) => m | (1 << d), 0)
const GOLD = bits(0, 1, 2, 3, 4, 6)
const ALL = 0xff
const DIAG = bits(0, 2, 5, 7)
const ORTHO = bits(1, 3, 4, 6)

/** 1マス動ける方向（先手から見て） */
export const STEP_MASK = new Int32Array([
  0,
  bits(1), // 歩
  0, // 香（飛ぶ）
  0, // 桂（別扱い）
  bits(0, 1, 2, 5, 7), // 銀
  GOLD,
  0, // 角
  0, // 飛
  ALL, // 玉
  GOLD,
  GOLD,
  GOLD,
  GOLD,
  ORTHO, // 馬
  DIAG, // 龍
])

/** 何マスでも動ける方向（先手から見て） */
export const SLIDE_MASK = new Int32Array([
  0,
  0,
  bits(1),
  0,
  0,
  0,
  DIAG,
  ORTHO,
  0,
  0,
  0,
  0,
  0,
  DIAG,
  ORTHO,
])

/** NB[sq * 8 + d]: sq から盤上の向き d に1マス進んだマス（盤外は -1） */
export const NB = new Int16Array(81 * 8)
for (let sq = 0; sq < 81; sq++) {
  const r = Math.floor(sq / 9)
  const c = sq % 9
  for (let d = 0; d < 8; d++) {
    const nr = r + DR[d]
    const nc = c + DC[d]
    NB[sq * 8 + d] = nr >= 0 && nr < 9 && nc >= 0 && nc < 9 ? nr * 9 + nc : -1
  }
}

/** 先手から見た向き i を、side の駒の盤上の向きにする */
export function boardDir(side: number, i: number): number {
  return side === SENTE ? i : 7 - i
}

export function rowOf(sq: number): number {
  return (sq / 9) | 0
}

export function colOf(sq: number): number {
  return sq % 9
}

/** side から見て敵陣（三段目まで）か */
export function inEnemyZone(sq: number, side: number): boolean {
  return side === SENTE ? sq < 27 : sq >= 54
}

// 手の表現
export const DROP_BASE = 81
export function moveFrom(m: number): number {
  return m & 0x7f
}
export function moveTo(m: number): number {
  return (m >> 7) & 0x7f
}
export function movePromote(m: number): boolean {
  return (m & (1 << 14)) !== 0
}
export function isDrop(m: number): boolean {
  return (m & 0x7f) >= DROP_BASE
}
export function dropType(m: number): number {
  return (m & 0x7f) - DROP_BASE + 1
}
export function makeMoveCode(from: number, to: number, promote: boolean): number {
  return from | (to << 7) | (promote ? 1 << 14 : 0)
}
export function makeDropCode(type: number, to: number): number {
  return DROP_BASE + type - 1 + (to << 7)
}

// 局面のハッシュ（32ビット2つ）
function makeRandom(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return (t ^ (t >>> 14)) | 0
  }
}
const rand = makeRandom(20261227)
const Z_PIECE_LO = new Int32Array(32 * 81)
const Z_PIECE_HI = new Int32Array(32 * 81)
for (let i = 0; i < 32 * 81; i++) {
  Z_PIECE_LO[i] = rand()
  Z_PIECE_HI[i] = rand()
}
/** 持ち駒: [(side * 8 + 種類) * 19 + 枚数] */
const Z_HAND_LO = new Int32Array(16 * 19)
const Z_HAND_HI = new Int32Array(16 * 19)
for (let i = 0; i < 16 * 19; i++) {
  if (i % 19 === 0) continue // 0枚は 0
  Z_HAND_LO[i] = rand()
  Z_HAND_HI[i] = rand()
}
const Z_SIDE_LO = rand()
const Z_SIDE_HI = rand()

/** 1手戻すために覚えておくこと */
interface UndoRecord {
  captured: number
  hashLo: number
  hashHi: number
}

export const MAX_MOVES = 700

export class SearchPosition {
  board = new Uint8Array(81)
  /** hands[side * 8 + 種類]（種類は 1〜7） */
  hands = new Int8Array(16)
  side = SENTE
  kingSq = new Int16Array([-1, -1])
  hashLo = 0
  hashHi = 0
  /** 戻すための記録（深さごと） */
  private undoStack: UndoRecord[] = []
  ply = 0
  /** true なら、歩・角・飛の成らない手も出す（テストで lib/shogi の合法手と比べるとき） */
  fullPromotions = false

  static fromBoardState(state: BoardState): SearchPosition {
    const pos = new SearchPosition()
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const piece = state.board[row][col]
        if (!piece) continue
        const code = TYPE_TO_CODE[piece.type] + (piece.owner === 'gote' ? GOTE_BIT : 0)
        pos.board[row * 9 + col] = code
        if (piece.type === 'ou') pos.kingSq[piece.owner === 'sente' ? 0 : 1] = row * 9 + col
      }
    }
    for (const player of ['sente', 'gote'] as const) {
      const s = player === 'sente' ? 0 : 1
      for (const [type, count] of Object.entries(state.capturedPieces[player])) {
        if (!count) continue
        const code = UNPROMOTE[TYPE_TO_CODE[type as PieceType]]
        pos.hands[s * 8 + code] += count
      }
    }
    pos.side = state.turn === 'sente' ? SENTE : GOTE
    pos.computeHash()
    return pos
  }

  computeHash() {
    let lo = 0
    let hi = 0
    for (let sq = 0; sq < 81; sq++) {
      const p = this.board[sq]
      if (p) {
        lo ^= Z_PIECE_LO[p * 81 + sq]
        hi ^= Z_PIECE_HI[p * 81 + sq]
      }
    }
    for (let i = 0; i < 16; i++) {
      const n = this.hands[i]
      lo ^= Z_HAND_LO[i * 19 + n]
      hi ^= Z_HAND_HI[i * 19 + n]
    }
    if (this.side === GOTE) {
      lo ^= Z_SIDE_LO
      hi ^= Z_SIDE_HI
    }
    this.hashLo = lo
    this.hashHi = hi
  }

  /** sq に by 側の駒が利いているか */
  isAttacked(sq: number, by: number): boolean {
    const board = this.board
    const byBit = by === SENTE ? 0 : GOTE_BIT
    for (let d = 0; d < 8; d++) {
      // 攻める駒は sq から向き d の先にいて、向き 7 - d に動いて sq に来る
      const orient = by === SENTE ? 7 - d : d
      const bit = 1 << orient
      let s = NB[sq * 8 + d]
      if (s < 0) continue
      let p = board[s]
      if (p) {
        if ((p & GOTE_BIT) === byBit) {
          const t = p & 15
          if (STEP_MASK[t] & bit || SLIDE_MASK[t] & bit) return true
        }
        continue
      }
      // 飛び駒
      s = NB[s * 8 + d]
      while (s >= 0) {
        p = board[s]
        if (p) {
          if ((p & GOTE_BIT) === byBit && SLIDE_MASK[p & 15] & bit) return true
          break
        }
        s = NB[s * 8 + d]
      }
    }
    // 桂: 先手の桂は2段下（row + 2）から、後手の桂は2段上から
    const r = rowOf(sq)
    const c = colOf(sq)
    const kr = by === SENTE ? r + 2 : r - 2
    if (kr >= 0 && kr < 9) {
      const knight = KE | byBit
      if (c > 0 && board[kr * 9 + c - 1] === knight) return true
      if (c < 8 && board[kr * 9 + c + 1] === knight) return true
    }
    return false
  }

  inCheck(side = this.side): boolean {
    const k = this.kingSq[side]
    return k >= 0 && this.isAttacked(k, side ^ 1)
  }

  /** 手番をパスする（ヌルムーブ） */
  doNullMove() {
    const undo = this.undoStack[this.ply]
    if (undo) {
      undo.captured = 0
      undo.hashLo = this.hashLo
      undo.hashHi = this.hashHi
    } else {
      this.undoStack[this.ply] = { captured: 0, hashLo: this.hashLo, hashHi: this.hashHi }
    }
    this.ply++
    this.hashLo ^= Z_SIDE_LO
    this.hashHi ^= Z_SIDE_HI
    this.side ^= 1
  }

  undoNullMove() {
    this.ply--
    const undo = this.undoStack[this.ply]
    this.hashLo = undo.hashLo
    this.hashHi = undo.hashHi
    this.side ^= 1
  }

  /** いまの局面を写しておく（読みを途中で打ち切ったときに戻すため） */
  snapshot(): () => void {
    const board = this.board.slice()
    const hands = this.hands.slice()
    const kingSq = this.kingSq.slice()
    const { side, hashLo, hashHi, ply } = this
    return () => {
      this.board.set(board)
      this.hands.set(hands)
      this.kingSq.set(kingSq)
      this.side = side
      this.hashLo = hashLo
      this.hashHi = hashHi
      this.ply = ply
    }
  }

  /** 手を指す（合法かどうかは確かめない） */
  doMove(m: number) {
    const board = this.board
    const side = this.side
    const sideBit = side === SENTE ? 0 : GOTE_BIT
    const to = moveTo(m)
    const from = moveFrom(m)
    let lo = this.hashLo
    let hi = this.hashHi
    let captured = 0
    if (from >= DROP_BASE) {
      const type = from - DROP_BASE + 1
      const code = type | sideBit
      board[to] = code
      const hi19 = (side * 8 + type) * 19 + this.hands[side * 8 + type]
      lo ^= Z_HAND_LO[hi19] ^ Z_HAND_LO[hi19 - 1]
      hi ^= Z_HAND_HI[hi19] ^ Z_HAND_HI[hi19 - 1]
      this.hands[side * 8 + type]--
      lo ^= Z_PIECE_LO[code * 81 + to]
      hi ^= Z_PIECE_HI[code * 81 + to]
    } else {
      const piece = board[from]
      captured = board[to]
      if (captured) {
        lo ^= Z_PIECE_LO[captured * 81 + to]
        hi ^= Z_PIECE_HI[captured * 81 + to]
        const ht = side * 8 + UNPROMOTE[captured & 15]
        const h19 = ht * 19 + this.hands[ht]
        lo ^= Z_HAND_LO[h19] ^ Z_HAND_LO[h19 + 1]
        hi ^= Z_HAND_HI[h19] ^ Z_HAND_HI[h19 + 1]
        this.hands[ht]++
      }
      const moved = movePromote(m) ? PROMOTE[piece & 15] | sideBit : piece
      lo ^= Z_PIECE_LO[piece * 81 + from] ^ Z_PIECE_LO[moved * 81 + to]
      hi ^= Z_PIECE_HI[piece * 81 + from] ^ Z_PIECE_HI[moved * 81 + to]
      board[from] = 0
      board[to] = moved
      if ((piece & 15) === OU) this.kingSq[side] = to
    }
    lo ^= Z_SIDE_LO
    hi ^= Z_SIDE_HI
    const undo = this.undoStack[this.ply]
    if (undo) {
      undo.captured = captured
      undo.hashLo = this.hashLo
      undo.hashHi = this.hashHi
    } else {
      this.undoStack[this.ply] = { captured, hashLo: this.hashLo, hashHi: this.hashHi }
    }
    this.ply++
    this.hashLo = lo
    this.hashHi = hi
    this.side = side ^ 1
  }

  /** doMove で指した手を戻す */
  undoMove(m: number) {
    this.ply--
    const undo = this.undoStack[this.ply]
    const side = this.side ^ 1
    this.side = side
    this.hashLo = undo.hashLo
    this.hashHi = undo.hashHi
    const board = this.board
    const to = moveTo(m)
    const from = moveFrom(m)
    if (from >= DROP_BASE) {
      board[to] = 0
      this.hands[side * 8 + from - DROP_BASE + 1]++
      return
    }
    const moved = board[to]
    const piece = movePromote(m) ? UNPROMOTE[moved & 15] | (moved & GOTE_BIT) : moved
    board[from] = piece
    board[to] = undo.captured
    if (undo.captured) this.hands[side * 8 + UNPROMOTE[undo.captured & 15]]--
    if ((piece & 15) === OU) this.kingSq[side] = from
  }

  /**
   * 手番の側の手を out に書き出して数を返す（自玉への王手放置は含む。打ち歩詰めは除かない）
   *
   * capturesOnly なら駒を取る手と、大駒・歩の成りだけ。
   * 歩・角・飛は成れるなら成る手だけを出す（成らない手はまず良くならない）。
   */
  generate(out: Int32Array, capturesOnly = false): number {
    const board = this.board
    const side = this.side
    const sideBit = side === SENTE ? 0 : GOTE_BIT
    let n = 0
    for (let from = 0; from < 81; from++) {
      const p = board[from]
      if (!p || (p & GOTE_BIT) !== sideBit) continue
      const t = p & 15
      const steps = STEP_MASK[t]
      const slides = SLIDE_MASK[t]
      for (let i = 0; i < 8; i++) {
        const bit = 1 << i
        if (!(steps & bit) && !(slides & bit)) continue
        const d = side === SENTE ? i : 7 - i
        let to = NB[from * 8 + d]
        while (to >= 0) {
          const target = board[to]
          if (target && (target & GOTE_BIT) === sideBit) break
          if (!capturesOnly || target || (PROMOTE[t] && (t === FU || t === KA || t === HI))) {
            n = this.pushMove(out, n, t, from, to, side, capturesOnly && !target)
          }
          if (target || !(slides & bit)) break
          to = NB[to * 8 + d]
        }
      }
      if (t === KE) {
        const r = rowOf(from)
        const c = colOf(from)
        const tr = side === SENTE ? r - 2 : r + 2
        if (tr >= 0 && tr < 9) {
          for (const tc of [c - 1, c + 1]) {
            if (tc < 0 || tc > 8) continue
            const to = tr * 9 + tc
            const target = board[to]
            if (target && (target & GOTE_BIT) === sideBit) continue
            if (capturesOnly && !target) continue
            n = this.pushMove(out, n, t, from, to, side, false)
          }
        }
      }
    }
    if (capturesOnly) return n

    // 打つ手
    const hands = this.hands
    const base = side * 8
    let hasAny = false
    for (let t = 1; t <= 7; t++) if (hands[base + t] > 0) hasAny = true
    if (!hasAny) return n
    let pawnCols = 0
    if (hands[base + FU] > 0) {
      for (let sq = 0; sq < 81; sq++) if (board[sq] === (FU | sideBit)) pawnCols |= 1 << colOf(sq)
    }
    for (let to = 0; to < 81; to++) {
      if (board[to]) continue
      const r = rowOf(to)
      const rel = side === SENTE ? r : 8 - r // 敵陣の奥から何段目か（0 が一段目）
      for (let t = 7; t >= 1; t--) {
        if (hands[base + t] <= 0) continue
        if ((t === FU || t === KY) && rel === 0) continue
        if (t === KE && rel <= 1) continue
        if (t === FU && pawnCols & (1 << colOf(to))) continue
        out[n++] = makeDropCode(t, to)
      }
    }
    return n
  }

  private pushMove(
    out: Int32Array,
    start: number,
    t: number,
    from: number,
    to: number,
    side: number,
    promotionOnly: boolean,
  ): number {
    let n = start
    const pt = PROMOTE[t]
    if (pt && (inEnemyZone(from, side) || inEnemyZone(to, side))) {
      const rel = side === SENTE ? rowOf(to) : 8 - rowOf(to)
      const must = ((t === FU || t === KY) && rel === 0) || (t === KE && rel <= 1)
      out[n++] = makeMoveCode(from, to, true)
      if (!must && !promotionOnly && (this.fullPromotions || (t !== FU && t !== KA && t !== HI))) {
        out[n++] = makeMoveCode(from, to, false)
      }
      return n
    }
    if (promotionOnly) return n
    out[n++] = makeMoveCode(from, to, false)
    return n
  }

  /**
   * doMove のあと、指した側の玉が取られる形になっていないか（= 合法か）
   * 打ち歩詰めもここで確かめる
   */
  wasLegal(m: number, scratch: Int32Array): boolean {
    const mover = this.side ^ 1
    if (this.inCheck(mover)) return false
    if (isDrop(m) && dropType(m) === FU && this.inCheck(this.side)) {
      // 歩を打って王手: 相手に逃げる手がなければ打ち歩詰め
      if (!this.hasLegalMove(scratch)) return false
    }
    return true
  }

  /** 手番の側に合法手があるか（打ち歩詰めの判定用。打ち歩は「合法」として数える） */
  hasLegalMove(scratch: Int32Array): boolean {
    const n = this.generate(scratch)
    const side = this.side
    for (let i = 0; i < n; i++) {
      const m = scratch[i]
      this.doMove(m)
      const ok = !this.inCheck(side)
      this.undoMove(m)
      if (ok) return true
    }
    return false
  }

  /**
   * 打つと相手玉に直接王手になるマスを out に書く（out[マス] のビット 種類 が立つ。並べ替え用）
   */
  computeDropChecks(out: Uint8Array) {
    out.fill(0)
    const side = this.side
    const king = this.kingSq[side ^ 1]
    if (king < 0) return
    const board = this.board
    for (let d = 0; d < 8; d++) {
      const orient = side === SENTE ? 7 - d : d
      const bit = 1 << orient
      let s = NB[king * 8 + d]
      let adjacent = true
      while (s >= 0 && board[s] === 0) {
        let mask = 0
        for (let t = 1; t <= 7; t++) {
          if (SLIDE_MASK[t] & bit || (adjacent && STEP_MASK[t] & bit)) mask |= 1 << t
        }
        out[s] = mask
        adjacent = false
        s = NB[s * 8 + d]
      }
    }
    const r = rowOf(king) + (side === SENTE ? 2 : -2)
    if (r >= 0 && r < 9) {
      const c = colOf(king)
      if (c > 0 && board[r * 9 + c - 1] === 0) out[r * 9 + c - 1] |= 1 << KE
      if (c < 8 && board[r * 9 + c + 1] === 0) out[r * 9 + c + 1] |= 1 << KE
    }
  }

  /** 指す前に、その手が相手玉に直接王手をかけるか（並べ替え用。開き王手は見ない） */
  givesDirectCheck(m: number): boolean {
    const side = this.side
    const king = this.kingSq[side ^ 1]
    if (king < 0) return false
    const to = moveTo(m)
    const from = moveFrom(m)
    let t: number
    if (from >= DROP_BASE) t = from - DROP_BASE + 1
    else {
      t = this.board[from] & 15
      if (movePromote(m)) t = PROMOTE[t]
    }
    const dr = rowOf(king) - rowOf(to)
    const dc = colOf(king) - colOf(to)
    if (t === KE) {
      return dr === (side === SENTE ? -2 : 2) && (dc === 1 || dc === -1)
    }
    const adr = dr < 0 ? -dr : dr
    const adc = dc < 0 ? -dc : dc
    if (adr > 1 || adc > 1) {
      if (!(dr === 0 || dc === 0 || adr === adc)) return false
    }
    const sr = Math.sign(dr)
    const sc = Math.sign(dc)
    let d = -1
    for (let i = 0; i < 8; i++) {
      if (DR[i] === sr && DC[i] === sc) d = i
    }
    const orient = side === SENTE ? d : 7 - d
    const bit = 1 << orient
    if (adr <= 1 && adc <= 1) return (STEP_MASK[t] & bit) !== 0 || (SLIDE_MASK[t] & bit) !== 0
    if (!(SLIDE_MASK[t] & bit)) return false
    let s = NB[to * 8 + d]
    while (s >= 0 && s !== king) {
      if (this.board[s] && s !== from) return false
      s = NB[s * 8 + d]
    }
    return s === king
  }

  /** lib/shogi の Move にする */
  toMove(m: number): Move {
    const to = moveTo(m)
    const toPos = { row: rowOf(to), col: colOf(to) }
    if (isDrop(m)) return { type: 'drop', to: toPos, piece: codeToType(dropType(m)) }
    const from = moveFrom(m)
    return {
      type: 'move',
      from: { row: rowOf(from), col: colOf(from) },
      to: toPos,
      piece: codeToType(this.board[from] & 15),
      promote: movePromote(m),
    }
  }
}

export function sideOf(player: Player): number {
  return player === 'sente' ? SENTE : GOTE
}

/** lib/shogi の Move を手の数値にする */
export function encodeMove(move: Move): number {
  const to = move.to.row * 9 + move.to.col
  if (move.type === 'drop') return makeDropCode(TYPE_TO_CODE[move.piece], to)
  return makeMoveCode(move.from.row * 9 + move.from.col, to, move.promote)
}
