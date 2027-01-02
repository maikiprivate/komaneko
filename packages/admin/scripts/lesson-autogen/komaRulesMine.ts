/**
 * 第1章「駒とルール」の応用・実戦の局面を、やねうら王で掘る（問題作りは patterns/komaRulesBank.json を読む）
 *
 * 使い方（packages/admin で）:
 *   npx tsx scripts/lesson-autogen/komaRulesMine.ts --concept tada --stage A --count 6 --jobs 2
 *   npx tsx scripts/lesson-autogen/komaRulesMine.ts --plan   # 決めた数（PLAN）まで全部掘る
 *
 * 作り方は第5章の chubanMine.ts と同じ:
 *   1. 両方の玉を、遠い隅に金・銀・歩で守って置く（相手は上の隅、自分は反対の下の隅）。
 *      段階 A（まだ金・銀を習っていない）は、玉を歩・香・桂で守る（はじめの並べ方の隅の形）
 *   2. 考え方（concept）ごとの形（タダの駒・両取り・成りこみ など）と、まぎれの駒を置く。駒は段階で習った駒だけ
 *   3. やねうら王で読み、いちばんよい手がその考え方の手で、ほかのどの手より十分よいものだけを残す
 *      （手順は ▲正解 △相手の最善 ▲次の正解 の3手。3手目も、ほかのどの手より十分よい）
 *   4. 残った局面を、厳しい点検（strict.ts）・いつもの点検（audit.ts）と同じ読み方で 3,000,000局面ずつ読み直し、
 *      基準（正解が150点以上よい・正解で負けない・相手の応手が最善・成/不成の別解なし）に
 *      余裕をもって（200点）通るものだけを komaRulesBank.json に書く
 *   5. 手順（正解とまぎれ）に、その段階でまだ習っていない駒・打つ手・成る手・王手が出る局面は捨てる（komaRulesBank.ts の stageOf）
 * 序盤（joban）は、はじめの並べ方から、やねうら王に自然な手を数手指させ、最後に相手がミスをした局面を使う。
 * 読んだ結果は komaRulesBank.json にだけ書く（ほかの作業のキャッシュにはさわらない）。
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
import {
  type Placement,
  buildState,
  hasDeadPiece,
  hasDoublePawn,
  inBoard,
  legalMoves,
  toSfen,
} from './board'
import { difficultyIssues } from './difficulty'
import { buildContext } from './generator'
import { explainEntry } from './patterns/komaRulesApplied'
import {
  BANK_PATH,
  type BankEntry,
  CONCEPTS,
  type Concept,
  STAGES,
  type Stage,
  VALUE,
  applyUsi,
  minCandidatesOf,
  parseUsi,
  stageIndex,
  stageOf,
  stagePieces,
} from './patterns/komaRulesBank'
import { overSet } from './patterns/winningPatterns'
import { type Rng, createRng } from './rng'

const NODES = 3_000_000
const SCREEN_NODES = 300_000
/** 掘るときの差（点検の 150点に余裕をもたせる） */
const MARGIN = 200
const SCREEN_MARGIN = 200
const LOST = -1500

const INITIAL = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1'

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

type Castle = [PieceType, number, number][]

