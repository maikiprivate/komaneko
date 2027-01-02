/**
 * 第4章「序盤と作戦」の応用・実戦の局面を、やねうら王で掘る（問題作りは patterns/jobanBank.json を読む）
 *
 * 使い方（packages/admin で）:
 *   npx tsx scripts/lesson-autogen/jobanMine.ts --concept kazu --count 10 --jobs 2
 *   npx tsx scripts/lesson-autogen/jobanMine.ts --concept bogin --count 20 --jobs 2   # 序盤の局面（下の OPENINGS）
 * 掘ったあとは、厳しい点検（audit:strict）を通し、落ちた局面を jobanBank.json から外すこと
 * （掘るときの読みと点検の読みが少しずれて、3手目の差が150点を切ることがある）
 *
 * 2つの作り方:
 *   - 駒を置いた局面（kazu・tasu・tsuki・mamoru・nari・uchikomi・outehisha）:
 *     両方の玉を遠い隅に金・銀・歩で守って置き、考え方の形とまぎれの駒を盤のまん中に置く
 *     （王手飛車は、相手を居玉にして角の筋を玉まで通す。打ち込みは、守りのない飛車と金・銀を角の筋に置く）
 *   - 初形から指した序盤の局面（uchikomi・outehisha・togame・uke・hachi・bogin・kakoi）:
 *     先手は決まった作戦（棒銀と舟囲い・四間飛車と美濃囲い・相掛かり・角換わり・中飛車 など）の手を指し、
 *     相手はやねうら王の自然な手（ときどき、すきのある手。後手の振り飛車の出だしも）を指す。
 *     受けの問題（uke）は、先手もときどき少し悪い手を指して、相手にねらいができる局面を作る。
 *     先手の番ごとに、次の一手の問題になるかを読む
 *   uchikomi・outehisha は両方の作り方がある（--mode placed が既定、--mode opening で序盤から）
 * 読み方（第5章の chubanMine.ts と同じ基準）:
 *   1. 300,000局面の MultiPV 2 で、いちばんよい手が2番目より250点以上よい
 *   2. 手順は ▲正解 △相手の最善 ▲次の正解 の3手。3手目も、ほかのどの手より250点以上よい
 *   3. 考え方の手になっているか（classify）と、難しさの確かめ（difficulty.ts）
 *   4. 厳しい点検（content-audit/yaneuraou/strict.ts）と同じ読み方で 3,000,000局面ずつ読み直し、
 *      正解が200点以上よい・正解で負けない・相手の応手が最善・成/不成の別解なし・MultiPV 8 でも正解が1番
 *   5. まぎれの手（見た目のよい手）が、相手の最善の応手で200点以上悪くなる
 * 読んだ結果は jobanBank.json にだけ書く（ほかの作業のキャッシュにはさわらない）。
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { getPossibleMoves } from '../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../src/lib/shogi/rules'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState, CapturedPieces, PieceType, Position } from '../../src/lib/shogi/types'
import { parseSfen as parseSfenApp, toPosition, toUsi } from '../content-audit/engine'
import { legalMoves as searchLegal } from '../content-audit/matSearch'
import { type Candidate, UsiEngine, engineMissing, isMate } from '../content-audit/yaneuraou/usi'
import { type Placement, buildState, hasDeadPiece, hasDoublePawn, inBoard, toSfen } from './board'
import { difficultyIssues } from './difficulty'
import { buildContext } from './generator'
import {
  BANK_PATH,
  type BankEntry,
  CONCEPTS,
  type Concept,
  VALUE,
  applyUsi,
  parseUsi,
} from './patterns/jobanBank'
import { overSet } from './patterns/winningPatterns'
import { type Rng, createRng } from './rng'

const NODES = 3_000_000
const SCREEN_NODES = 100_000
/** 掘るときの差（点検の 150点に余裕をもたせる） */
const MARGIN = 170
const SCREEN_MARGIN = 180
const LOST = -1500
const START = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1'

type Owner = 'sente' | 'gote'
const S: Owner = 'sente'
const G: Owner = 'gote'
const pl = (type: PieceType, owner: Owner, row: number, col: number): Placement => ({
  type,
  owner,
  pos: { row, col },
})
const same = (p: Position, q: Position) => p.row === q.row && p.col === q.col

// =============================================================================
// 駒を置いた局面: 玉の囲い（相手は右上か左上の隅。自分はその反対の隅に、180度回した形）
// =============================================================================

const GOTE_CASTLES: [PieceType, number, number][][] = [
  [
    ['ou', 1, 7],
    ['kin', 1, 6],
    ['gin', 2, 6],
    ['fu', 2, 8],
    ['fu', 2, 7],
    ['fu', 3, 6],
  ],
  [
    ['ou', 1, 8],
    ['kin', 1, 7],
    ['gin', 2, 7],
    ['fu', 2, 8],
    ['fu', 3, 7],
  ],
  [
    ['ou', 1, 7],
    ['gin', 1, 6],
    ['kin', 2, 5],
    ['fu', 2, 8],
    ['fu', 2, 7],
    ['fu', 2, 6],
  ],
  [
    ['ou', 0, 7],
    ['kin', 1, 6],
    ['gin', 1, 7],
    ['fu', 2, 8],
    ['fu', 2, 7],
  ],
]

function castles(rng: Rng): { gote: Placement[]; sente: Placement[]; right: boolean } {
  const right = rng.next() < 0.6
  const g = rng.pick(GOTE_CASTLES)
  const s = rng.pick(GOTE_CASTLES)
  const mir = (c: number) => (right ? c : 8 - c)
  const gote = g.map(([t, r, c]) => pl(t, G, r, mir(c)))
  const sente = s.map(([t, r, c]) => pl(t, S, 8 - r, 8 - mir(c)))
  return { gote, sente, right }
}

