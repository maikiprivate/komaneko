/**
 * 詰将棋の元データ（SFEN 1行）を1問ずつ調べる
 *
 * - 本当にその手数で詰むか（ソルバーで読み切る。短く詰む・詰まない・読み切れないは不合格）
 * - 別解の多さ（本手順の攻め方の各手で、残りの手数以内に詰ませられる手がいくつあるか）
 * - アプリの詰将棋画面と同じ進め方（玉方はアプリの応手 getBestEvasion）で、手数以内に詰ませられるか
 * - 初心者向けかの目安（盤上の駒・持ち駒・玉のまわりの駒の数、王手の数、読んだ局面の数）
 */

import {
  type BoardState,
  type Move,
  type Player,
  appChooseDefense,
  appIsCheckmate,
  appJudgePlayerMove,
  appMakeDrop,
  appMakeMove,
  appParseSfen,
  appSortEvasions,
  encodeMove,
} from './appBridge'
import { MateSolver, NodeLimitError } from './solver'

// =============================================================================
// SFEN の整形
// =============================================================================

/** 末尾の手数を外す（"... w R2Pbgp 42" → "... w R2Pbgp"） */
export function stripMoveNumber(line: string): string {
  const parts = line.trim().split(/\s+/)
  if (parts.length >= 4 && /^\d+$/.test(parts[parts.length - 1]!)) {
    return parts.slice(0, -1).join(' ')
  }
  return parts.join(' ')
}

/** 盤面の1段を、1マス1要素（空きマスは ''）にする */
function expandRank(rank: string): string[] {
  const cells: string[] = []
  let promoted = false
  for (const ch of rank) {
    if (ch === '+') {
      promoted = true
      continue
    }
    if (/\d/.test(ch)) {
      for (let i = 0; i < Number(ch); i++) cells.push('')
    } else {
      cells.push(promoted ? `+${ch}` : ch)
    }
    promoted = false
  }
  if (cells.length !== 9) throw new Error(`invalid rank: ${rank}`)
  return cells
}

function compressRank(cells: string[]): string {
  let out = ''
  let empty = 0
  for (const c of cells) {
    if (c === '') {
      empty++
      continue
    }
    if (empty) out += String(empty)
    empty = 0
    out += c
  }
  if (empty) out += String(empty)
  return out
}

function swapCase(s: string): string {
  return s.replace(/[a-zA-Z]/g, (c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()))
}

const HAND_ORDER = 'RBGSNLP'

/** 持ち駒を SFEN のふつうの順（先手 飛角金銀桂香歩 → 後手）に並べ直す */
function normalizeHands(hands: string): string {
  if (hands === '-') return '-'
  const counts = new Map<string, number>()
  for (const m of hands.matchAll(/(\d*)([a-zA-Z])/g)) {
    counts.set(m[2]!, (counts.get(m[2]!) ?? 0) + (m[1] ? Number(m[1]) : 1))
  }
  let out = ''
  for (const c of [...HAND_ORDER, ...HAND_ORDER.toLowerCase()]) {
    const n = counts.get(c)
    if (!n) continue
    out += n > 1 ? `${n}${c}` : c
  }
  return out || '-'
}

/**
 * 後手番の問題を、盤を180度回して先と後を入れ替え、先手番の同じ問題にする
 * 先手番ならそのまま（持ち駒の並びだけ整える）
 */
export function toSenteToMove(sfen: string): string {
  const [board, side, hands] = stripMoveNumber(sfen).split(' ')
  if (!board || !side) throw new Error(`invalid sfen: ${sfen}`)
  if (side === 'b') return `${board} b ${normalizeHands(hands ?? '-')}`
  const ranks = board.split('/').map(expandRank)
  const flipped = ranks
    .reverse()
    .map((cells) => compressRank(cells.reverse().map((c) => swapCase(c))))
    .join('/')
  const flippedHands = hands && hands !== '-' ? swapCase(hands) : '-'
  return `${flipped} b ${normalizeHands(flippedHands)}`
}

// =============================================================================
// 手の表記
// =============================================================================

const FILE_LABELS = ['９', '８', '７', '６', '５', '４', '３', '２', '１']
const RANK_LABELS = ['一', '二', '三', '四', '五', '六', '七', '八', '九']
const PIECE_LABELS: Record<string, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛',
  ou: '玉',
  to: 'と',
  narikyo: '成香',
  narikei: '成桂',
  narigin: '成銀',
  uma: '馬',
  ryu: '龍',
}
const USI_PIECE: Record<string, string> = {
  fu: 'P',
  kyo: 'L',
  kei: 'N',
  gin: 'S',
  kin: 'G',
  kaku: 'B',
  hi: 'R',
}
const PROMOTABLE = new Set(['fu', 'kyo', 'kei', 'gin', 'kaku', 'hi'])