/** 金・銀・歩の囲い（右上の隅。[種類, 段(0 = 一), 筋の列(8 = １筋)]） */
const KIN_GIN_CASTLES: Castle[] = [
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

/** 金・銀を習う前（段階 A）: はじめの並べ方の隅の香・桂と歩で守る */
const SIMPLE_CASTLES: Castle[] = [
  [
    ['ou', 1, 7],
    ['kyo', 0, 8],
    ['kei', 0, 7],
    ['fu', 2, 8],
    ['fu', 2, 7],
    ['fu', 2, 6],
  ],
  [
    ['ou', 1, 7],
    ['kyo', 0, 8],
    ['fu', 2, 8],
    ['fu', 2, 7],
    ['fu', 3, 6],
  ],
  [
    ['ou', 1, 8],
    ['kei', 0, 7],
    ['fu', 2, 8],
    ['fu', 2, 7],
    ['fu', 2, 6],
  ],
]

function castles(rng: Rng, stage: Stage): { gote: Placement[]; sente: Placement[] } {
  const right = rng.next() < 0.6
  const set = stage === 'A' ? SIMPLE_CASTLES : KIN_GIN_CASTLES
  const g = rng.pick(set)
  const s = rng.pick(set)
  const mir = (c: number) => (right ? c : 8 - c)
  const gote = g.map(([t, r, c]) => pl(t, G, r, mir(c)))
  const sente = s.map(([t, r, c]) => pl(t, S, 8 - r, 8 - mir(c)))
  return { gote, sente }
}

// =============================================================================
// 盤のユーティリティ
// =============================================================================

class Builder {
  placements: Placement[]
  hand: CapturedPieces = {}
  readonly allowed: Set<PieceType>
  constructor(
    base: Placement[],
    readonly rng: Rng,
    readonly stage: Stage,
  ) {
    this.placements = [...base]
    this.allowed = new Set(stagePieces(stage))
    this.early = stageIndex(stage) < stageIndex('E')
  }
  readonly early: boolean
  /** 段階で使える駒だけ（なければ空） */
  only(types: PieceType[]): PieceType[] {
    return types.filter((t) => this.allowed.has(t))
  }
  pick(types: PieceType[]): PieceType | null {
    const ok = this.only(types)
    return ok.length > 0 ? this.rng.pick(ok) : null
  }
  at(p: Position) {
    return this.placements.find((x) => x.pos.row === p.row && x.pos.col === p.col)
  }
  free(p: Position) {
    return inBoard(p) && !this.at(p)
  }
  put(type: PieceType | null, owner: Owner, p: Position): boolean {
    if (!type || !this.free(p)) return false
    // 行き所のない駒・二歩になる所には置かない
    const front = owner === 'sente' ? p.row : 8 - p.row
    if ((type === 'fu' || type === 'kyo') && front === 0) return false
    if (type === 'kei' && front <= 1) return false
    if (
      type === 'fu' &&
      this.placements.some((x) => x.type === 'fu' && x.owner === owner && x.pos.col === p.col)
    )
      return false
    this.placements.push({ type, owner, pos: { ...p } })
    return true
  }
  /** 盤のまん中（玉から離れた所）の空いたマス */
  center(rows: [number, number] = [2, 6], cols: [number, number] = [1, 7]): Position | null {
    // 成るを習う前は、敵陣の近くに置かない（成る・成らないの選択が出ないように）
    const rs: [number, number] = this.early ? [Math.max(rows[0], 3), Math.max(rows[1], 6)] : rows
    for (let i = 0; i < 40; i++) {
      const p = { row: this.rng.int(rs[0], rs[1]), col: this.rng.int(cols[0], cols[1]) }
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
    const ok = this.only(types)
    if (ok.length === 0) return
    for (let i = 0; i < k; i++) {
      const p = this.center(owner === S && this.early ? [5, 7] : [1, 7], [0, 8])
      if (p) this.put(this.rng.pick(ok), owner, p)
    }
  }
}

function reachOf(state: BoardState, p: Position): Position[] {
  const piece = state.board[p.row][p.col]
  if (!piece) return []
  return getPossibleMoves(state.board, p, piece)
}

function hits(state: BoardState, p: Position, t: Position): boolean {
  return reachOf(state, p).some((x) => x.row === t.row && x.col === t.col)
}

/** owner の駒で t に利いているもの（t に相手の駒を仮に置いて数える） */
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

const same = (p: Position, q: Position) => p.row === q.row && p.col === q.col

// =============================================================================
// 考え方ごとの形
// =============================================================================

const TARGETS: PieceType[] = ['kyo', 'kei', 'gin', 'kin', 'kaku', 'hi']
const MOVERS: PieceType[] = ['fu', 'kyo', 'kei', 'gin', 'kin', 'kaku', 'hi']

type Shape = (b: Builder) => boolean

/** 相手の駒 type を p に置き、自分の駒で取れるようにする（取る駒の種類を返す） */
function attackable(b: Builder, p: Position, movers: PieceType[]): PieceType | null {
  const a = b.pick(movers)
  if (!a) return null
  const as = sourcesOf(a, S, p, b.state()).filter((q) => !(a === 'fu' && q.row < p.row))
  if (as.length === 0) return null
  b.put(a, S, b.rng.pick(as))
  return a
}

/** p の相手の駒に、相手の守りを付ける */
function guard(b: Builder, p: Position): boolean {
  const d = b.pick(['fu', 'gin', 'kin', 'kei'])
  if (!d) return false
  const ds = sourcesOf(d, G, p, b.state()).filter((q) => !(d === 'fu' && q.row > p.row))
  if (ds.length === 0) return false
  return b.put(d, G, b.rng.pick(ds))
}

/**
 * 両取りの形の仕上げ: まぎれの駒を少し足し、ほかの取り合いが起きない落ち着いた局面にする
 * - まぎれに、守りのある相手の駒を1つ、自分の駒で取れるように置く
 * - 相手は盤に駒が多いので、自分の陣にも駒を足す（駒の数で大きく負けている局面にしない）
 * - 両取りをかけるマスに、相手の駒が利いていない（すぐ取られない）
 * - 自分の駒は、どれも相手にねらわれていない
 * - ねらう2つの駒のうち、1つは守りがない
 */
function calmFork(b: Builder, d: Position, t1: Position, t2: Position): boolean {
  // まぎれ: 守りのある相手の駒を、自分の駒で取れる（取ると取り返される）
  const t3 = b.center([2, 5], [0, 8])
  const bait = b.pick(['kin', 'gin', 'kei', 'kyo'])
  if (!t3 || !bait || !b.put(bait, G, t3) || !guard(b, t3)) return false
  if (!attackable(b, t3, ['fu', 'gin', 'kin', 'kei', 'kyo', 'hi', 'kaku'])) return false
  b.noise([0, 1], G, ['fu'])
  const home = b.center([6, 7], [0, 8])
  const extra = b.only(['hi', 'kaku', 'kin', 'gin'])
  if (home && extra.length > 0) b.put(b.rng.pick(extra), S, home)
  b.noise([0, 1], S, ['fu', 'gin', 'kin'])
  const st = b.state()
  if (guards(st, d, G).length > 0) return false
  if (!calmSente(st)) return false
  return guards(st, t1, G).length === 0 || guards(st, t2, G).length === 0
}

/**
 * 自分の駒は、相手に取られても損をしない（ねらわれていないか、守りがあって、ねらう駒のほうが高い）。
 * except のマスの駒は見ない
 */
function calmSente(st: BoardState, except?: Position): boolean {
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++) {
      const x = st.board[r][c]
      const p = { row: r, col: c }
      if (x?.owner !== S || x.type === 'ou' || (except && same(p, except))) continue
      const att = guards(st, p, G)
      if (att.length === 0) continue
      if (guards(st, p, S).length === 0) return false
      if (att.some((q) => valueAt(st, q) < VALUE[x.type])) return false
    }
  return true
}

const SHAPES: Record<Exclude<Concept, 'joban'>, Shape> = {
  // タダの駒を取る: 守りのない相手の駒 T と、守りのある高い駒 D（まぎれ）
  tada(b) {
    const t = b.center([2, 5], [1, 7])
    if (!t) return false
    const tt = b.pick(['kyo', 'kei', 'gin', 'kin', 'kaku'])
    if (!b.put(tt, G, t)) return false
    if (!attackable(b, t, MOVERS)) return false
    const d = b.center([2, 5], [0, 8])
    if (!d) return false
    const higher = b.only(TARGETS).filter((x) => VALUE[x] >= VALUE[tt as PieceType])
    if (higher.length === 0) return false
    b.put(b.rng.pick(higher), G, d)
    if (!attackable(b, d, MOVERS)) return false
    if (!guard(b, d)) return false
    b.noise([1, 3], G)
    b.noise([0, 2], S)
    return true
  },
  // 取り返されても得: 守りのある相手の高い駒 H に、自分の安い駒 A と高い駒 E が利く
  koukan(b) {
    const h = b.center([2, 5], [1, 7])
    if (!h) return false
    const ht = b.pick(['gin', 'kin', 'kaku', 'hi'])
    if (!b.put(ht, G, h)) return false
    if (!guard(b, h)) return false
    const cheap = b
      .only(['fu', 'kyo', 'kei', 'gin'])
      .filter((x) => VALUE[x] < VALUE[ht as PieceType])
    if (cheap.length === 0 || !attackable(b, h, cheap)) return false
    const dear = b.only(['kin', 'kaku', 'hi']).filter((x) => VALUE[x] >= VALUE[ht as PieceType])
    if (dear.length > 0) attackable(b, h, dear)
    b.noise([1, 3], G)
    b.noise([0, 2], S)
    return true
  },
  // ねらわれた駒を逃がす: 自分の駒 X を相手の駒がねらう。タダに見える相手の駒もある
  nigeru(b) {
    const x = b.center([3, 6], [1, 7])
    if (!x) return false
    const xt = b.pick(['kei', 'gin', 'kin', 'kaku', 'hi'])
    if (!b.put(xt, S, x)) return false
    const yt = b.pick(
      ['fu', 'kyo', 'kei', 'gin', 'kin'].filter(
        (y) => VALUE[y as PieceType] < VALUE[xt as PieceType],
      ) as PieceType[],
    )
    if (!yt) return false
    const ys = sourcesOf(yt, G, x, b.state()).filter((p) => !(yt === 'fu' && p.row > x.row))
    if (ys.length === 0) return false
    b.put(yt, G, b.rng.pick(ys))
    const f = b.center([2, 5], [0, 8])
    if (f && b.put(b.pick(['fu', 'kei', 'kyo', 'gin']), G, f)) attackable(b, f, MOVERS)
    b.noise([0, 1], G, ['fu'])
    b.noise([1, 2], S)
    // 損をしそうな自分の駒は x だけ（ほかの取り合いが起きない）
    return calmSente(b.state(), x)
  },
  // 盤の駒で両取り: 動かすと相手の駒2つに利く
  ryoutori(b) {
    const pt = b.pick(['kei', 'gin', 'kin', 'kaku', 'hi'])
    if (!pt) return false
    const d = b.center([2, 5], [1, 7])
    if (!d) return false
    const reach = getPossibleMoves(b.state().board, d, { type: pt, owner: S }).filter((p) =>
      b.free(p),
    )
    if (reach.length < 2) return false
    const t1 = b.rng.pick(reach)
    const t2 = b.rng.pick(reach.filter((p) => !same(p, t1)))
    if (!t2) return false
    b.put(b.pick(TARGETS), G, t1)
    b.put(b.pick(['gin', 'kin', 'kaku', 'hi', 'kei']), G, t2)
    const from = sourcesOf(pt, S, d, b.state())
    if (from.length === 0) return false
    b.put(pt, S, b.rng.pick(from))
    return calmFork(b, d, t1, t2)
  },
  // 持ち駒で両取り: 持ち駒を打つと、相手の駒2つに利く
  uchiFork(b) {
    // 飛車・角を持っていると、よい打ち場所がいくつもあって正解が1つに決まりにくいので、小駒を多めに
    const h = b.pick(['kei', 'kei', 'gin', 'gin', 'kin', 'kin', 'kaku', 'hi'])
    if (!h) return false
    const d = b.center([2, 5], [1, 7])
    if (!d) return false
    const reach = getPossibleMoves(b.state().board, d, { type: h, owner: S }).filter((p) =>
      b.free(p),
    )
    if (reach.length < 2) return false
    const t1 = b.rng.pick(reach)
    const t2 = b.rng.pick(reach.filter((p) => !same(p, t1)))
    if (!t2) return false
    b.put(b.pick(TARGETS), G, t1)
    b.put(b.pick(['gin', 'kin', 'kaku', 'hi']), G, t2)
    b.hand[h] = 1
    if (b.rng.next() < 0.4) b.hand.fu = 1
    return calmFork(b, d, t1, t2)
  },
  // 飛車を成りこむ
  nari(b) {
    const p = b.center([3, 6], [1, 7])
    if (!p || !b.put('hi', S, p)) return false
    b.noise([2, 4], G, ['fu', 'gin', 'kin', 'kei', 'kyo'])
    b.noise([1, 2], S)
    if (b.rng.next() < 0.4) b.hand.fu = 1
    return true
  },
  // 角を成りこむ
  uma(b) {
    const p = b.center([3, 6], [1, 7])
    if (!p || !b.put('kaku', S, p)) return false
    b.noise([2, 4], G, ['fu', 'gin', 'kin', 'kei', 'kyo'])
    b.noise([1, 2], S)
    if (b.rng.next() < 0.4) b.hand.fu = 1
    return true
  },
  // と金を作る: 4段目の歩が、3段目に進んで成る
  tokin(b) {
    const c = b.rng.int(1, 7)
    const from = { row: 3, col: c }
    if (!b.free(from) || !b.free({ row: 2, col: c })) return false
    b.put('fu', S, from)
    if (b.rng.next() < 0.5) b.put(b.pick(['gin', 'kin', 'kei']), G, { row: 2, col: c })
    const t = { row: 1, col: c + b.rng.pick([-1, 0, 1]) }
    b.put(b.pick(['kin', 'gin', 'kaku', 'hi', 'kei']), G, t)
    b.noise([1, 3], G)
    b.noise([1, 2], S)
    return true
  },
  // 王手をかわす: 自分の玉に王手がかかっている
  oute(b) {
    const king = b.placements.find((x) => x.type === 'ou' && x.owner === S)
    if (!king) return false
    // 囲いの中の玉は逃げ道が少ない（候補の手が少なすぎる）ので、玉を囲いから出して、まん中寄りに置く
    const out = b.center([4, 6], [2, 6])
    if (!out) return false
    king.pos = out
    const ct = b.pick(['kin', 'gin', 'kei', 'kyo', 'hi', 'kaku', 'hi', 'kaku'])
    if (!ct) return false
    const srcs = sourcesOf(ct, G, king.pos, b.state()).filter(
      (p) => !(ct === 'fu' && p.row > king.pos.row),
    )
    if (srcs.length === 0) return false
    const cp = b.rng.pick(srcs)
    b.put(ct, G, cp)
    // まぎれ: 王手している駒には守りがあり、自分の駒でも取れる（取ると取り返される）
    if (b.rng.next() < 0.7) {
      guard(b, cp)
      attackable(b, cp, ['gin', 'kin', 'hi', 'kaku', 'kei'])
    }
    b.noise([0, 2], G)
    b.noise([1, 3], S)
    if (b.rng.next() < 0.4) b.hand[b.rng.pick<PieceType>(['fu', 'gin', 'kin'])] = 1
    return true
  },
}

// =============================================================================
// 考え方の手か
// =============================================================================

const valueAt = (st: BoardState, p: Position) => {
  const x = st.board[p.row][p.col]
  return x ? VALUE[x.type] : 0
}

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
  const rTaken = after1.board[rz.to.row][rz.to.col]
  const zTaken = after2.board[zz.to.row][zz.to.col]
  const gain =
    (captured?.owner === 'gote' ? VALUE[captured.type] : 0) -
    (rTaken?.owner === 'sente' ? VALUE[rTaken.type] : 0) +
    (zTaken?.owner === 'gote' ? VALUE[zTaken.type] : 0)
  const retaken = same(rz.to, a.to)
  if (concept === 'nigeru' || concept === 'oute' ? gain < 0 : gain <= 0) return { ok: false }
  switch (concept) {
    case 'tada': {
      if (!mover || captured?.owner !== 'gote' || retaken) return { ok: false }
      // 取る駒に相手の守りがない（守りがあって取り返さないだけの局面は、解説が書けない）
      if (guards(st, a.to, G).length > 0) return { ok: false }
      const v = VALUE[captured.type]
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        const t = st.board[x.to.row][x.to.col]
        return u !== m1 && !!x.from && t?.owner === 'gote' && VALUE[t.type] >= v
      })
      return { ok: dec.length > 0, decoys: dec }
    }
    case 'koukan': {
      if (!mover || captured?.owner !== 'gote' || !retaken) return { ok: false }
      if (VALUE[captured.type] <= VALUE[mover.type]) return { ok: false }
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        if (!x.from || !same(x.to, a.to) || u === m1) return false
        const p = st.board[x.from.row][x.from.col]
        return !!p && VALUE[p.type] > VALUE[mover.type]
      })
      return { ok: true, decoys: dec }
    }
    case 'nigeru': {
      if (!mover || !a.from || VALUE[mover.type] < 3 || mover.type === 'ou') return { ok: false }
      const attackers = guards(st, a.from, G)
      if (attackers.length === 0) return { ok: false }
      const cheap = attackers.some((p) => valueAt(st, p) < VALUE[mover.type])
      const guarded = guards(st, a.from, S).length > 0
      if (!cheap && guarded) return { ok: false }
      if (retaken) return { ok: false }
      const from = a.from
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        if (!x.from || same(x.from, from)) return false
        return st.board[x.to.row][x.to.col]?.owner === 'gote'
      })
      return { ok: dec.length > 0, decoys: dec }
    }
    case 'ryoutori': {
      if (!mover || a.drop !== undefined || captured) return { ok: false }
      const ts = newTargets(st, m1).filter((p) => valueAt(st, p) >= 3)
      if (ts.length < 2 || !zCaptures || !ts.some((p) => same(p, zz.to))) return { ok: false }
      return { ok: true }
    }
    case 'uchiFork': {
      if (a.drop === undefined || a.drop === 'fu') return { ok: false }
      const ts = newTargets(st, m1).filter((p) => valueAt(st, p) >= 3)
      if (ts.length < 2 || !zCaptures || !ts.some((p) => same(p, zz.to))) return { ok: false }
      return { ok: true }
    }
    case 'nari':
    case 'uma': {
      const want = concept === 'nari' ? 'hi' : 'kaku'
      if (!mover || mover.type !== want || !a.promote || !a.from) return { ok: false }
      if (!zCaptures) return { ok: false }
      const from = a.from
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        return u !== m1 && x.promote && !!x.from && same(x.from, from)
      })
      return { ok: dec.length > 0, decoys: dec }
    }
    case 'tokin': {
      if (!mover || mover.type !== 'fu' || !a.promote || !zCaptures) return { ok: false }
      return { ok: true }
    }
    case 'oute': {
      if (!isCheck(st.board, 'sente')) return { ok: false }
      // 第1章で習うのは、逃げる・王手している駒を取る（合駒は第2章）
      const king = st.board.flatMap((row, ri) =>
        row.flatMap((x, ci) =>
          x?.type === 'ou' && x.owner === 'sente' ? [{ row: ri, col: ci }] : [],
        ),
      )[0]
      const checkers = king ? guards(st, king, G) : []
      // 正解は玉が逃げる手（取らない）。まぎれは、王手している駒を取る手（取ると損をする）
      if (mover?.type !== 'ou' || captured) return { ok: false }
      const dec = legal.filter((u) => {
        const x = parseUsi(u)
        return !!x.from && checkers.some((p) => same(p, x.to))
      })
      return { ok: dec.length > 0, decoys: dec }
    }
    case 'joban': {
      if (!captured && a.drop === undefined) return { ok: false }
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
    const [ar] = await eng.search(sfen, prefix, { nodes: NODES, multipv: 1, searchmoves: [answer] })
    if (vr && ar) variant = vr.score - ar.score
  }
  if (!a) return null
  return { answer: a, other: o ?? null, variant }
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