class Builder {
  placements: Placement[]
  hand: CapturedPieces = {}
  constructor(
    base: Placement[],
    readonly rng: Rng,
  ) {
    this.placements = [...base]
  }
  at(p: Position) {
    return this.placements.find((x) => same(x.pos, p))
  }
  free(p: Position) {
    return inBoard(p) && !this.at(p)
  }
  put(type: PieceType, owner: Owner, p: Position): boolean {
    if (!this.free(p)) return false
    this.placements.push({ type, owner, pos: { ...p } })
    return true
  }
  center(rows: [number, number] = [2, 6], cols: [number, number] = [1, 7]): Position | null {
    for (let i = 0; i < 40; i++) {
      const p = { row: this.rng.int(rows[0], rows[1]), col: this.rng.int(cols[0], cols[1]) }
      if (this.free(p) && !this.nearKing(p)) return p
    }
    return null
  }
  nearKing(p: Position) {
    return this.placements.some(
      (x) =>
        x.type === 'ou' && Math.abs(x.pos.row - p.row) <= 1 && Math.abs(x.pos.col - p.col) <= 1,
    )
  }
  state(): BoardState {
    return buildState(this.placements, this.hand)
  }
  noise(
    n: [number, number],
    owner: Owner,
    types: PieceType[] = ['fu', 'gin', 'kin', 'kei', 'kyo'],
  ) {
    const k = this.rng.int(n[0], n[1])
    for (let i = 0; i < k; i++) {
      const p = this.center([1, 7], [0, 8])
      if (p) this.put(this.rng.pick(types), owner, p)
    }
  }
}

function reachOf(state: BoardState, p: Position): Position[] {
  const piece = state.board[p.row][p.col]
  if (!piece) return []
  return getPossibleMoves(state.board, p, piece)
}
function hits(state: BoardState, p: Position, t: Position): boolean {
  return reachOf(state, p).some((x) => same(x, t))
}
/** owner の駒で t に利いているもの（t に相手の駒を仮に置いて数える） */
export function guards(state: BoardState, t: Position, owner: Owner): Position[] {
  const b = state.board.map((r) => [...r])
  b[t.row][t.col] = { type: 'fu', owner: owner === 'sente' ? 'gote' : 'sente' }
  const tmp = { ...state, board: b }
  const out: Position[] = []
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const x = b[r][c]
      if (x?.owner === owner && hits(tmp, { row: r, col: c }, t)) out.push({ row: r, col: c })
    }
  return out
}
function sourcesOf(type: PieceType, owner: Owner, t: Position, state: BoardState): Position[] {
  const other: Owner = owner === 'sente' ? 'gote' : 'sente'
  return getPossibleMoves(state.board, t, { type, owner: other }).filter(
    (p) => !state.board[p.row][p.col],
  )
}
function findKing(st: BoardState, owner: Owner): Position | null {
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const x = st.board[r][c]
      if (x?.type === 'ou' && x.owner === owner) return { row: r, col: c }
    }
  return null
}
const valueAt = (st: BoardState, p: Position) => {
  const x = st.board[p.row][p.col]
  return x ? VALUE[x.type] : 0
}

