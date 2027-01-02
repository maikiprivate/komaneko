/**
 * 第5章「中盤の戦い方」の応用・実戦の局面を、やねうら王で掘る（問題作りは patterns/chubanBank.json を読む）
 *
 * 使い方（packages/admin で）:
 *   npx tsx scripts/lesson-autogen/chubanMine.ts --concept junban --count 10 --jobs 2
 *   npx tsx scripts/lesson-autogen/chubanMine.ts --all --count 10
 *
 * 1つの局面の作り方:
 *   1. 両方の玉を、遠い隅に金・銀・歩で守って置く（相手は上の隅、自分は反対の下の隅）
 *   2. 考え方（concept）ごとの形（取る順番・持ち駒で両取り・叩きの歩 など）と、まぎれの駒を盤のまん中に置く
 *   3. やねうら王で読み、いちばんよい手がその考え方の手で、ほかのどの手より十分よいものだけを残す
 *      （手順は ▲正解 △相手の最善 ▲次の正解 の3手。3手目も、ほかのどの手より十分よい）
 *   4. 残った局面を、厳しい点検（content-audit/yaneuraou/strict.ts）・いつもの点検（audit.ts）と同じ読み方で
 *      3,000,000局面ずつ読み直し、基準（正解が150点以上よい・正解で負けない・相手の応手が最善・成/不成の別解なし）に
 *      余裕をもって（200点）通るものだけを chubanBank.json に書く
 * 読んだ結果は chubanBank.json にだけ書く（evasion.json・strict.json などのほかの作業のキャッシュにはさわらない）。
 * 掘るのはやねうら王のある Mac だけ。問題作りは chubanBank.json を読むだけなので、やねうら王がなくても同じ問題ができる。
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
} from './patterns/chubanBank'
import { overSet } from './patterns/winningPatterns'
import { type Rng, createRng } from './rng'

const NODES = 3_000_000
const SCREEN_NODES = 300_000
/** 掘るときの差（点検の 150点に余裕をもたせる） */
const MARGIN = 200
const SCREEN_MARGIN = 250
const LOST = -1500

type Owner = 'sente' | 'gote'
const S: Owner = 'sente'
const G: Owner = 'gote'
const pl = (type: PieceType, owner: Owner, row: number, col: number): Placement => ({
  type,
  owner,
  pos: { row, col },
})

// =============================================================================
// 玉の囲い（相手は右上か左上の隅。自分はその反対の隅に、180度回した形）
// =============================================================================

/** 相手の玉の囲い（右上の隅。[種類, 段(0 = 一), 筋の列(8 = １筋)]） */
const GOTE_CASTLES: [PieceType, number, number][][] = [
  // 玉２二・金３二・銀３三・歩１三・２三・３四
  [
    ['ou', 1, 7],
    ['kin', 1, 6],
    ['gin', 2, 6],
    ['fu', 2, 8],
    ['fu', 2, 7],
    ['fu', 3, 6],
  ],
  // 玉１二・金２二・銀２三・歩１三・２四
  [
    ['ou', 1, 8],
    ['kin', 1, 7],
    ['gin', 2, 7],
    ['fu', 2, 8],
    ['fu', 3, 7],
  ],
  // 玉２二・銀３二・金４三・歩１三・２三・３三
  [
    ['ou', 1, 7],
    ['gin', 1, 6],
    ['kin', 2, 5],
    ['fu', 2, 8],
    ['fu', 2, 7],
    ['fu', 2, 6],
  ],
  // 玉２一・金３二・銀２二・歩１三・２三
  [
    ['ou', 0, 7],
    ['kin', 1, 6],
    ['gin', 1, 7],
    ['fu', 2, 8],
    ['fu', 2, 7],
  ],
]

/** 自分の玉の囲い（下の隅。相手の囲いを180度回したもの。金・銀の数は変えてよい） */
function castles(rng: Rng): { gote: Placement[]; sente: Placement[]; right: boolean } {
  const right = rng.next() < 0.6
  const g = rng.pick(GOTE_CASTLES)
  const s = rng.pick(GOTE_CASTLES)
  const mir = (c: number) => (right ? c : 8 - c)
  const gote = g.map(([t, r, c]) => pl(t, G, r, mir(c)))
  // 自分は反対の隅（相手が右上なら、自分は左下）
  const sente = s.map(([t, r, c]) => pl(t, S, 8 - r, 8 - mir(c)))
  return { gote, sente, right }
}