/** 読んだ局面が落ちた理由の数（番号は examine の中の順。掘るときの目安としてログに出す） */
export const why: Record<number, number> = {}
export async function examine(
  eng: UsiEngine,
  concept: Concept,
  stage: Stage,
  sfen: string,
  st: BoardState,
): Promise<BankEntry | null> {
  const root = await eng.search(sfen, [], { nodes: SCREEN_NODES, multipv: 2 })
  if (root.length < 2) {
    why[1] = (why[1] ?? 0) + 1
    return null
  }
  const [b1, b2] = root
  if (isMate(b1.score) || isMate(b2.score) || b1.score < -600) {
    why[2] = (why[2] ?? 0) + 1
    return null
  }
  if (b1.score - b2.score < SCREEN_MARGIN) {
    why[3] = (why[3] ?? 0) + 1
    return null
  }
  const m1 = b1.move
  const legal0 = searchLegalUsi(sfen, [])
  if (!legal0.includes(m1)) {
    why[4] = (why[4] ?? 0) + 1
    return null
  }
  const g = await eng.search(sfen, [m1], { nodes: NODES, multipv: 3 })
  if (g.length === 0 || isMate(g[0].score)) {
    why[5] = (why[5] ?? 0) + 1
    return null
  }
  // 相手の応手は、最善か、最善から少しだけ（点検の 150点に余裕をもって 80点以内）の手。
  // その中で、3手目の正解がはっきり1つに決まるものを使う
  let r = ''
  let z = ''
  let rScore = 0
  for (const cand of g.filter((x) => !isMate(x.score) && x.score >= g[0].score - 80)) {
    const p2 = await eng.search(sfen, [m1, cand.move], { nodes: SCREEN_NODES, multipv: 2 })
    if (p2.length < 2) continue
    if (isMate(p2[0].score) || isMate(p2[1].score) || p2[0].score < -600) continue
    if (p2[0].score - p2[1].score < SCREEN_MARGIN) continue
    r = cand.move
    z = p2[0].move
    rScore = cand.score
    break
  }
  if (!r) {
    why[8] = (why[8] ?? 0) + 1
    return null
  }
  const line = [m1, r, z]
  const c = classify(concept, st, line, legal0)
  if (!c.ok) {
    why[9] = (why[9] ?? 0) + 1
    return null
  }
  // 正解の手順だけで、段階に合うか（まぎれはあとで見る）
  const s0 = stageOf({ sfen, line, decoy: null })
  if (!s0 || stageIndex(s0) > stageIndex(stage)) {
    why[10] = (why[10] ?? 0) + 1
    return null
  }
  const ctx = buildContext(
    st.board.flatMap((row, ri) =>
      row.flatMap((x, ci) =>
        x ? [{ type: x.type, owner: x.owner, pos: { row: ri, col: ci } }] : [],
      ),
    ),
    parseUsi(m1).from ?? parseUsi(m1).to,
    st.capturedPieces.sente,
  )
  const dIssues = difficultyIssues(
    ctx,
    [[m1]],
    'いちばんよい手を指すにゃ！',
    minCandidatesOf(concept),
  )
  if (dIssues.length > 0) {
    why[11] = (why[11] ?? 0) + 1
    return null
  }

  const n0 = await strictNode(eng, sfen, [], m1)
  if (!n0 || n0.answer.move !== m1 || n0.answer.score < LOST) {
    why[12] = (why[12] ?? 0) + 1
    return null
  }
  if (n0.other && n0.other.score > n0.answer.score - MARGIN) {
    why[13] = (why[13] ?? 0) + 1
    return null
  }
  if (n0.variant !== null && n0.variant > -MARGIN) {
    why[14] = (why[14] ?? 0) + 1
    return null
  }
  const n2 = await strictNode(eng, sfen, [m1, r], z)
  if (!n2 || n2.answer.move !== z || n2.answer.score < LOST) {
    why[15] = (why[15] ?? 0) + 1
    return null
  }
  if (n2.other && n2.other.score > n2.answer.score - MARGIN) {
    why[16] = (why[16] ?? 0) + 1
    return null
  }
  if (n2.variant !== null && n2.variant > -MARGIN) {
    why[17] = (why[17] ?? 0) + 1
    return null
  }
  for (const [prefix, ans] of [
    [[], m1],
    [[m1, r], z],
  ] as const) {
    const top = await eng.search(sfen, [...prefix], { nodes: NODES, multipv: 8 })
    if (top[0]?.move !== ans) {
      why[18] = (why[18] ?? 0) + 1
      return null
    }
    if (top[1] && top[1].score > top[0].score - MARGIN) {
      why[19] = (why[19] ?? 0) + 1
      return null
    }
  }

  const decoyMoves = (c.decoys ?? []).length > 0 ? (c.decoys as string[]) : tempting(st, legal0, m1)
  let decoy: BankEntry['decoy'] = null
  for (const d of decoyMoves.slice(0, 4)) {
    const [after] = await eng.search(sfen, [d], { nodes: NODES, multipv: 1 })
    if (!after) continue
    const sc = -after.score
    if (sc > n0.answer.score - MARGIN) continue
    const cand = { move: d, pv: after.pv.slice(0, 4), score: sc }
    // まぎれの手順も、段階に合うものだけ
    const sd = stageOf({ sfen, line, decoy: cand })
    if (!sd || stageIndex(sd) > stageIndex(stage)) continue
    if (!decoy || sc < decoy.score) decoy = cand
  }
  if (!decoy) {
    why[20] = (why[20] ?? 0) + 1
    return null
  }
  return {
    concept,
    sfen,
    line,
    answer: n0.answer.score,
    other: n0.other ? { move: n0.other.move, score: n0.other.score } : null,
    answer2: n2.answer.score,
    other2: n2.other ? { move: n2.other.move, score: n2.other.score } : null,
    reply: { move: r, score: rScore, second: g[0].move === r ? (g[1]?.score ?? null) : g[0].score },
    pv: b1.pv.slice(0, 6),
    decoy,
    nodes: NODES,
  }
}