type Shape = (b: Builder) => boolean
const SHAPES: Partial<Record<Concept, Shape>> = {
  // 数の攻め: 相手の駒 T（歩・銀・金）に、自分の駒2枚（安い A と高い B）が利き、相手の守りは1枚。もう1つ、1枚と1枚の駒
  kazu(b) {
    const t = b.center([2, 4], [1, 7])
    if (!t) return false
    b.put(b.rng.pick<PieceType>(['fu', 'fu', 'gin', 'kin', 'kei']), G, t)
    const d = b.rng.pick<PieceType>(['gin', 'kin', 'fu'])
    const ds = sourcesOf(d, G, t, b.state()).filter((p) => !(d === 'fu' && p.row > t.row))
    if (ds.length === 0) return false
    b.put(d, G, b.rng.pick(ds))
    const a = b.rng.pick<PieceType>(['fu', 'gin', 'kei'])
    const as = sourcesOf(a, S, t, b.state())
    if (as.length === 0) return false
    b.put(a, S, b.rng.pick(as))
    const bt = b.rng.pick<PieceType>(['kin', 'kaku', 'hi', 'gin'])
    const bs = sourcesOf(bt, S, t, b.state()).filter(
      (p) =>
        Math.abs(p.row - t.row) + Math.abs(p.col - t.col) >= (bt === 'kin' || bt === 'gin' ? 1 : 2),
    )
    if (bs.length === 0) return false
    b.put(bt, S, b.rng.pick(bs))
    // 1枚と1枚のまぎれ
    const t2 = b.center([2, 4], [0, 8])
    if (t2 && b.put('fu', G, t2)) {
      const d2 = b.rng.pick<PieceType>(['gin', 'kin'])
      const d2s = sourcesOf(d2, G, t2, b.state())
      if (d2s.length > 0) b.put(d2, G, b.rng.pick(d2s))
      const a2 = b.rng.pick<PieceType>(['gin', 'kin', 'kei'])
      const a2s = sourcesOf(a2, S, t2, b.state())
      if (a2s.length > 0) b.put(a2, S, b.rng.pick(a2s))
    }
    b.noise([0, 2], G)
    b.noise([0, 2], S)
    return true
  },
  // 攻めの駒を足す: 相手の駒 T を1枚と1枚でねらい合う。1手で T に利く駒がもう1枚ある
  tasu(b) {
    const t = b.center([2, 4], [1, 7])
    if (!t) return false
    b.put(b.rng.pick<PieceType>(['fu', 'gin', 'kin', 'kei']), G, t)
    const d = b.rng.pick<PieceType>(['gin', 'kin'])
    const ds = sourcesOf(d, G, t, b.state())
    if (ds.length === 0) return false
    b.put(d, G, b.rng.pick(ds))
    const a = b.rng.pick<PieceType>(['gin', 'kin', 'fu'])
    const as = sourcesOf(a, S, t, b.state())
    if (as.length === 0) return false
    b.put(a, S, b.rng.pick(as))
    // 足す駒: T に利くマスの、さらに1手手前
    const h = b.rng.pick<PieceType>(['gin', 'kin', 'kei', 'kaku', 'hi'])
    const hs = sourcesOf(h, S, t, b.state())
    if (hs.length === 0) return false
    const via = b.rng.pick(hs)
    const from = sourcesOf(h, S, via, b.state()).filter(
      (p) => !hits({ ...b.state() }, p, t) && p.row >= 3,
    )
    if (from.length === 0) return false
    const f = b.rng.pick(from)
    if (!b.put(h, S, f)) return false
    if (hits(b.state(), f, t)) return false
    b.noise([1, 2], G)
    b.noise([0, 2], S)
    return true
  },
  // 歩で突破口: 歩を突くと相手の駒にぶつかる。取られても取り返せる筋と、数で負ける筋がある
  tsuki(b) {
    const files = [b.rng.int(1, 7)]
    const f2 = b.rng.int(0, 8)
    if (Math.abs(f2 - files[0]) >= 2) files.push(f2)
    for (const c of files) {
      const gp = { row: b.rng.int(2, 3), col: c }
      const sp = { row: gp.row + 2, col: c }
      if (!b.free(gp) || !b.free(sp) || !b.free({ row: gp.row + 1, col: c })) return false
      b.put(b.rng.pick<PieceType>(['fu', 'fu', 'gin', 'kin']), G, gp)
      b.put('fu', S, sp)
      const hit = { row: gp.row + 1, col: c }
      const d = b.rng.pick<PieceType>(['gin', 'kin'])
      const ds = sourcesOf(d, G, hit, b.state())
      if (ds.length > 0 && b.rng.next() < 0.6) b.put(d, G, b.rng.pick(ds))
      const a = b.rng.pick<PieceType>(['gin', 'kin', 'kei', 'hi', 'kaku'])
      const as = sourcesOf(a, S, hit, b.state()).filter((p) => p.row >= hit.row)
      if (as.length > 0) b.put(a, S, b.rng.pick(as))
    }
    b.noise([1, 2], G)
    b.noise([0, 2], S)
    if (b.rng.next() < 0.5) b.hand.fu = 1
    return true
  },
  // 守りの駒を足す: 自分の駒 X が、同じか高い相手の駒にねらわれていて、守りがない。逃げ道は少ない
  mamoru(b) {
    const x = b.center([3, 6], [1, 7])
    if (!x) return false
    const xt = b.rng.pick<PieceType>(['gin', 'kin', 'kei', 'fu'])
    b.put(xt, S, x)
    const yt = b.rng.pick<PieceType>(['kin', 'gin', 'kaku', 'hi'])
    if (VALUE[yt] < VALUE[xt]) return false
    const ys = sourcesOf(yt, G, x, b.state())
    if (ys.length === 0) return false
    b.put(yt, G, b.rng.pick(ys))
    const h = b.rng.pick<PieceType>(['gin', 'kin', 'kei'])
    const hs = sourcesOf(h, S, x, b.state())
    if (hs.length === 0) return false
    const via = b.rng.pick(hs)
    const from = sourcesOf(h, S, via, b.state()).filter((p) => !hits(b.state(), p, x))
    if (from.length === 0) return false
    b.put(h, S, b.rng.pick(from))
    b.noise([1, 3], G)
    b.noise([1, 2], S)
    return true
  },
  // 角の打ち込み: 持ち駒の角を打つと、相手の駒2枚（金・銀・飛車）を同時にねらえるマスがある
  uchikomi(b) {
    const d = b.center([2, 6], [0, 8])
    if (!d) return false
    b.hand.kaku = 1
    const rays = sourcesOf('kaku', S, d, b.state()).filter(
      (p) => Math.abs(p.row - d.row) >= 1 && p.row <= 5,
    )
    const dirs = new Map<string, Position[]>()
    for (const p of rays) {
      const k = `${Math.sign(p.row - d.row)},${Math.sign(p.col - d.col)}`
      dirs.set(k, [...(dirs.get(k) ?? []), p])
    }
    const keys = [...dirs.keys()]
    if (keys.length < 2) return false
    const k1 = b.rng.pick(keys)
    const k2 = b.rng.pick(keys.filter((k) => k !== k1))
    const targets: Position[] = []
    for (const [i, k] of [k1, k2].entries()) {
      const p = b.rng.pick(dirs.get(k) as Position[])
      if (b.nearKing(p)) return false
      // 片方は飛車（飛車と金・銀の両取り）
      b.put(i === 0 ? 'hi' : b.rng.pick<PieceType>(['kin', 'gin', 'kin']), G, p)
      targets.push(p)
    }
    b.noise([1, 3], G)
    b.noise([1, 3], S)
    if (b.rng.next() < 0.5) b.hand.fu = 1
    const st = b.state()
    // 打つマスに相手の駒が利かず、ねらう2枚にも守りがない
    return guards(st, d, G).length === 0 && targets.every((p) => guards(st, p, G).length === 0)
  },
  // 王手飛車: 持ち駒の角を打つと、相手の玉に王手をしながら、飛車もねらえるマスがある
  outehisha(b) {
    // 相手は居玉（角の筋が玉まで通っている）。囲いの駒は置き直す
    b.placements = b.placements.filter((x) => x.owner !== G)
    const open = b.rng.pick([2, 6])
    b.put('ou', G, { row: 0, col: 4 })
    b.put('kin', G, { row: 0, col: 3 })
    b.put('kin', G, { row: b.rng.pick([0, 1]), col: 5 })
    if (b.rng.next() < 0.7) b.put('gin', G, { row: 0, col: 2 })
    if (b.rng.next() < 0.5) b.put('gin', G, { row: 0, col: 6 })
    for (let c = 0; c < 9; c++) {
      if (c === open) b.put('fu', G, { row: 3, col: c })
      else if (b.rng.next() < 0.8) b.put('fu', G, { row: 2, col: c })
    }
    const king = b.placements.find((x) => x.type === 'ou' && x.owner === G)
    if (!king) return false
    b.hand.kaku = 1
    const ds = sourcesOf('kaku', S, king.pos, b.state()).filter(
      (p) => Math.abs(p.row - king.pos.row) >= 2 && p.row <= 6,
    )
    if (ds.length === 0) return false
    const d = b.rng.pick(ds)
    const rays = sourcesOf('kaku', S, d, b.state()).filter(
      (p) =>
        Math.sign(p.row - d.row) !== Math.sign(king.pos.row - d.row) ||
        Math.sign(p.col - d.col) !== Math.sign(king.pos.col - d.col),
    )
    if (rays.length === 0) return false
    if (!b.put('hi', G, b.rng.pick(rays))) return false
    b.noise([1, 3], G)
    b.noise([1, 3], S)
    return guards(b.state(), d, G).length === 0
  },
  // 大駒を成りこむ: 飛車・角が相手の陣地に入れる（取られるマスと、取られないマス）
  nari(b) {
    const mt = b.rng.pick<PieceType>(['hi', 'kaku'])
    const p = b.center([3, 6], [1, 7])
    if (!p) return false
    b.put(mt, S, p)
    b.noise([2, 4], G, ['fu', 'gin', 'kin', 'kei', 'kyo'])
    b.noise([1, 2], S)
    if (b.rng.next() < 0.4) b.hand.fu = 1
    return true
  },
}