function square(pos: { row: number; col: number }): string {
  return `${9 - pos.col}${String.fromCharCode(97 + pos.row)}`
}

/** USI 形式（"7g7f"、"7g7f+"、"P*5e"） */
export function toUsi(move: Move): string {
  if (move.type === 'drop') return `${USI_PIECE[move.piece]}*${square(move.to)}`
  return `${square(move.from)}${square(move.to)}${move.promote ? '+' : ''}`
}

/**
 * 日本語の表記（"▲２三銀成"、"△同玉"、"▲３二金打"）
 * prevTo（1つ前の手の行き先）と同じマスなら「同」と書く
 */
export function toKif(
  move: Move,
  player: Player,
  prevTo: { row: number; col: number } | null,
  state: BoardState,
): string {
  const mark = player === 'sente' ? '▲' : '△'
  const sq =
    prevTo && prevTo.row === move.to.row && prevTo.col === move.to.col
      ? '同'
      : `${FILE_LABELS[move.to.col]}${RANK_LABELS[move.to.row]}`
  if (move.type === 'drop') {
    // 打たなくても同じマスに動ける駒があれば「打」が必要だが、入門向けにいつも付ける
    return `${mark}${sq}${PIECE_LABELS[move.piece]}打`
  }
  const piece = state.board[move.from.row]![move.from.col]!
  let suffix = ''
  if (move.promote) suffix = '成'
  else if (PROMOTABLE.has(piece.type) && canPromoteHere(move, player)) suffix = '不成'
  return `${mark}${sq}${PIECE_LABELS[piece.type]}${suffix}`
}

function canPromoteHere(move: Move & { type: 'move' }, player: Player): boolean {
  const inZone = (row: number) => (player === 'sente' ? row <= 2 : row >= 6)
  return inZone(move.from.row) || inZone(move.to.row)
}

// =============================================================================
// 1問を調べる
// =============================================================================

export interface LineMove {
  usi: string
  kif: string
  /** 攻め方の手のとき、残りの手数以内に詰ませられる手の数（成・不成の違いは1つと数える） */
  alternatives?: number
}

export interface Metrics {
  /** 盤上の駒の数（玉を含む） */
  boardPieces: number
  /** 攻め方の持ち駒の枚数 */
  attackerHand: number
  /** 玉方の持ち駒の枚数 */
  defenderHand: number
  /** 玉方の玉から2マス以内にある駒の数（玉は除く。両方の駒） */
  nearKing: number
  /** はじめの局面で王手になる手の数 */
  rootChecks: number
  /** 詰みを確かめるのに読んだ局面の数 */
  nodes: number
}

export type RejectReason =
  | 'parse_error'
  | 'not_mate' // 手数以内に詰まない
  | 'shorter_mate' // もっと短く詰む
  | 'node_limit' // 読み切れない
  | 'app_failed' // アプリの進め方で手数以内に詰ませられない

export interface Analysis {
  /** 元データの行番号（0 始まり） */
  line: number
  /** 元データの SFEN（手数を外したもの） */
  sourceSfen: string
  /** 問題として使う SFEN（先手番にそろえたもの） */
  sfen: string
  moveCount: number
  ok: boolean
  reject?: RejectReason
  /** 最短で詰む手数 */
  mateLength?: number
  /** 初手で、手数以内に詰ませられる手の数 */
  firstMoveAlternatives?: number
  /** 本手順（玉方はいちばん長く粘る手。同じ長さならアプリの応手） */
  bookLine?: LineMove[]
  /** 本手順の攻め方の手がすべて1通りか（最後の詰ます手も含む） */
  unique?: boolean
  /** 本手順の攻め方の手のうち、最後の1手以外がすべて1通りか */
  uniqueExceptLast?: boolean
  /** アプリの詰将棋画面で、玉方がアプリの応手をしたときの手順 */
  appLine?: LineMove[]
  metrics?: Metrics
  /** アプリの玉方が読んだ量 */
  defenseStats?: DefenseStats
  /**
   * 詰将棋のルールどおり（無駄合を数えない）に確かめたときの問題（ruleSolver.ts の analyzeRule。select.ts が入れる）
   * 空なら問題なし。undefined はまだ確かめていない
   */
  ruleIssues?: string[]
}