// =============================================================================
// 局面を作る
// =============================================================================

function finish(b: Builder, concept: Concept): { sfen: string; st: BoardState } | null {
  const early = b.early
  if (hasDoublePawn(b.placements) || hasDeadPiece(b.placements)) return null
  let st: BoardState
  try {
    st = b.state()
  } catch {
    return null
  }
  if (isCheck(st.board, 'gote')) return null
  if (isCheck(st.board, 'sente') !== (concept === 'oute')) return null
  if (overSet(st)) return null
  if (early && legalMoves(st, 'sente').some((m) => m.sfen.endsWith('+'))) return null
  const sfen = toSfen(st)
  return { sfen, st: parseSfen(sfen) }
}

export const sampleStats = { shape: 0, finish: 0 }
export function sample(concept: Exclude<Concept, 'joban'>, stage: Stage, rng: Rng) {
  const { gote, sente } = castles(rng, stage)
  const b = new Builder([...gote, ...sente], rng, stage)
  if (!SHAPES[concept](b)) return null
  sampleStats.shape++
  if (rng.next() < 0.5) {
    b.noise([2, 4], G)
    b.noise([1, 3], S)
  }
  return finish(b, concept)
}

/** 序盤: はじめの並べ方から自然な手を数手、最後に相手がミスをした局面 */
async function sampleJoban(
  eng: UsiEngine,
  rng: Rng,
): Promise<{ sfen: string; st: BoardState } | null> {
  const plies = rng.int(3, 8) * 2 // 先手番で終わる
  const moves: string[] = []
  for (let i = 0; i < plies; i++) {
    const last = i === plies - 1
    const cands = await eng.search(INITIAL, moves, { nodes: 20_000, multipv: last ? 12 : 4 })
    if (cands.length === 0 || isMate(cands[0].score)) return null
    let pick: string
    if (!last) {
      const ok = cands.filter((c) => c.score >= cands[0].score - 120)
      pick = rng.pick(ok).move
    } else {
      // 相手のミス: いちばんよい手より 300点以上わるい手
      const bad = cands.filter((c) => c.score <= cands[0].score - 300 && c.score > -2000)
      if (bad.length === 0) return null
      pick = rng.pick(bad).move
    }
    moves.push(pick)
  }
  let st: BoardState | null = parseSfen(INITIAL)
  for (const [i, u] of moves.entries()) {
    st = st ? applyUsi(st, u, i % 2 === 0 ? 'sente' : 'gote') : null
  }
  if (!st) return null
  st = { ...st, turn: 'sente' }
  if (isCheck(st.board, 'sente') || isCheck(st.board, 'gote')) return null
  const sfen = toSfen(st)
  return { sfen, st: parseSfen(sfen) }
}