function samplePlaced(concept: Concept, rng: Rng): { sfen: string; st: BoardState } | null {
  const shape = SHAPES[concept]
  if (!shape) return null
  const { gote, sente } = castles(rng)
  const b = new Builder([...gote, ...sente], rng)
  if (!shape(b)) return null
  if (rng.next() < 0.5) {
    b.noise([2, 4], G)
    b.noise([1, 3], S)
  }
  if (hasDoublePawn(b.placements) || hasDeadPiece(b.placements)) return null
  let st: BoardState
  try {
    st = b.state()
  } catch {
    return null
  }
  if (isCheck(st.board, 'gote') || isCheck(st.board, 'sente')) return null
  if (overSet(st)) return null
  const sfen = toSfen(st)
  return { sfen, st: parseSfen(sfen) }
}

// =============================================================================
// 考え方の手か
// =============================================================================

/** 手 usi を指したあと、その駒が新しくねらう相手の駒（玉と歩を除く） */
export function newTargets(st: BoardState, usi: string): Position[] {
  const m = parseUsi(usi)
  const after = applyUsi(st, usi, 'sente')
  if (!after) return []
  const before = new Set(
    m.from ? reachOf(st, m.from).map((p) => `${p.row},${p.col}`) : ([] as string[]),
  )
  return reachOf(after, m.to).filter((p) => {
    const x = after.board[p.row][p.col]
    return (
      x?.owner === 'gote' && x.type !== 'fu' && x.type !== 'ou' && !before.has(`${p.row},${p.col}`)
    )
  })
}

interface Classify {
  ok: boolean
  decoys?: string[]
}

/** 3手の駒の損得（先手から見て） */
function lineGain(st: BoardState, line: string[]): number | null {
  let s = st
  let g = 0
  for (const [i, u] of line.entries()) {
    const who: Owner = i % 2 === 0 ? S : G
    const m = parseUsi(u)
    const t = s.board[m.to.row][m.to.col]
    if (t && t.owner !== who) g += (who === S ? 1 : -1) * VALUE[t.type]
    const n = applyUsi(s, u, who)
    if (!n) return null
    s = n
  }
  return g
}

function classify(
  concept: Concept,
  st: BoardState,
  line: string[],
  legal: string[],
  threat: BankEntry['threat'],
): Classify {
  const [m1, r, z] = line
  const a = parseUsi(m1)
  const mover = a.from ? st.board[a.from.row][a.from.col] : null
  const captured = st.board[a.to.row][a.to.col]
  const after1 = applyUsi(st, m1, 'sente')
  if (!after1) return { ok: false }
  const after2 = applyUsi(after1, r, 'gote')
  if (!after2) return { ok: false }
  const rz = parseUsi(r)
  const zz = parseUsi(z)
  const zCaptures = after2.board[zz.to.row][zz.to.col]?.owner === 'gote'
  const gain = lineGain(st, line)
  if (gain === null) return { ok: false }
  const check1 = isCheck(after1.board, 'gote')
  switch (concept) {
    case 'kazu': {
      if (!mover || captured?.owner !== 'gote' || gain <= 0) return { ok: false }
      if (!same(rz.to, a.to)) return { ok: false }
      // 利いている駒の数: 自分のほうが多い
      if (guards(st, a.to, S).length <= guards(st, a.to, G).length) return { ok: false }
      // 安い駒から取る（同じマスに利く高い駒で取る手がまぎれ）
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        if (!x.from || !same(x.to, a.to) || u === m1) return false
        const p = st.board[x.from.row][x.from.col]
        return !!p && VALUE[p.type] > VALUE[mover.type]
      })
      const other = legal.filter((u) => {
        const x = parseUsi(u)
        return !!x.from && !same(x.to, a.to) && st.board[x.to.row][x.to.col]?.owner === 'gote'
      })
      return { ok: dec.length + other.length > 0, decoys: [...dec, ...other] }
    }
    case 'tasu': {
      if (captured || a.drop || !mover || gain <= 0 || !zCaptures) return { ok: false }
      const t = zz.to
      const before = guards(st, t, S).length
      const afterN = guards(after1, t, S).length
      if (!(afterN > before)) return { ok: false }
      if (before > guards(st, t, G).length) return { ok: false }
      return { ok: true }
    }
    case 'tsuki': {
      if (!mover || mover.type !== 'fu' || !a.from || captured) return { ok: false }
      const front = st.board[a.to.row - 1]?.[a.to.col]
      if (front?.owner !== 'gote') return { ok: false }
      if (!same(rz.to, a.to) || !same(zz.to, a.to) || gain < 0) return { ok: false }
      // ほかの歩を突く手（まぎれ）
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        if (!x.from || u === m1) return false
        const p = st.board[x.from.row][x.from.col]
        return p?.type === 'fu' && st.board[x.to.row - 1]?.[x.to.col]?.owner === 'gote'
      })
      return { ok: true, decoys: dec }
    }
    case 'mamoru': {
      if (captured || !mover || !a.from || check1 || gain < 0) return { ok: false }
      if (!threat || !threat.move) return { ok: false }
      const tm = parseUsi(threat.move)
      const victim = st.board[tm.to.row][tm.to.col]
      if (victim?.owner !== 'sente' || victim.type === 'ou' || same(tm.to, a.from))
        return { ok: false }
      // 正解は、ねらわれた駒に利く（守りを足す）手
      if (!(guards(after1, tm.to, S).length > guards(st, tm.to, S).length)) return { ok: false }
      // まぎれ: ねらわれた駒を逃げる手
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        return !!x.from && same(x.from, tm.to)
      })
      return { ok: dec.length > 0, decoys: dec }
    }
    case 'nari': {
      if (!mover || !['hi', 'kaku'].includes(mover.type) || !a.promote) return { ok: false }
      if (!zCaptures || gain <= 0) return { ok: false }
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        return u !== m1 && x.promote && !!x.from && same(x.from, a.from as Position)
      })
      return { ok: dec.length > 0, decoys: dec }
    }
    case 'uchikomi': {
      if (a.drop !== 'kaku' && a.drop !== 'hi') return { ok: false }
      const ts = newTargets(st, m1).filter((p) => valueAt(st, p) >= 3)
      if (ts.length < 2 && !check1) return { ok: false }
      if (!zCaptures || gain <= 0) return { ok: false }
      if (!ts.some((p) => same(p, zz.to)) && !same(zz.to, a.to)) return { ok: false }
      return { ok: true }
    }
    case 'outehisha': {
      if (!check1 || !zCaptures) return { ok: false }
      const ts = newTargets(st, m1)
      const rook = ts.find((p) => ['hi', 'ryu'].includes(st.board[p.row][p.col]?.type ?? 'fu'))
      if (!rook || !same(zz.to, rook)) return { ok: false }
      return { ok: true }
    }
    case 'togame': {
      // 駒得の手（取る・両取り・成る）。受ける手は uke
      if (gain <= 0) return { ok: false }
      if (!captured && !zCaptures) return { ok: false }
      return { ok: true }
    }
    case 'uke':
    case 'hachi':
    case 'kakoi':
    case 'bogin': {
      // 居玉のまま戦う局面は使わない（「玉を囲ってから攻める」と合わせる）
      const king = findKing(st, S)
      if (concept !== 'hachi' && (!king || (king.row === 8 && king.col === 4))) return { ok: false }
      if (concept === 'bogin') {
        // 棒銀の問題: 右側（１〜３筋）の銀・飛車・歩・角の手
        const cols = [a.to.col, ...(a.from ? [a.from.col] : [])]
        const piece = a.drop ?? mover?.type
        return {
          ok:
            gain >= 0 &&
            cols.some((c) => c >= 6) &&
            ['gin', 'hi', 'fu', 'kaku', 'narigin', 'ryu'].includes(piece ?? ''),
        }
      }
      // 相手にねらい（先手がパスすると駒を取られる・成りこまれる）があって、正解はそれを受ける手
      if (!threat || threat.gain < 250) return { ok: false }
      if (captured && VALUE[captured.type] >= 3) return { ok: false }
      if (gain < 0) return { ok: false }
      if (concept === 'hachi') {
        const tm = parseUsi(threat.move)
        if (tm.to.col !== 1 && !(tm.from && tm.from.col === 1)) return { ok: false }
      }
      return { ok: true }
    }
  }
}