/** アプリの玉方（chooseDefense）が読んだ量 */
export interface DefenseStats {
  /** 応手を選んだ回数 */
  decisions: number
  /** 1手で読んだ局面の数の最大 */
  maxNodes: number
  /** 1手にかかった時間の最大（ミリ秒、Node） */
  maxMs: number
  /** 上限に達して読み切れなかった回数 */
  incomplete: number
}

export interface AnalyzeOptions {
  /** 先手番にそろえる（既定 true） */
  toSente?: boolean
  nodeLimit?: number
}

function countHand(hand: Partial<Record<string, number>>): number {
  let n = 0
  for (const v of Object.values(hand)) n += v ?? 0
  return n
}

function computeMetrics(state: BoardState, rootChecks: number, nodes: number): Metrics {
  const attacker = state.turn
  const defender: Player = attacker === 'sente' ? 'gote' : 'sente'
  let boardPieces = 0
  let king: { row: number; col: number } | null = null
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = state.board[r]![c]
      if (!p) continue
      boardPieces++
      if (p.type === 'ou' && p.owner === defender) king = { row: r, col: c }
    }
  }
  let nearKing = 0
  if (king) {
    for (let r = king.row - 2; r <= king.row + 2; r++) {
      for (let c = king.col - 2; c <= king.col + 2; c++) {
        if (r < 0 || r > 8 || c < 0 || c > 8 || (r === king.row && c === king.col)) continue
        if (state.board[r]![c]) nearKing++
      }
    }
  }
  return {
    boardPieces,
    attackerHand: countHand(state.capturedPieces[attacker]),
    defenderHand: countHand(state.capturedPieces[defender]),
    nearKing,
    rootChecks,
    nodes,
  }
}

/** 成・不成の違いを除いた手の形 */
function moveShape(m: number): number {
  return m & 0x3fff
}

function countShapes(moves: number[]): number {
  return new Set(moves.map(moveShape)).size
}

function applyAppMove(state: BoardState, move: Move, player: Player): BoardState {
  return move.type === 'move'
    ? appMakeMove(state, move.from, move.to, move.promote)
    : appMakeDrop(state, move.piece, move.to, player)
}

function sameMove(a: Move, b: Move): boolean {
  if (a.type !== b.type || a.to.row !== b.to.row || a.to.col !== b.to.col) return false
  if (a.type === 'drop' && b.type === 'drop') return a.piece === b.piece
  if (a.type === 'move' && b.type === 'move') {
    return a.from.row === b.from.row && a.from.col === b.from.col && a.promote === b.promote
  }
  return false
}

/**
 * 本手順を作る。攻め方はいちばん早く詰む手、玉方はいちばん長く粘る手（同じ長さならアプリの優先順で先の手）
 * 局面の数の上限なしで読む（アプリの玉方は上限つきなので、読み切れないときだけ違う手になりうる）
 */
function buildBookLine(solver: MateSolver, start: BoardState, n: number): LineMove[] {
  const pos = solver.pos
  const attacker = start.turn
  const defender: Player = attacker === 'sente' ? 'gote' : 'sente'
  let state = start
  let remaining = n
  let prevTo: { row: number; col: number } | null = null
  const line: LineMove[] = []
  const played: number[] = []
  try {
    while (remaining > 0) {
      const alternatives = countShapes(solver.matingMoves(remaining))
      const best = solver.fastestMatingMove(remaining)
      if (!best) throw new Error('book line: no mating move')
      const move = pos.toMove(best.move)
      line.push({ usi: toUsi(move), kif: toKif(move, attacker, prevTo, state), alternatives })
      state = applyAppMove(state, move, attacker)
      pos.doMove(best.move)
      played.push(best.move)
      prevTo = move.to
      remaining--
      if (remaining === 0 || appIsCheckmate(state, defender)) break

      const codes = appSortEvasions(state, defender).map(encodeMove)
      const longest = solver.longestDefense(codes, remaining - 1)
      if (!longest || (longest.complete && longest.mateIn === null)) {
        throw new Error('book line: defense escapes')
      }
      const defMove = longest.move
      const dm = pos.toMove(defMove)
      line.push({ usi: toUsi(dm), kif: toKif(dm, defender, prevTo, state) })
      state = applyAppMove(state, dm, defender)
      pos.doMove(defMove)
      played.push(defMove)
      prevTo = dm.to
      remaining--
    }
  } finally {
    for (let i = played.length - 1; i >= 0; i--) pos.undoMove(played[i]!)
  }
  return line
}

/**
 * アプリの詰将棋画面と同じ進め方で解く。
 * 攻め方はソルバーのいちばん早く詰む手、玉方はアプリの応手（lib/tsumeshogi/defense.ts の chooseDefense。
 * アプリと同じ局面の数・時間の上限で読む）。攻め方の手はアプリの判定（judgePlayerMove）で確かめる。
 * 手数以内に詰めば手順を、そうでなければ null を返す。stats に玉方が読んだ量を足していく。
 */