// =============================================================================
// 盤のユーティリティ
// =============================================================================

class Builder {
  placements: Placement[]
  hand: CapturedPieces = {}
  constructor(
    base: Placement[],
    readonly rng: Rng,
    readonly right: boolean,
  ) {
    this.placements = [...base]
  }
  at(p: Position) {
    return this.placements.find((x) => x.pos.row === p.row && x.pos.col === p.col)
  }
  free(p: Position) {
    return inBoard(p) && !this.at(p)
  }
  put(type: PieceType, owner: Owner, p: Position): boolean {
    if (!this.free(p)) return false
    this.placements.push({ type, owner, pos: { ...p } })
    return true
  }
  /** 盤のまん中（玉から離れた所）の空いたマス */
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
  /** まぎれ・にぎやかしの駒を足す */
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

/** p の駒が動ける（取れる）マス */
function reachOf(state: BoardState, p: Position): Position[] {
  const piece = state.board[p.row][p.col]
  if (!piece) return []
  return getPossibleMoves(state.board, p, piece)
}

/** p の駒が t に利いているか */
function hits(state: BoardState, p: Position, t: Position): boolean {
  return reachOf(state, p).some((x) => x.row === t.row && x.col === t.col)
}

/** owner の駒で t に利いているもの（t の駒そのものは除く。t に相手の駒を仮に置いて数える） */
function guards(state: BoardState, t: Position, owner: Owner): Position[] {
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

/** t の type の駒（owner）に利く所に置けるマス（t から逆向きに動いたマス） */
function sourcesOf(type: PieceType, owner: Owner, t: Position, state: BoardState): Position[] {
  const other: Owner = owner === 'sente' ? 'gote' : 'sente'
  return getPossibleMoves(state.board, t, { type, owner: other }).filter(
    (p) => !state.board[p.row][p.col],
  )
}

// =============================================================================
// 考え方ごとの形
// =============================================================================

const HI_VALUE: PieceType[] = ['kin', 'gin', 'kaku', 'hi']

type Shape = (b: Builder) => boolean

const SHAPES: Record<Concept, Shape> = {
  // 取る順番: 相手の駒 T に、自分の安い駒 A と高い駒 B が利き、T には相手の守りが1つ
  junban(b) {
    const t = b.center([2, 4], [1, 7])
    if (!t) return false
    const tt = b.rng.pick<PieceType>(['kin', 'gin', 'kaku', 'hi', 'kei'])
    b.put(tt, G, t)
    const st = b.state()
    const d = b.rng.pick<PieceType>(['fu', 'gin', 'kin', 'kei'])
    const ds = sourcesOf(d, G, t, st).filter((p) => !(d === 'fu' && p.row > t.row))
    if (ds.length === 0) return false
    b.put(d, G, b.rng.pick(ds))
    const a = b.rng.pick<PieceType>(['fu', 'gin', 'kei', 'kin'])
    const as = sourcesOf(a, S, t, b.state())
    if (as.length === 0) return false
    b.put(a, S, b.rng.pick(as))
    const bt = b.rng.pick<PieceType>(['kaku', 'hi'])
    const bs = sourcesOf(bt, S, t, b.state()).filter(
      (p) => Math.abs(p.row - t.row) + Math.abs(p.col - t.col) >= 2,
    )
    if (bs.length === 0) return false
    b.put(bt, S, b.rng.pick(bs))
    b.noise([1, 3], G)
    b.noise([0, 2], S)
    return true
  },
  // 守りがあっても本物の狙い: 自分の高い駒 X を、相手の安い駒 Y がねらう。X には守りがある。タダに見える駒もある
  honmono(b) {
    const x = b.center([3, 6], [1, 7])
    if (!x) return false
    const xt = b.rng.pick<PieceType>(['kin', 'gin', 'kaku', 'hi'])
    b.put(xt, S, x)
    const yt = b.rng.pick<PieceType>(
      xt === 'gin'
        ? ['fu', 'kei']
        : xt === 'kin'
          ? ['fu', 'kei', 'gin']
          : ['fu', 'kei', 'gin', 'kin'],
    )
    const ys = sourcesOf(yt, G, x, b.state()).filter((p) => !(yt === 'fu' && p.row > x.row))
    if (ys.length === 0) return false
    b.put(yt, G, b.rng.pick(ys))
    const dt = b.rng.pick<PieceType>(['kin', 'gin', 'fu'])
    const dsq = sourcesOf(dt, S, x, b.state())
    if (dsq.length === 0) return false
    b.put(dt, S, b.rng.pick(dsq))
    // タダに見える相手の駒
    const f = b.center([2, 5], [0, 8])
    if (f) b.put(b.rng.pick<PieceType>(['gin', 'kei', 'kin', 'kyo']), G, f)
    b.noise([1, 2], G)
    b.noise([1, 2], S)
    return true
  },
  // 持ち駒で両取り: 持ち駒を打つと、相手の駒2つに利く
  uchiFork(b) {
    const h = b.rng.pick<PieceType>(['kei', 'gin', 'kin', 'kaku', 'hi'])
    const d = b.center([2, 5], [1, 7])
    if (!d) return false
    const reach = getPossibleMoves(b.state().board, d, { type: h, owner: S }).filter((p) =>
      b.free(p),
    )
    if (reach.length < 2) return false
    const t1 = b.rng.pick(reach)
    const t2 = b.rng.pick(reach.filter((p) => p.row !== t1.row || p.col !== t1.col))
    if (!t2) return false
    b.put(b.rng.pick(HI_VALUE.concat(['kei', 'kyo'])), G, t1)
    b.put(b.rng.pick(HI_VALUE), G, t2)
    b.hand[h] = 1
    if (b.rng.next() < 0.4) b.hand.fu = 1
    b.noise([1, 3], G)
    b.noise([1, 2], S)
    return true
  },
  // と金を作る: 4段目の歩が、3段目に進んで成る（取る・ねらう）
  tokin(b) {
    const c = b.rng.int(1, 7)
    const from = { row: 3, col: c }
    if (!b.free(from) || !b.free({ row: 2, col: c })) return false
    b.put('fu', S, from)
    if (b.rng.next() < 0.5)
      b.put(b.rng.pick<PieceType>(['gin', 'kin', 'kei']), G, { row: 2, col: c })
    // と金がねらう相手の駒
    const t = { row: 1, col: c + b.rng.pick([-1, 0, 1]) }
    b.put(b.rng.pick<PieceType>(['kin', 'gin', 'kaku', 'hi', 'kei']), G, t)
    b.noise([1, 3], G)
    b.noise([1, 2], S)
    if (b.rng.next() < 0.4) b.hand.fu = 1
    return true
  },
  // 叩きの歩: 相手の駒の頭に歩を打つ
  tataki(b) {
    const t = b.center([1, 4], [1, 7])
    if (!t) return false
    b.put(b.rng.pick<PieceType>(['kin', 'gin', 'kaku', 'hi', 'kei']), G, t)
    const drop = { row: t.row + 1, col: t.col }
    if (!b.free(drop)) return false
    // 歩を取ると、取った駒をねらえる自分の駒
    const ht = b.rng.pick<PieceType>(['gin', 'kin', 'kaku', 'hi', 'kei'])
    const hs = sourcesOf(ht, S, drop, b.state())
    if (hs.length === 0) return false
    b.put(ht, S, b.rng.pick(hs))
    b.hand.fu = 1
    if (b.rng.next() < 0.3) b.hand[b.rng.pick<PieceType>(['gin', 'kin', 'kei'])] = 1
    b.noise([1, 3], G)
    b.noise([0, 2], S, ['gin', 'kin', 'kei', 'kyo'])
    return true
  },
  // 垂れ歩: 4段目に歩を打って、次に成る
  tare(b) {
    const c = b.rng.int(1, 7)
    const drop = { row: 3, col: c }
    if (!b.free(drop) || !b.free({ row: 2, col: c })) return false
    const t = { row: 1, col: c + b.rng.pick([-1, 0, 1]) }
    b.put(b.rng.pick<PieceType>(['kin', 'gin', 'kei', 'kyo']), G, t)
    b.hand.fu = 1
    if (b.rng.next() < 0.3) b.hand[b.rng.pick<PieceType>(['gin', 'kin'])] = 1
    b.noise([1, 3], G)
    b.noise([1, 2], S, ['gin', 'kin', 'kei', 'kyo'])
    return true
  },
  // 突き捨て・歩交換: 歩を突いて取らせ、飛車（角）で取り返して前に出る
  tsukisute(b) {
    const c = b.rng.int(1, 7)
    const from = { row: 4, col: c }
    const mid = { row: 3, col: c }
    const gp = { row: 2, col: c }
    if (!b.free(from) || !b.free(mid) || !b.free(gp)) return false
    b.put('fu', S, from)
    b.put('fu', G, gp)
    const rr = b.rng.int(6, 7)
    for (let r = 5; r < rr; r++) if (!b.free({ row: r, col: c })) return false
    b.put('hi', S, { row: rr, col: c })
    b.noise([2, 4], G)
    b.noise([1, 2], S)
    if (b.rng.next() < 0.5) b.hand.fu = 1
    return true
  },
  // 成りこみ: 飛車・角を相手の陣地に入れて成る（取られない所・取られても得な所）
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
  // 見せかけの狙い: 自分の駒 X を、相手の同じか高い駒 Y がねらうが、X には守りがある。タダの駒を取る
  mise(b) {
    const x = b.center([3, 6], [1, 7])
    if (!x) return false
    const xt = b.rng.pick<PieceType>(['gin', 'kin', 'kei'])
    b.put(xt, S, x)
    const yt = b.rng.pick<PieceType>(
      xt === 'kin' ? ['kin', 'kaku', 'hi'] : ['kin', 'gin', 'kaku', 'hi'],
    )
    const ys = sourcesOf(yt, G, x, b.state())
    if (ys.length === 0) return false
    b.put(yt, G, b.rng.pick(ys))
    const dt = b.rng.pick<PieceType>(['kin', 'gin', 'fu'])
    const dsq = sourcesOf(dt, S, x, b.state())
    if (dsq.length === 0) return false
    b.put(dt, S, b.rng.pick(dsq))
    const f = b.center([2, 5], [0, 8])
    if (!f) return false
    b.put(b.rng.pick<PieceType>(['gin', 'kei', 'kin', 'kaku']), G, f)
    b.noise([1, 2], G)
    b.noise([1, 2], S)
    return true
  },
  // 盤の駒で両取り: 動かすと相手の駒2つに利く
  ryoutori(b) {
    const pt = b.rng.pick<PieceType>(['kei', 'gin', 'kin', 'kaku', 'hi'])
    const d = b.center([2, 5], [1, 7])
    if (!d) return false
    const reach = getPossibleMoves(b.state().board, d, { type: pt, owner: S }).filter((p) =>
      b.free(p),
    )
    if (reach.length < 2) return false
    const t1 = b.rng.pick(reach)
    const t2 = b.rng.pick(reach.filter((p) => p.row !== t1.row || p.col !== t1.col))
    if (!t2) return false
    b.put(b.rng.pick(HI_VALUE.concat(['kei', 'kyo'])), G, t1)
    b.put(b.rng.pick(HI_VALUE), G, t2)
    const from = sourcesOf(pt, S, d, b.state())
    if (from.length === 0) return false
    b.put(pt, S, b.rng.pick(from))
    b.noise([1, 3], G)
    b.noise([0, 2], S)
    return true
  },
}

// =============================================================================
// 考え方の手か（やねうら王のいちばんよい手が、その考え方の手になっているか）
// =============================================================================

const valueAt = (st: BoardState, p: Position) => {
  const x = st.board[p.row][p.col]
  return x ? VALUE[x.type] : 0
}

/** 手 usi を指したあと、その駒が新しくねらう相手の駒（玉を除く。歩も除く） */
function newTargets(st: BoardState, usi: string): Position[] {
  const m = parseUsi(usi)
  const after = applyUsi(st, usi, 'sente')
  if (!after) return []
  const before = new Set(
    m.from ? reachOf(st, m.from).map((p) => `${p.row},${p.col}`) : ([] as string[]),
  )
  return reachOf(after, m.to).filter((p) => {
    const x = after.board[p.row][p.col]
    return x?.owner === 'gote' && x.type !== 'fu' && !before.has(`${p.row},${p.col}`)
  })
}

interface Classify {
  ok: boolean
  /** まぎれの手（考え方に合う、見た目がよいが悪い手） */
  decoys?: string[]
}

function classify(concept: Concept, st: BoardState, line: string[], legal: string[]): Classify {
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
  const zCaptures = !!after2.board[zz.to.row][zz.to.col]
  const same = (p: Position, q: Position) => p.row === q.row && p.col === q.col
  // 3手の駒の損得（先手から見て）。解説の筋書き（得をする・損をしない）と合わない手順は使わない
  const rTaken = after1.board[rz.to.row][rz.to.col]
  const zTaken = after2.board[zz.to.row][zz.to.col]
  const gain =
    (captured?.owner === 'gote' ? VALUE[captured.type] : 0) -
    (rTaken?.owner === 'sente' ? VALUE[rTaken.type] : 0) +
    (zTaken?.owner === 'gote' ? VALUE[zTaken.type] : 0)
  const fleeOk = !same(rz.to, a.to)
  if (
    concept === 'honmono'
      ? !fleeOk || gain < 0
      : concept === 'tsukisute' || concept === 'tare'
        ? gain < 0
        : gain <= 0
  )
    return { ok: false }
  switch (concept) {
    case 'junban': {
      if (!mover || captured?.owner !== 'gote') return { ok: false }
      if (!same(rz.to, a.to) || !same(zz.to, a.to)) return { ok: false }
      // もっと高い駒でも同じ駒が取れる（まぎれ）
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        if (!x.from || !same(x.to, a.to) || u === m1) return false
        const p = st.board[x.from.row][x.from.col]
        return !!p && VALUE[p.type] > VALUE[mover.type]
      })
      return { ok: dec.length > 0, decoys: dec }
    }
    case 'honmono': {
      // ねらわれた高い駒が逃げる（取りながら逃げてもよい）。安い駒にねらわれていて、守りがある
      if (!mover || !a.from || !['kin', 'gin', 'kaku', 'hi'].includes(mover.type))
        return { ok: false }
      const attackers = guards(st, a.from, G)
      const cheap = attackers.some((p) => valueAt(st, p) < VALUE[mover.type])
      const guarded = guards(st, a.from, S).length > 0
      if (!cheap || !guarded || !zCaptures) return { ok: false }
      const from = a.from
      // タダに見える駒を取る手（まぎれ）
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        if (!x.from || same(x.from, from)) return false
        const t = st.board[x.to.row][x.to.col]
        return t?.owner === 'gote'
      })
      return { ok: dec.length > 0, decoys: dec }
    }
    case 'uchiFork': {
      if (a.drop === undefined || a.drop === 'fu') return { ok: false }
      const ts = newTargets(st, m1).filter((p) => valueAt(st, p) >= 3)
      if (ts.length < 2 || !zCaptures || !ts.some((p) => same(p, zz.to))) return { ok: false }
      return { ok: true }
    }
    case 'tokin': {
      if (!mover || mover.type !== 'fu' || !a.promote) return { ok: false }
      if (!zCaptures) return { ok: false }
      return { ok: true }
    }
    case 'tataki': {
      if (a.drop !== 'fu') return { ok: false }
      const above = st.board[a.to.row - 1]?.[a.to.col]
      if (!above || above.owner !== 'gote' || above.type === 'fu') return { ok: false }
      if (!zCaptures) return { ok: false }
      return { ok: true }
    }
    case 'tare': {
      if (a.drop !== 'fu' || a.to.row !== 3) return { ok: false }
      if (st.board[2][a.to.col]) return { ok: false }
      if (!zCaptures && !zz.promote) return { ok: false }
      return { ok: true }
    }
    case 'tsukisute': {
      if (!mover || mover.type !== 'fu' || !a.from) return { ok: false }
      if (!same(rz.to, a.to) || !same(zz.to, a.to)) return { ok: false }
      return { ok: true }
    }
    case 'nari': {
      if (!mover || !['hi', 'kaku'].includes(mover.type) || !a.promote) return { ok: false }
      if (!zCaptures) return { ok: false }
      // ほかの所に成る手（まぎれ）
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        return u !== m1 && x.promote && !!x.from && same(x.from, a.from as Position)
      })
      return { ok: dec.length > 0, decoys: dec }
    }
    case 'mise': {
      if (captured?.owner !== 'gote' || !mover || !a.from) return { ok: false }
      // 自分の駒が、同じか高い相手の駒にねらわれていて、守りがある（逃げなくてよい）
      let found = false
      for (let rr = 0; rr < 9; rr++)
        for (let c = 0; c < 9; c++) {
          const x = st.board[rr][c]
          if (x?.owner !== 'sente' || x.type === 'ou' || same({ row: rr, col: c }, a.from)) continue
          const p = { row: rr, col: c }
          const att = guards(st, p, G)
          if (att.length === 0) continue
          if (att.every((q) => valueAt(st, q) >= VALUE[x.type]) && guards(st, p, S).length > 0)
            found = true
        }
      if (!found || !zCaptures) return { ok: false }
      return { ok: true }
    }
    case 'ryoutori': {
      if (!mover || a.drop !== undefined || captured) return { ok: false }
      const ts = newTargets(st, m1).filter((p) => valueAt(st, p) >= 3)
      if (ts.length < 2 || !zCaptures || !ts.some((p) => same(p, zz.to))) return { ok: false }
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

/** 厳しい点検（strict.ts）と同じ読み方: 正解の手だけ・正解でない手だけを読む */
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
    const [ar] = await eng.search(sfen, prefix, { nodes: NODES, multipv: 1, searchmoves: [answer] })
    if (vr && ar) variant = vr.score - ar.score
  }
  if (!a) return null
  return { answer: a, other: o ?? null, variant }
}