// =============================================================================
// やねうら王で読む
// =============================================================================

function searchLegalUsi(sfen: string, prefix: string[]): string[] {
  const pos = toPosition(parseSfenApp(sfen))
  for (const m of prefix) {
    const mv = searchLegal(pos).find((x) => toUsi(x) === m)
    if (mv === undefined) throw new Error(`合法でない手 ${m}`)
    pos.doMove(mv)
  }
  return searchLegal(pos).map((m) => toUsi(m))
}

const base = (u: string) => u.replace('+', '')

async function strictNode(
  eng: UsiEngine,
  sfen: string,
  prefix: string[],
  answer: string,
): Promise<{ answer: Candidate; other: Candidate | null; variant: number | null } | null> {
  const legal = searchLegalUsi(sfen, prefix)
  if (!legal.includes(answer)) return null
  const others = legal.filter((u) => base(u) !== base(answer))
  const [a] = await eng.search(sfen, prefix, { nodes: NODES, multipv: 1, searchmoves: [answer] })
  const [o] =
    others.length > 0
      ? await eng.search(sfen, prefix, { nodes: NODES, multipv: 1, searchmoves: others })
      : []
  let variant: number | null = null
  const v = answer.endsWith('+') ? answer.slice(0, -1) : `${answer}+`
  if (legal.includes(v)) {
    const [vr] = await eng.search(sfen, prefix, { nodes: NODES, multipv: 1, searchmoves: [v] })
    if (vr && a) variant = vr.score - a.score
  }
  if (!a) return null
  return { answer: a, other: o ?? null, variant }
}

/** 先手が1手パスしたときの、相手のねらい（相手のいちばんよい手と、ふつうの読みからの得） */
async function threatOf(
  eng: UsiEngine,
  sfen: string,
  prefix: string[],
  rootScore: number,
): Promise<BankEntry['threat']> {
  // prefix のあとの局面を作り、手番を相手にする
  let st = parseSfen(sfen)
  for (const [i, u] of prefix.entries()) {
    const n = applyUsi(st, u, i % 2 === 0 ? S : G)
    if (!n) return null
    st = n
  }
  if (isCheck(st.board, 'gote')) return null
  const s2 = toSfen({ ...st, turn: 'gote' })
  const flipped = s2.replace(/ b /, ' w ')
  try {
    const [t] = await eng.search(flipped, [], { nodes: SCREEN_NODES, multipv: 1 })
    if (!t) return null
    // 相手から見た点数 t.score と、ふつうの局面の相手から見た点数 -rootScore の差
    return { move: t.move, pv: t.pv.slice(0, 4), gain: t.score + rootScore }
  } catch {
    return null
  }
}

/** やねうら王で読む前の、軽いふるい（その考え方の手が、形の上でありうる局面だけ読む） */
function plausible(concept: Concept, st: BoardState, legal: string[]): boolean {
  const target = (u: string) => {
    const m = parseUsi(u)
    const t = st.board[m.to.row][m.to.col]
    return t?.owner === G ? m.to : null
  }
  switch (concept) {
    case 'kazu':
      return legal.some((u) => {
        const t = target(u)
        return (
          !!t && guards(st, t, S).length > guards(st, t, G).length && guards(st, t, G).length > 0
        )
      })
    case 'tasu':
      return legal.some((u) => {
        const t = target(u)
        return (
          !!t && guards(st, t, G).length > 0 && guards(st, t, S).length <= guards(st, t, G).length
        )
      })
    case 'nari':
      return legal.some((u) => {
        const m = parseUsi(u)
        const p = m.from ? st.board[m.from.row][m.from.col] : null
        return m.promote && !!p && (p.type === 'hi' || p.type === 'kaku')
      })
    case 'uchikomi':
      return (st.capturedPieces.sente.kaku ?? 0) + (st.capturedPieces.sente.hi ?? 0) > 0
    case 'togame':
      return legal.some((u) => !!target(u))
    case 'outehisha':
      return legal.some((m) => {
        const after = applyUsi(st, m, S)
        if (!after || !isCheck(after.board, G)) return false
        return newTargets(st, m).some((p) =>
          ['hi', 'ryu'].includes(st.board[p.row][p.col]?.type ?? ''),
        )
      })
    default:
      return true
  }
}

/** どこで落ちたかの数（MINE_DEBUG=1 のとき、ときどき出す） */
const STATS: Record<number, number> = {}
let statCalls = 0
function stat<T>(at: number, v: T): T {
  STATS[at] = (STATS[at] ?? 0) + 1
  if (process.env.MINE_DEBUG && ++statCalls % 50 === 0) console.error(JSON.stringify(STATS))
  return v
}