// =============================================================================
// 掘る
// =============================================================================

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

/** 掘る数（考え方 × 段階。その段階でちょうど出せる局面の数） */
export const PLAN: [Concept, Stage, number][] = [
  ['tada', 'B', 5],
  ['nigeru', 'B', 2],
  ['ryoutori', 'B', 5],
  ['tada', 'C', 5],
  ['nigeru', 'C', 4],
  ['ryoutori', 'C', 8],
  ['koukan', 'D', 6],
  ['uchiFork', 'D', 9],
  ['tada', 'D', 6],
  ['nari', 'E', 8],
  ['uma', 'E', 6],
  ['tokin', 'E', 7],
  ['joban', 'F', 5],
]

async function mine(
  bank: BankEntry[],
  concept: Concept,
  stage: Stage,
  want: number,
  jobs: number,
  seed: number,
  tries: number,
) {
  const seen = new Set(bank.map((e) => e.sfen))
  // 数えるのは、その考え方の1つ前の段階（PLAN）より後で、この段階までに出せる局面
  const prev = PLAN.filter(([c, s]) => c === concept && stageIndex(s) < stageIndex(stage))
  const floor = prev.length > 0 ? Math.max(...prev.map(([, s]) => stageIndex(s))) : -1
  const have = () =>
    bank.filter((e) => {
      if (e.concept !== concept) return false
      const s = stageOf(e)
      if (!s || stageIndex(s) <= floor || stageIndex(s) > stageIndex(stage)) return false
      // 解説が書ける局面だけ数える（書けない局面は問題に使わない）
      return !!explainEntry(e, stage)
    }).length
  if (have() >= want) return
  const rng = createRng(
    seed * 7919 + CONCEPTS.indexOf(concept) * 104729 + stageIndex(stage) * 1299709 + have(),
  )
  let tried = 0
  let screened = 0
  const t0 = Date.now()
  const worker = async () => {
    const eng = new UsiEngine()
    await eng.init()
    while (have() < want && tried < tries) {
      tried++
      try {
        const s = concept === 'joban' ? await sampleJoban(eng, rng) : sample(concept, stage, rng)
        if (!s || seen.has(s.sfen)) continue
        seen.add(s.sfen)
        screened++
        const e = await examine(eng, concept, stage, s.sfen, s.st)
        if (e && have() < want) {
          bank.push(e)
          saveBank(bank)
          console.error(
            `${concept}/${stage}→${stageOf(e)}: ${have()}/${want}（${tried} 回・読んだ ${screened}・${((Date.now() - t0) / 1000).toFixed(0)} 秒） ${e.sfen} ${e.line.join(' ')} ${e.answer}/${e.other?.score}`,
          )
        }
      } catch (err) {
        if (eng.dead) throw err
      }
    }
    await eng.quit()
  }
  await Promise.all(Array.from({ length: jobs }, worker))
  console.error(
    `${concept}/${stage}: ${have()}/${want}（${tried} 回・読んだ ${screened}）`,
    JSON.stringify(why),
  )
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== '--'),
    options: {
      concept: { type: 'string' },
      stage: { type: 'string' },
      plan: { type: 'boolean', default: false },
      stages: { type: 'string' },
      count: { type: 'string', default: '6' },
      jobs: { type: 'string', default: '2' },
      seed: { type: 'string', default: '1' },
      tries: { type: 'string', default: '6000' },
      bank: { type: 'string' },
    },
  })
  if (values.bank) bankPath = values.bank
  const missing = engineMissing()
  if (missing) {
    console.log(`やねうら王がないので掘れない（${missing}）`)
    return
  }
  const bank = loadBank()
  const jobs = Number(values.jobs)
  const todo: [Concept, Stage, number][] = values.plan
    ? PLAN.filter(([, s]) => !values.stages || values.stages.split(',').includes(s))
    : (values.concept ?? '')
        .split(',')
        .map((c) => [c as Concept, (values.stage ?? 'F') as Stage, Number(values.count)])
  for (const [c, s, n] of todo) {
    if (!CONCEPTS.includes(c)) throw new Error(`知らない考え方: ${c}`)
    if (!STAGES.includes(s)) throw new Error(`知らない段階: ${s}`)
    await mine(bank, c, s, n, jobs, Number(values.seed), Number(values.tries))
  }
  saveBank(bank)
}

if (process.argv[1]?.endsWith('komaRulesMine.ts'))
  main().catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