/** 1つの局面を読んで、基準に通れば BankEntry */
async function examine(
  eng: UsiEngine,
  concept: Concept,
  sfen: string,
  st: BoardState,
): Promise<BankEntry | null> {
  const root = await eng.search(sfen, [], { nodes: SCREEN_NODES, multipv: 2 })
  if (root.length < 2) return null
  const [b1, b2] = root
  if (isMate(b1.score) || isMate(b2.score) || b1.score < -600) return null
  if (b1.score - b2.score < SCREEN_MARGIN) return null
  const m1 = b1.move
  const legal0 = searchLegalUsi(sfen, [])
  if (!legal0.includes(m1)) return null
  let r = b1.pv[1]
  if (!r) return null
  // 相手の応手（いつもの点検と同じく MultiPV 3）
  const g = await eng.search(sfen, [m1], { nodes: NODES, multipv: 3 })
  if (g.length === 0 || isMate(g[0].score)) return null
  r = g[0].move
  const p2 = await eng.search(sfen, [m1, r], { nodes: SCREEN_NODES, multipv: 2 })
  if (p2.length < 2) return null
  if (isMate(p2[0].score) || isMate(p2[1].score) || p2[0].score < -600) return null
  if (p2[0].score - p2[1].score < SCREEN_MARGIN) return null
  const z = p2[0].move
  const line = [m1, r, z]
  const c = classify(concept, st, line, legal0)
  if (!c.ok) return null
  // 難しさの確かめ（候補の手・まぎれ・取れば正解）
  const ctx = buildContext(
    st.board.flatMap((row, ri) =>
      row.flatMap((x, ci) =>
        x ? [{ type: x.type, owner: x.owner, pos: { row: ri, col: ci } }] : [],
      ),
    ),
    parseUsi(m1).from ?? parseUsi(m1).to,
    st.capturedPieces.sente,
  )
  if (difficultyIssues(ctx, [[m1]], 'いちばんよい手を指すにゃ！').length > 0) return null

  // 読み直し（3,000,000局面）
  const n0 = await strictNode(eng, sfen, [], m1)
  if (!n0 || n0.answer.move !== m1 || n0.answer.score < LOST) return null
  if (n0.other && n0.other.score > n0.answer.score - MARGIN) return null
  if (n0.variant !== null && n0.variant > -MARGIN) return null
  const n2 = await strictNode(eng, sfen, [m1, r], z)
  if (!n2 || n2.answer.move !== z || n2.answer.score < LOST) return null
  if (n2.other && n2.other.score > n2.answer.score - MARGIN) return null
  if (n2.variant !== null && n2.variant > -MARGIN) return null
  // いつもの点検と同じ MultiPV 8 でも、正解がいちばん上で、2番目と差がある
  for (const [prefix, ans] of [
    [[], m1],
    [[m1, r], z],
  ] as const) {
    const top = await eng.search(sfen, [...prefix], { nodes: NODES, multipv: 8 })
    if (top[0]?.move !== ans) return null
    if (top[1] && top[1].score > top[0].score - MARGIN) return null
  }

  // まぎれの手: 考え方のまぎれ（なければ、正解でない取る手・王手で、いちばん高い駒を取る手）
  const decoyMoves = (c.decoys ?? []).length > 0 ? (c.decoys as string[]) : tempting(st, legal0, m1)
  let decoy: BankEntry['decoy'] = null
  for (const d of decoyMoves.slice(0, 3)) {
    const [after] = await eng.search(sfen, [d], { nodes: NODES, multipv: 1 })
    if (!after) continue
    const sc = -after.score
    if (sc > n0.answer.score - MARGIN) continue
    if (!decoy || sc < decoy.score) decoy = { move: d, pv: after.pv.slice(0, 4), score: sc }
  }
  if (!decoy) return null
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
    nodes: NODES,
  }
}