function simulateApp(
  solver: MateSolver,
  start: BoardState,
  n: number,
  stats: DefenseStats,
): LineMove[] | null {
  const pos = solver.pos
  const attacker = start.turn
  const defender: Player = attacker === 'sente' ? 'gote' : 'sente'
  let state = start
  let prevTo: { row: number; col: number } | null = null
  let plies = 0
  const line: LineMove[] = []
  const played: number[] = []
  try {
    while (plies < n) {
      const best = solver.fastestMatingMove(n - plies)
      if (!best) return null
      const move = pos.toMove(best.move)
      line.push({ usi: toUsi(move), kif: toKif(move, attacker, prevTo, state) })
      const next = applyAppMove(state, move, attacker)
      const judgement = appJudgePlayerMove(
        next,
        defender,
        move.type === 'drop' ? move.piece : undefined,
      )
      if (judgement === 'not_check' || judgement === 'drop_pawn_mate') return null
      pos.doMove(best.move)
      played.push(best.move)
      prevTo = move.to
      plies++
      if (judgement === 'mate') return line
      if (plies >= n) return null

      const t = performance.now()
      const defense = appChooseDefense(next, defender, n - plies - 1)
      const ms = performance.now() - t
      if (!defense) return null
      stats.decisions++
      stats.maxNodes = Math.max(stats.maxNodes, defense.nodes)
      stats.maxMs = Math.max(stats.maxMs, ms)
      if (!defense.complete) stats.incomplete++
      const evasion = defense.move
      const code = encodeMove(evasion)
      const back = pos.toMove(code)
      if (!sameMove(back, evasion)) throw new Error('move conversion mismatch')
      line.push({ usi: toUsi(evasion), kif: toKif(evasion, defender, prevTo, next) })
      state = applyAppMove(next, evasion, defender)
      pos.doMove(code)
      played.push(code)
      prevTo = evasion.to
      plies++
    }
    return null
  } finally {
    for (let i = played.length - 1; i >= 0; i--) pos.undoMove(played[i]!)
  }
}

/**
 * 元データの1行を調べる
 */
export function analyzeLine(
  rawLine: string,
  lineNumber: number,
  moveCount: number,
  options: AnalyzeOptions = {},
): Analysis {
  const sourceSfen = stripMoveNumber(rawLine)
  const base: Analysis = { line: lineNumber, sourceSfen, sfen: sourceSfen, moveCount, ok: false }
  let sfen: string
  let solver: MateSolver
  let start: BoardState
  try {
    sfen = options.toSente === false ? sourceSfen : toSenteToMove(sourceSfen)
    start = appParseSfen(sfen)
    solver = new MateSolver(sfen, { nodeLimit: options.nodeLimit })
  } catch {
    return { ...base, reject: 'parse_error' }
  }
  base.sfen = sfen

  try {
    // 2手短く詰むか（詰まないことを確かめる）→ その手数で詰むか
    const mate = solver.shortestMate(moveCount)
    const nodes = solver.nodes
    const rootChecks = solver.checkMoves(new Int32Array(700))
    const metrics = computeMetrics(start, rootChecks, nodes)
    if (mate === null) return { ...base, reject: 'not_mate', metrics }
    if (mate < moveCount) return { ...base, reject: 'shorter_mate', mateLength: mate, metrics }

    const firstMoveAlternatives = countShapes(solver.matingMoves(moveCount))
    const bookLine = buildBookLine(solver, start, moveCount)
    const attackerAlts = bookLine
      .filter((m) => m.alternatives !== undefined)
      .map((m) => m.alternatives!)
    const unique = attackerAlts.every((a) => a === 1)
    const uniqueExceptLast = attackerAlts.slice(0, -1).every((a) => a === 1)
    const defenseStats: DefenseStats = { decisions: 0, maxNodes: 0, maxMs: 0, incomplete: 0 }
    const appLine = simulateApp(solver, start, moveCount, defenseStats)
    const result: Analysis = {
      defenseStats,
      ...base,
      ok: appLine !== null,
      mateLength: mate,
      firstMoveAlternatives,
      bookLine,
      unique,
      uniqueExceptLast,
      metrics,
    }
    if (appLine) result.appLine = appLine
    else result.reject = 'app_failed'
    return result
  } catch (e) {
    if (e instanceof NodeLimitError) return { ...base, reject: 'node_limit' }
    throw e
  }
}