async function examine(
  eng: UsiEngine,
  concept: Concept,
  sfen: string,
  st: BoardState,
  moves?: string[],
): Promise<BankEntry | null> {
  if (!plausible(concept, st, searchLegalUsi(sfen, []))) return stat(1, null)
  const root = await eng.search(sfen, [], { nodes: SCREEN_NODES, multipv: 2 })
  if (root.length < 2) return stat(2, null)
  const [b1, b2] = root
  if (isMate(b1.score) || isMate(b2.score) || b1.score < -600 || b1.score > 2500)
    return stat(3, null)
  if (b1.score - b2.score < SCREEN_MARGIN) return stat(4, null)
  const m1 = b1.move
  const legal0 = searchLegalUsi(sfen, [])
  if (!legal0.includes(m1)) return stat(5, null)
  // 応手は、まず軽く読む（最後に NODES で読み直して、最善の応手か確かめる）
  const g = await eng.search(sfen, [m1], { nodes: SCREEN_NODES, multipv: 3 })
  if (g.length === 0 || isMate(g[0].score)) return stat(6, null)
  const r = g[0].move
  const p2 = await eng.search(sfen, [m1, r], { nodes: SCREEN_NODES, multipv: 2 })
  if (p2.length < 2) return stat(7, null)
  if (isMate(p2[0].score) || isMate(p2[1].score) || p2[0].score < -600) return stat(8, null)
  if (p2[0].score - p2[1].score < SCREEN_MARGIN) return stat(9, null)
  const z = p2[0].move
  const line = [m1, r, z]
  const needThreat = ['uke', 'hachi', 'kakoi', 'mamoru', 'bogin'].includes(concept)
  const threat = needThreat ? await threatOf(eng, sfen, [], b1.score) : null
  const c = classify(concept, st, line, legal0, threat)
  if (!c.ok) return stat(10, null)
  const ctx = buildContext(
    st.board.flatMap((row, ri) =>
      row.flatMap((x, ci) =>
        x ? [{ type: x.type, owner: x.owner, pos: { row: ri, col: ci } }] : [],
      ),
    ),
    parseUsi(m1).from ?? parseUsi(m1).to,
    st.capturedPieces.sente,
    st.capturedPieces.gote,
  )
  if (difficultyIssues(ctx, [[m1]], 'いちばんよい手を指すにゃ！').length > 0) return stat(11, null)

  const n0 = await strictNode(eng, sfen, [], m1)
  if (!n0 || n0.answer.move !== m1 || n0.answer.score < LOST) return stat(12, null)
  if (n0.other && n0.other.score > n0.answer.score - MARGIN) return stat(13, null)
  if (n0.variant !== null && n0.variant > -MARGIN) return stat(14, null)
  const n2 = await strictNode(eng, sfen, [m1, r], z)
  if (!n2 || n2.answer.move !== z || n2.answer.score < LOST) return stat(15, null)
  if (n2.other && n2.other.score > n2.answer.score - MARGIN) return stat(16, null)
  if (n2.variant !== null && n2.variant > -MARGIN) return stat(17, null)
  for (const [prefix, ans] of [
    [[], m1],
    [[m1, r], z],
  ] as const) {
    const top = await eng.search(sfen, [...prefix], { nodes: NODES, multipv: 8 })
    if (top[0]?.move !== ans) return stat(18, null)
    if (top[1] && top[1].score > top[0].score - MARGIN) return stat(19, null)
  }
  // 相手の応手が最善（いつもの点検は相手の応手の差も見る）
  const g2 = await eng.search(sfen, [m1], { nodes: NODES, multipv: 3 })
  if (g2[0]?.move !== r) return stat(20, null)

  const decoyMoves = (c.decoys ?? []).length > 0 ? (c.decoys as string[]) : tempting(st, legal0, m1)
  let decoy: BankEntry['decoy'] = null
  for (const d of decoyMoves.slice(0, 4)) {
    const [after] = await eng.search(sfen, [d], { nodes: NODES, multipv: 1 })
    if (!after) continue
    const sc = -after.score
    if (sc > n0.answer.score - MARGIN) continue
    if (!decoy || sc < decoy.score) decoy = { move: d, pv: after.pv.slice(0, 4), score: sc }
  }
  if (!decoy) return stat(21, null)
  const threat2 = needThreat ? await threatOf(eng, sfen, [m1, r], p2[0].score) : null
  return {
    concept,
    sfen,
    line,
    answer: n0.answer.score,
    other: n0.other ? { move: n0.other.move, score: n0.other.score } : null,
    answer2: n2.answer.score,
    other2: n2.other ? { move: n2.other.move, score: n2.other.score } : null,
    reply: { move: r, score: g[0].score, second: g[1] ? g[1].score : null },
    pv: b1.pv.slice(0, 6),
    decoy,
    ...(needThreat && { threat, threat2 }),
    ...(moves && { moves }),
    nodes: NODES,
  }
}

function tempting(st: BoardState, legal: string[], answer: string): string[] {
  const scored: { u: string; v: number }[] = []
  for (const u of legal) {
    if (base(u) === base(answer)) continue
    const m = parseUsi(u)
    const t = st.board[m.to.row][m.to.col]
    const after = applyUsi(st, u, 'sente')
    const check = after ? isCheck(after.board, 'gote') : false
    if (t?.owner === 'gote') scored.push({ u, v: VALUE[t.type] + (check ? 0.5 : 0) })
    else if (check) scored.push({ u, v: 0.5 })
  }
  return scored.sort((a, b) => b.v - a.v).map((x) => x.u)
}

// =============================================================================
// 初形から指した序盤の局面
// =============================================================================