/** 見た目がよい手（正解でない、取る手と王手）。高い駒を取る順 */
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
// 掘る
// =============================================================================

function sample(concept: Concept, rng: Rng): { sfen: string; st: BoardState } | null {
  const { gote, sente, right } = castles(rng)
  const b = new Builder([...gote, ...sente], rng, right)
  if (!SHAPES[concept](b)) return null
  // 半分くらいは駒を多くして、実戦に近いにぎやかな盤にする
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
  // 駒1組（飛車2枚・金4枚…）より多い駒を出さない
  if (overSet(st)) return null
  const sfen = toSfen(st)
  return { sfen, st: parseSfen(sfen) }
}

/** 書き出す先（--bank で変えられる。2つ並べて掘るときに、別のファイルに書いてあとでまとめる） */
let bankPath = BANK_PATH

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
      all: { type: 'boolean', default: false },
      count: { type: 'string', default: '10' },
      jobs: { type: 'string', default: '2' },
      seed: { type: 'string', default: '1' },
      tries: { type: 'string', default: '4000' },
      bank: { type: 'string' },
    },
  })
  if (values.bank) bankPath = values.bank
  const missing = engineMissing()
  if (missing) {
    console.log(`やねうら王がないので掘れない（${missing}）`)
    return
  }
  const concepts = values.all ? CONCEPTS : ((values.concept ?? '').split(',') as Concept[])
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
    let screened = 0
    const t0 = Date.now()
    const worker = async () => {
      const eng = new UsiEngine()
      await eng.init()
      while (have() < want && tried < tries) {
        tried++
        const s = sample(concept, rng)
        if (!s || seen.has(s.sfen)) continue
        seen.add(s.sfen)
        screened++
        try {
          const e = await examine(eng, concept, s.sfen, s.st)
          if (e && have() < want) {
            bank.push(e)
            saveBank(bank)
            console.error(
              `${concept}: ${have()}/${want}（${tried} 回・読んだ ${screened}・${((Date.now() - t0) / 1000).toFixed(0)} 秒） ${e.sfen} ${e.line.join(' ')} ${e.answer}/${e.other?.score}`,
            )
          }
        } catch (err) {
          if (eng.dead) throw err
        }
      }
      await eng.quit()
    }
    await Promise.all(Array.from({ length: Number(values.jobs) }, worker))
    console.error(`${concept}: ${have()}/${want}（${tried} 回・読んだ ${screened}）`)
  }
  saveBank(bank)
}

if (process.argv[1]?.endsWith('chubanMine.ts'))
  main().catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