/** 先手の作戦（順に、指せる手を指す。指せない手は飛ばす） */
const PLANS: Record<string, string[][]> = {
  // 棒銀と舟囲い（▲６八玉 ▲７八玉 ▲５八金 を先に。居玉で攻めない）
  bogin: [
    ['2g2f'],
    ['6i7h'],
    ['2f2e'],
    ['5i6h'],
    ['6h7h'],
    ['4i5h'],
    ['3i3h'],
    ['3h2g'],
    ['2g2f'],
    ['2f1e'],
    ['2e2d'],
  ],
  // 居飛車（角道を開ける）と舟囲い
  ibisha: [['7g7f'], ['2g2f'], ['2f2e'], ['6i7h'], ['5i6h'], ['6h7h'], ['4i5h'], ['3i4h']],
  // 四間飛車と美濃囲い
  shiken: [
    ['7g7f'],
    ['6g6f'],
    ['2h6h'],
    ['5i4h'],
    ['4h3h'],
    ['3h2h'],
    ['3i3h'],
    ['4i5h'],
    ['1g1f'],
    ['9g9f'],
  ],
  // 角交換（▲７六歩 △３四歩 ▲２二角成）のあと、居飛車で舟囲い。角の打ち込み・王手飛車が出やすい
  kakukoukan: [['7g7f'], ['8h2b+'], ['2g2f'], ['2f2e'], ['6i7h'], ['5i6h'], ['6h7h'], ['3i4h']],
  // 相掛かり（飛車先の歩を伸ばし合う）と中住まい寄り
  aigakari: [
    ['2g2f'],
    ['2f2e'],
    ['6i7h'],
    ['3i3h'],
    ['9g9f'],
    ['5i5h'],
    ['3g3f'],
    ['3h3g'],
    ['4i4h'],
  ],
  // 角換わり（角道を止めずに組み、相手が角を換えてきたら取り返す）と腰掛け銀寄り
  kakugawari: [
    ['7g7f'],
    ['2g2f'],
    ['6i7h'],
    ['2f2e'],
    ['3i3h'],
    ['7i6h'],
    ['4g4f'],
    ['5i6h'],
    ['6h7i'],
  ],
  // 中飛車と美濃囲い
  nakabisha: [['7g7f'], ['5g5f'], ['2h5h'], ['5i4h'], ['4h3h'], ['3h2h'], ['3i3h'], ['6i5i']],
  // 三間飛車と美濃囲い
  sanken: [['7g7f'], ['6g6f'], ['2h7h'], ['5i4h'], ['4h3h'], ['3h2h'], ['3i3h'], ['4i5h']],
}

/** 序盤の局面の作り方（concept ごとに、先手の作戦と、相手の指し方） */
interface OpeningKind {
  plans: string[]
  /** 相手のはじめの手（順に） */
  goteStart: string[][]
  /** 相手が、すきのある手を指す割合 */
  mistake: number
  /** 先手の番で問題を探し始める手数（先手の手で数える） */
  from: number
  to: number
  /** 先手が作戦の手でなく、やねうら王の自然な手を指す割合 */
  natural: number
  /** 先手が、少し悪い手（最善より250点まで悪い手）を指す割合。相手にねらいができやすい */
  sloppy?: number
}

const OPENINGS: Partial<Record<Concept, OpeningKind>> = {
  uchikomi: {
    plans: ['kakukoukan', 'kakukoukan', 'ibisha', 'kakugawari'],
    goteStart: [['3c3d'], ['8c8d']],
    mistake: 0.5,
    from: 2,
    to: 14,
    natural: 0.4,
  },
  outehisha: {
    plans: ['kakukoukan', 'ibisha', 'shiken', 'sanken', 'kakugawari', 'aigakari', 'nakabisha'],
    goteStart: [['3c3d'], ['8c8d'], ['8d8e']],
    mistake: 0.6,
    from: 2,
    to: 12,
    natural: 0.4,
  },
  togame: {
    plans: ['ibisha', 'shiken', 'sanken', 'bogin', 'aigakari', 'kakugawari', 'nakabisha'],
    goteStart: [
      ['3c3d', '8c8d'],
      ['8b4b', '8b3b', '8c8d', '4c4d', '7c7d'],
    ],
    mistake: 0.6,
    from: 3,
    to: 16,
    natural: 0.3,
  },
  uke: {
    plans: ['ibisha', 'shiken', 'sanken', 'bogin', 'aigakari', 'kakugawari', 'nakabisha'],
    goteStart: [
      ['3c3d', '8c8d'],
      ['8b4b', '8c8d', '8d8e', '7c7d'],
    ],
    mistake: 0.05,
    from: 4,
    to: 18,
    natural: 0.3,
    sloppy: 0.35,
  },
  hachi: {
    plans: ['ibisha', 'bogin', 'shiken', 'aigakari', 'kakugawari'],
    goteStart: [['8c8d'], ['8d8e'], ['3c3d', '7a7b']],
    mistake: 0.1,
    from: 2,
    to: 12,
    natural: 0.15,
  },
  bogin: {
    plans: ['bogin'],
    goteStart: [['8c8d'], ['4a3b'], ['7a7b']],
    mistake: 0.25,
    from: 7,
    to: 18,
    natural: 0.05,
  },
  kakoi: {
    plans: ['shiken', 'sanken', 'ibisha', 'nakabisha', 'kakugawari'],
    goteStart: [['3c3d', '8c8d']],
    mistake: 0.1,
    from: 3,
    to: 12,
    natural: 0.1,
  },
}

async function naturalMove(
  eng: UsiEngine,
  moves: string[],
  rng: Rng,
  spread: number,
): Promise<string | null> {
  const c = await eng.search(START, moves, { nodes: 30_000, multipv: 5 })
  if (c.length === 0) return null
  const best = c[0].score
  const ok = c.filter((x) => x.score >= best - spread)
  return rng.pick(ok).move
}

async function mistakeMove(eng: UsiEngine, moves: string[], rng: Rng): Promise<string | null> {
  const c = await eng.search(START, moves, { nodes: 60_000, multipv: 12 })
  if (c.length === 0) return null
  const best = c[0].score
  const bad = c.filter((x) => x.score <= best - 200 && x.score >= best - 900)
  return bad.length > 0 ? rng.pick(bad).move : null
}

function stateAfter(moves: string[]): BoardState | null {
  let st = parseSfen(START)
  for (const [i, u] of moves.entries()) {
    const n = applyUsi(st, u, i % 2 === 0 ? S : G)
    if (!n) return null
    st = n
  }
  return st
}

/**
 * 王手飛車・打ち込みは、ふつうに指すとめったに出ないので、相手（後手）のまちがいの手を、
 * そのあと先手にその形（王手をしながら飛車をねらう手・角か飛車を打って2つの駒をねらう手）ができる手から選ぶ。
 * 形ができても、正解になるかはやねうら王で確かめる（examine）
 */
function trapMoves(concept: Concept, moves: string[]): string[] {
  const st = stateAfter(moves)
  if (!st) return []
  const gote = searchLegalUsi(toSfen({ ...st, turn: G }), [])
  return gote.filter((g) => {
    const s2 = applyUsi(st, g, G)
    if (!s2 || isCheck(s2.board, S)) return false
    const sente = searchLegalUsi(toSfen({ ...s2, turn: S }), [])
    return sente.some((m) => {
      if (concept === 'uchikomi') {
        const d = parseUsi(m).drop
        if (d !== 'kaku' && d !== 'hi') return false
        return newTargets(s2, m).filter((p) => valueAt(s2, p) >= 3).length >= 2
      }
      const after = applyUsi(s2, m, S)
      if (!after || !isCheck(after.board, G)) return false
      return newTargets(s2, m).some((p) =>
        ['hi', 'ryu'].includes(s2.board[p.row][p.col]?.type ?? ''),
      )
    })
  })
}

/** 1局の序盤を指しながら、先手の番ごとに問題になるかを読む */
async function playOpening(
  eng: UsiEngine,
  concept: Concept,
  rng: Rng,
  seen: Set<string>,
  onFound: (e: BankEntry) => boolean,
): Promise<void> {
  const k = OPENINGS[concept] as OpeningKind
  const plan = PLANS[rng.pick(k.plans)].map((x) => x[0])
  const goteStart = [...k.goteStart.map((x) => rng.pick(x))]
  const moves: string[] = []
  let planAt = 0
  for (let ply = 0; ply < 44; ply++) {
    const st = stateAfter(moves)
    if (!st) return
    const senteTurn = ply % 2 === 0
    if (senteTurn) {
      const n = ply / 2
      if (n >= k.from && n <= k.to) {
        const sfen = toSfen({ ...st, turn: 'sente' })
        if (!seen.has(sfen) && !isCheck(st.board, 'sente')) {
          seen.add(sfen)
          const e = await examine(eng, concept, sfen, parseSfen(sfen), [...moves])
          if (e && !onFound(e)) return
          if (e) return
        }
      }
      if (n > k.to) return
      // 作戦の手（指せなければ次へ）
      let mv: string | null = null
      if (rng.next() >= k.natural) {
        while (planAt < plan.length) {
          const cand = plan[planAt++]
          if (applyUsi(st, cand, S)) {
            mv = cand
            break
          }
        }
      }
      mv ??= await naturalMove(eng, moves, rng, rng.next() < (k.sloppy ?? 0) ? 250 : 60)
      if (!mv) return
      moves.push(mv)
    } else {
      let mv: string | null = null
      if (goteStart.length > 0) {
        const cand = goteStart.shift() as string
        if (applyUsi(st, cand, G)) mv = cand
      }
      if (
        !mv &&
        ply >= 5 &&
        (concept === 'outehisha' || concept === 'uchikomi') &&
        rng.next() < 0.5
      ) {
        const traps = trapMoves(concept, moves)
        if (traps.length > 0) mv = rng.pick(traps)
      }
      if (!mv && ply >= 5 && rng.next() < k.mistake) mv = await mistakeMove(eng, moves, rng)
      mv ??= await naturalMove(eng, moves, rng, 80)
      if (!mv) return
      moves.push(mv)
    }
  }
}

// =============================================================================
// 掘る
// =============================================================================

let bankPath = BANK_PATH
/** 駒を置く作り方と序盤から指す作り方の両方がある考え方で、どちらを使うか */
let mode: 'placed' | 'opening' = 'placed'

export function loadBank(): BankEntry[] {
  return existsSync(bankPath) ? (JSON.parse(readFileSync(bankPath, 'utf8')) as BankEntry[]) : []
}

function saveBank(bank: BankEntry[]) {
  const sorted = [...bank].sort((a, b) =>
    a.concept === b.concept ? a.sfen.localeCompare(b.sfen) : a.concept.localeCompare(b.concept),
  )
  writeFileSync(bankPath, `${JSON.stringify(sorted, null, 1)}\n`)
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== '--'),
    options: {
      concept: { type: 'string' },
      count: { type: 'string', default: '10' },
      jobs: { type: 'string', default: '2' },
      seed: { type: 'string', default: '1' },
      tries: { type: 'string', default: '4000' },
      bank: { type: 'string' },
      mode: { type: 'string', default: 'placed' },
    },
  })
  mode = values.mode as 'placed' | 'opening'
  if (values.bank) bankPath = values.bank
  const missing = engineMissing()
  if (missing) {
    console.log(`やねうら王がないので掘れない（${missing}）`)
    return
  }
  const concepts = (values.concept ?? '').split(',') as Concept[]
  for (const c of concepts) if (!CONCEPTS.includes(c)) throw new Error(`知らない考え方: ${c}`)
  const bank = loadBank()
  const seen = new Set(bank.map((e) => e.sfen))
  const want = Number(values.count)
  const tries = Number(values.tries)
  for (const concept of concepts) {
    const have = () => bank.filter((e) => e.concept === concept).length
    if (have() >= want) continue
    const rng = createRng(Number(values.seed) * 7919 + CONCEPTS.indexOf(concept) * 104729 + have())
    let tried = 0
    const t0 = Date.now()
    const add = (e: BankEntry) => {
      if (have() >= want || bank.some((x) => x.sfen === e.sfen)) return false
      bank.push(e)
      saveBank(bank)
      console.error(
        `${concept}: ${have()}/${want}（${tried} 回・${((Date.now() - t0) / 1000).toFixed(0)} 秒） ${e.sfen} ${e.line.join(' ')} ${e.answer}/${e.other?.score}`,
      )
      return true
    }
    const worker = async () => {
      const eng = new UsiEngine()
      await eng.init()
      while (have() < want && tried < tries) {
        tried++
        try {
          if (OPENINGS[concept] && (!SHAPES[concept] || mode === 'opening')) {
            await playOpening(eng, concept, rng, seen, add)
          } else {
            const s = samplePlaced(concept, rng)
            if (!s || seen.has(s.sfen)) continue
            seen.add(s.sfen)
            const e = await examine(eng, concept, s.sfen, s.st)
            if (e) add(e)
          }
        } catch (err) {
          if (eng.dead) throw err
        }
      }
      await eng.quit()
    }
    await Promise.all(Array.from({ length: Number(values.jobs) }, worker))
    console.error(
      `${concept}: ${have()}/${want}（${tried} 回、${((Date.now() - t0) / 1000).toFixed(0)} 秒）`,
    )
  }
  saveBank(bank)
}

if (process.argv[1]?.endsWith('jobanMine.ts'))
  main().catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
