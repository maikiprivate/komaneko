/**
 * 詰将棋の問題を、アプリと同じルールで確かめる（保存の前に管理画面で使う）
 *
 * - 局面の形（玉方の玉があるか、はじめから王手がかかっていないか、二歩、行き所のない駒）
 * - 本当にその手数で詰むか（短く詰む・詰まない・読み切れないはだめ）。アプリの玉方の応手で詰ませられるか
 *   → 問題選びのスクリプト（packages/api/scripts/tsumeshogi/analyze.ts の analyzeLine）をそのまま使う
 * - 正解手順（入力したとき）: 攻め方の手は王手で、残りの手数以内に詰むか。玉方の手はいちばん長く粘る手か。
 *   最後に詰んでいるか
 * - 余詰: 手順の攻め方の各手で、ほかにも残りの手数以内に詰ませられる手があるか
 *
 * 将棋エンジン（mateSolver）・盤・判定はアプリ（packages/app/lib）のものを使う。重いので Web Worker（verify.worker.ts）で動かす。
 */

import {
  type LineMove,
  analyzeLine,
  toKif,
  toUsi,
} from '../../../../api/scripts/tsumeshogi/analyze'
import { encodeMove } from '../../../../app/lib/cpu/engine/position'
import { applyMove } from '../../../../app/lib/shogi/moveGenerator'
import { isCheck, isCheckmate } from '../../../../app/lib/shogi/rules'
import { parseSfen } from '../../../../app/lib/shogi/sfen'
import type { BoardState, Move, PieceType, Player } from '../../../../app/lib/shogi/types'
import { chooseDefense } from '../../../../app/lib/tsumeshogi/defense'
import { judgePlayerMove } from '../../../../app/lib/tsumeshogi/judge'
import { MateSolver, SearchLimitError } from '../../../../app/lib/tsumeshogi/mateSolver'

export type { LineMove }

export type IssueLevel = 'error' | 'warning' | 'info'

export interface VerifyIssue {
  level: IssueLevel
  message: string
  /** 何手目の話か（1 始まり） */
  ply?: number
  /** 警告の種類（一覧のバッジに使う）。alternative = 余詰、futile = 無駄合の疑い */
  kind?: 'alternative' | 'futile'
}

export interface VerifyResult {
  /** error がない */
  ok: boolean
  issues: VerifyIssue[]
  /** 最短で詰む手数（詰まない・読めないときは null） */
  mateLength: number | null
  /** 将棋エンジンの手順（攻め方はいちばん早く詰む手、玉方はいちばん長く粘る手）。詰まなければ空 */
  bookLine: LineMove[]
  /** 入力した正解手順を表記にしたもの（読めたところまで） */
  solutionLine: LineMove[]
  /** 読んだ局面の数 */
  nodes: number
}

export interface VerifyOptions {
  /** 読む局面の数の上限（既定 200万） */
  nodeLimit?: number
}

/** SFEN の形（盤・手番・持ち駒。手数は省略可）。API の tsumeshogiSfenSchema と同じ */
export const SFEN_PATTERN =
  /^[1-9+a-zA-Z]+(\/[1-9+a-zA-Z]+){8} [bw] (-|([0-9]*[RBGSNLPrbgsnlp])+)( [0-9]+)?$/

const USI_TO_PIECE: Record<string, PieceType> = {
  P: 'fu',
  L: 'kyo',
  N: 'kei',
  S: 'gin',
  G: 'kin',
  B: 'kaku',
  R: 'hi',
}

function usiSquare(file: string, rank: string): { row: number; col: number } {
  return { row: rank.charCodeAt(0) - 97, col: 9 - Number(file) }
}

/** USI の1手を盤の手にする。形がちがう・動かす駒がなければ null（合法かは見ない） */
export function parseUsi(usi: string, state: BoardState): Move | null {
  const drop = /^([PLNSGBR])\*([1-9])([a-i])$/.exec(usi)
  if (drop)
    return { type: 'drop', piece: USI_TO_PIECE[drop[1]!]!, to: usiSquare(drop[2]!, drop[3]!) }
  const move = /^([1-9])([a-i])([1-9])([a-i])(\+?)$/.exec(usi)
  if (!move) return null
  const from = usiSquare(move[1]!, move[2]!)
  const piece = state.board[from.row]?.[from.col]
  if (!piece) return null
  return {
    type: 'move',
    from,
    to: usiSquare(move[3]!, move[4]!),
    piece: piece.type,
    promote: move[5] === '+',
  }
}

function opponent(p: Player): Player {
  return p === 'sente' ? 'gote' : 'sente'
}

/** 成・不成の違いを除いた手の形（analyze.ts と同じ） */
function moveShape(code: number): number {
  return code & 0x3fff
}

// =============================================================================
// 局面の形
// =============================================================================

function checkPosition(state: BoardState): VerifyIssue[] {
  const issues: VerifyIssue[] = []
  const attacker = state.turn
  const defender = opponent(attacker)
  let defenderKings = 0
  let attackerKings = 0
  const pawnFiles: Record<Player, number[]> = { sente: Array(9).fill(0), gote: Array(9).fill(0) }
  const deadPieces: string[] = []

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = state.board[r]![c]
      if (!p) continue
      if (p.type === 'ou') {
        if (p.owner === defender) defenderKings++
        else attackerKings++
      }
      if (p.type === 'fu') pawnFiles[p.owner][c]!++
      // 先手から見た段（後手は逆さ）
      const rank = p.owner === 'sente' ? r : 8 - r
      if ((p.type === 'fu' || p.type === 'kyo') && rank === 0) deadPieces.push(`${9 - c}${r + 1}`)
      if (p.type === 'kei' && rank <= 1) deadPieces.push(`${9 - c}${r + 1}`)
    }
  }

  const side = (p: Player) => (p === 'sente' ? '先手' : '後手')
  if (defenderKings !== 1) {
    issues.push({
      level: 'error',
      message: `玉方（${side(defender)}）の玉が${defenderKings === 0 ? 'ありません' : '2枚以上あります'}`,
    })
  }
  if (attackerKings > 1) issues.push({ level: 'error', message: '攻め方の玉が2枚以上あります' })
  for (const owner of ['sente', 'gote'] as const) {
    const files = pawnFiles[owner].map((n, c) => (n > 1 ? 9 - c : 0)).filter((f) => f > 0)
    if (files.length > 0) {
      issues.push({ level: 'error', message: `${side(owner)}が二歩です（${files.join('・')}筋）` })
    }
  }
  if (deadPieces.length > 0) {
    issues.push({
      level: 'error',
      message: `行き所のない駒があります（${deadPieces.join('・')}）`,
    })
  }
  if (defenderKings === 1 && isCheck(state.board, defender)) {
    issues.push({
      level: 'error',
      message: 'はじめの局面で、もう玉方に王手がかかっています（攻め方の手番で王手はありえません）',
    })
  }
  return issues
}

// =============================================================================
// 手順をたどる
// =============================================================================

interface Walker {
  solver: MateSolver
  state: BoardState
  played: number[]
  prevTo: { row: number; col: number } | null
}

function legalCodes(solver: MateSolver): Set<number> {
  const buf = new Int32Array(700)
  const n = solver.legalMoves(buf)
  return new Set(Array.from(buf.subarray(0, n)))
}

function play(w: Walker, move: Move, code: number) {
  w.state = applyMove(w.state, move)
  w.solver.pos.doMove(code)
  w.played.push(code)
  w.prevTo = move.to
}

function undoAll(w: Walker) {
  for (let i = w.played.length - 1; i >= 0; i--) w.solver.pos.undoMove(w.played[i]!)
  w.played = []
}

/**
 * 攻め方の手番で、ほかの詰ませ方（余詰）を調べる。
 * 指した手と形のちがう（成・不成の違いは同じとみなす）、残りの手数以内に詰ませられる手の表記を返す
 */
function otherMatingMoves(w: Walker, playedCode: number, remaining: number): string[] {
  const attacker = w.state.turn
  const shapes = new Map<number, number>()
  for (const code of w.solver.matingMoves(remaining)) {
    const shape = moveShape(code)
    if (shape !== moveShape(playedCode) && !shapes.has(shape)) shapes.set(shape, code)
  }
  return [...shapes.values()].map((code) =>
    toKif(w.solver.pos.toMove(code), attacker, w.prevTo, w.state),
  )
}

/** 余詰の注意を足す（最後の1手は、アプリがどの詰ませ方でも正解にするので info） */
function pushAlternatives(
  issues: VerifyIssue[],
  ply: number,
  kif: string,
  others: string[],
  isLast: boolean,
) {
  if (others.length === 0) return
  const list =
    others.slice(0, 5).join('、') + (others.length > 5 ? ` ほか${others.length - 5}手` : '')
  if (isLast) {
    issues.push({
      level: 'info',
      ply,
      message: `${ply}手目 ${kif}: 最後の1手はほかにも詰ませ方があります（${list}）。アプリはどれでも正解にします`,
    })
  } else {
    issues.push({
      level: 'warning',
      kind: 'alternative',
      ply,
      message: `${ply}手目 ${kif}: ほかの手でも詰みます（余詰: ${list}）`,
    })
  }
}

/**
 * 玉方の手番（王手されている。残り plies 手、玉方の手を含む）で、合駒（玉が動かず、駒も取らない応手）を
 * しないとしたら、2手以上短く詰むか。合駒以外の応手がなければ、その王手で詰んでいるので true
 */
function shorterWithoutBlocks(node: BoardState, plies: number, nodeLimit: number | undefined) {
  const defender = node.turn
  const solver = new MateSolver(node, { nodeLimit })
  const buf = new Int32Array(700)
  const n = solver.legalMoves(buf)
  for (let k = 0; k < n; k++) {
    const move = solver.pos.toMove(buf[k]!)
    const moverPiece = move.type === 'move' ? node.board[move.from.row]![move.from.col] : null
    const isKingMove = moverPiece?.type === 'ou'
    const isCapture = !!node.board[move.to.row]![move.to.col]
    if (!isKingMove && !isCapture) continue // 合駒
    const after = applyMove(node, move)
    if (plies - 3 < 1) return false
    if (!new MateSolver({ ...after, turn: opponent(defender) }, { nodeLimit }).attack(plies - 3)) {
      return false
    }
  }
  return true
}

/**
 * 無駄合の疑い: 玉方が駒を打って合駒をし、攻め方がすぐその駒を取ったとき。
 * 詰将棋のルールでは、取られるだけの合駒（無駄合）は手数に数えない。数えないと、もっと短い手数の問題に
 * なっていることがある（本当に無駄合かは、取った駒が詰みに役立つかなどで人が判断する）
 */
function pushFutileInterposition(
  issues: VerifyIssue[],
  defenderPly: number,
  defenderNode: BoardState | null,
  moveCount: number,
  defenderMove: Move | null,
  defenderKif: string,
  attackerMove: Move,
  beforeCapture: BoardState,
  remainingAfterCapture: number,
  nodeLimit: number | undefined,
) {
  if (!defenderNode || !defenderMove || defenderMove.type !== 'drop') return
  if (defenderMove.to.row !== attackerMove.to.row || defenderMove.to.col !== attackerMove.to.col) {
    return
  }
  // 合駒をしなければ（玉が逃げる・王手の駒を取る応手だけなら）もっと短く詰むか
  try {
    if (!shorterWithoutBlocks(defenderNode, moveCount - defenderPly + 1, nodeLimit)) return
  } catch (e) {
    if (e instanceof SearchLimitError) return
    throw e
  }
  // 取った駒を使わなくても、同じ手数で詰むか（使うなら、意味のある合駒）
  const attacker = beforeCapture.turn
  const defender = opponent(attacker)
  const after = applyMove(beforeCapture, attackerMove)
  const hand = { ...after.capturedPieces[attacker] }
  const piece = defenderMove.piece
  if ((hand[piece] ?? 0) > 0) hand[piece] = (hand[piece] ?? 0) - 1
  if (!hand[piece]) delete hand[piece]
  const withoutPiece: BoardState = {
    ...after,
    capturedPieces: { ...after.capturedPieces, [attacker]: hand },
    turn: defender,
  }
  let stillMates: boolean
  try {
    stillMates =
      remainingAfterCapture < 2
        ? isCheckmate(withoutPiece, defender)
        : new MateSolver(withoutPiece, { nodeLimit }).defend(remainingAfterCapture)
  } catch (e) {
    if (e instanceof SearchLimitError) return
    throw e
  }
  if (!stillMates) return
  issues.push({
    level: 'warning',
    kind: 'futile',
    ply: defenderPly,
    message: `${defenderPly}手目 ${defenderKif}: 取られるだけの合駒（無駄合）の疑いがあります（合駒をしなければもっと短く詰み、取った駒を使わなくても詰みます）。詰将棋のルールでは無駄合を手数に数えないので、表示より短い手数の問題になっている可能性があります`,
  })
}

/**
 * 入力した正解手順を確かめる。余詰の注意もこの手順に沿って出す
 */
function checkSolution(
  sfen: string,
  moveCount: number,
  solution: string[],
  nodeLimit: number | undefined,
  issues: VerifyIssue[],
): LineMove[] {
  const line: LineMove[] = []
  if (solution.length !== moveCount) {
    issues.push({
      level: 'error',
      message: `正解手順が${solution.length}手です（${moveCount}手詰めなので${moveCount}手にしてください）`,
    })
  }
  const start = parseSfen(sfen)
  const attacker = start.turn
  const defender = opponent(attacker)
  const w: Walker = {
    solver: new MateSolver(start, { nodeLimit }),
    state: start,
    played: [],
    prevTo: null,
  }
  let prevMove: Move | null = null
  let prevNode: BoardState | null = null
  try {
    for (let i = 0; i < solution.length; i++) {
      if (i > 0) {
        prevNode = applyUsis(start, solution.slice(0, i - 1))
        prevMove = parseUsi(solution[i - 1]!, prevNode)
      }
      const ply = i + 1
      const remaining = moveCount - i
      const isAttacker = i % 2 === 0
      const mover = isAttacker ? attacker : defender
      const move = parseUsi(solution[i]!, w.state)
      if (!move) {
        issues.push({
          level: 'error',
          ply,
          message: `${ply}手目「${solution[i]}」が読めないか、動かす駒がありません`,
        })
        return line
      }
      const code = encodeMove(move)
      if (!legalCodes(w.solver).has(code)) {
        issues.push({ level: 'error', ply, message: `${ply}手目 ${solution[i]}: 指せない手です` })
        return line
      }
      const kif = toKif(move, mover, w.prevTo, w.state)
      line.push({ usi: toUsi(move), kif })

      if (isAttacker) {
        if (i > 0) {
          pushFutileInterposition(
            issues,
            i,
            prevNode,
            moveCount,
            prevMove,
            line[i - 1]!.kif,
            move,
            w.state,
            moveCount - i - 1,
            nodeLimit,
          )
        }
        const after = applyMove(w.state, move)
        const judgement = judgePlayerMove(
          after,
          defender,
          move.type === 'drop' ? move.piece : undefined,
        )
        if (judgement === 'not_check') {
          issues.push({ level: 'error', ply, message: `${ply}手目 ${kif}: 王手ではありません` })
          return line
        }
        if (judgement === 'drop_pawn_mate') {
          issues.push({ level: 'error', ply, message: `${ply}手目 ${kif}: 打ち歩詰めの反則です` })
          return line
        }
        const mating = new Set(w.solver.matingMoves(remaining))
        if (!mating.has(code)) {
          issues.push({
            level: 'error',
            ply,
            message: `${ply}手目 ${kif}: この手では残り${remaining}手以内に詰みません`,
          })
          return line
        }
        pushAlternatives(issues, ply, kif, otherMatingMoves(w, code, remaining), remaining === 1)
        play(w, move, code)
        if (judgement === 'mate') {
          if (ply < solution.length) {
            issues.push({
              level: 'error',
              ply,
              message: `${ply}手目 ${kif} で詰んでいます。手順が長すぎます`,
            })
          }
          return line
        }
      } else {
        // 玉方: いちばん長く粘る手か（アプリの玉方と同じ選び方で、上限を大きくして読み切る）
        const best = chooseDefense(w.state, defender, remaining - 1, {
          nodeLimit: nodeLimit ?? 2_000_000,
          timeLimitMs: 20_000,
        })
        const bestKif = best ? toKif(best.move, defender, w.prevTo, w.state) : ''
        play(w, move, code)
        const mateAfter = w.solver.shortestMate(remaining - 1)
        if (mateAfter === null) {
          issues.push({
            level: 'error',
            ply,
            message: `${ply}手目 ${kif}: この応手で詰まなくなります（逃れ）`,
          })
          return line
        }
        if (best && best.mateIn !== null && mateAfter < best.mateIn) {
          issues.push({
            level: 'error',
            ply,
            message: `${ply}手目 ${kif}: 玉方にはもっと長く粘る手があります（${bestKif}）`,
          })
          return line
        }
        if (best && encodeMove(best.move) !== code) {
          issues.push({
            level: 'info',
            ply,
            message: `${ply}手目 ${kif}: アプリの玉方は同じだけ粘る ${bestKif} を指します`,
          })
        }
      }
    }
    if (solution.length === moveCount && !isCheckmate(w.state, defender)) {
      issues.push({ level: 'error', message: '正解手順の最後で詰んでいません' })
    }
  } finally {
    undoAll(w)
  }
  return line
}

/** 将棋エンジンの手順に沿って余詰を調べる（正解手順を入力していないとき） */
function checkBookLineAlternatives(
  sfen: string,
  moveCount: number,
  bookLine: LineMove[],
  nodeLimit: number | undefined,
  issues: VerifyIssue[],
) {
  const start = parseSfen(sfen)
  const w: Walker = {
    solver: new MateSolver(start, { nodeLimit }),
    state: start,
    played: [],
    prevTo: null,
  }
  let prevMove: Move | null = null
  let prevNode: BoardState | null = null
  try {
    for (let i = 0; i < bookLine.length; i++) {
      const move = parseUsi(bookLine[i]!.usi, w.state)!
      const code = encodeMove(move)
      if (i % 2 === 0) {
        if (i > 0) {
          pushFutileInterposition(
            issues,
            i,
            prevNode,
            moveCount,
            prevMove,
            bookLine[i - 1]!.kif,
            move,
            w.state,
            moveCount - i - 1,
            nodeLimit,
          )
        }
        const remaining = moveCount - i
        pushAlternatives(
          issues,
          i + 1,
          bookLine[i]!.kif,
          otherMatingMoves(w, code, remaining),
          i === bookLine.length - 1,
        )
      }
      prevNode = w.state
      play(w, move, code)
      prevMove = move
    }
  } finally {
    undoAll(w)
  }
}

// =============================================================================
// まとめて確かめる
// =============================================================================

/**
 * 詰将棋の問題を確かめる
 *
 * @param sfen 局面（攻め方の手番）
 * @param moveCount 手数
 * @param solution 正解手順（USI）。空なら、将棋エンジンの手順で余詰だけを見る
 */
export function verifyTsumeshogi(
  sfen: string,
  moveCount: number,
  solution: string[] = [],
  options: VerifyOptions = {},
): VerifyResult {
  const issues: VerifyIssue[] = []
  const empty = (nodes = 0): VerifyResult => ({
    ok: false,
    issues,
    mateLength: null,
    bookLine: [],
    solutionLine: [],
    nodes,
  })

  let state: BoardState
  try {
    if (!SFEN_PATTERN.test(sfen.trim())) throw new Error('invalid sfen')
    state = parseSfen(sfen)
    if (state.board.length !== 9 || state.board.some((row) => row?.length !== 9)) {
      throw new Error('invalid board')
    }
  } catch {
    issues.push({ level: 'error', message: 'SFEN を読めません' })
    return empty()
  }
  issues.push(...checkPosition(state))
  if (issues.some((i) => i.level === 'error')) return empty()

  const analysis = analyzeLine(sfen, 0, moveCount, { toSente: false, nodeLimit: options.nodeLimit })
  const nodes = analysis.metrics?.nodes ?? 0
  const mateLength = analysis.mateLength ?? null
  switch (analysis.reject) {
    case 'parse_error':
      issues.push({ level: 'error', message: 'SFEN を読めません' })
      return empty(nodes)
    case 'not_mate':
      issues.push({ level: 'error', message: `${moveCount}手以内では詰みません` })
      return empty(nodes)
    case 'shorter_mate':
      issues.push({
        level: 'error',
        message: `${analysis.mateLength}手で詰みます（${moveCount}手詰めより短い）。手数を${analysis.mateLength}手にするか、局面を直してください`,
      })
      return { ...empty(nodes), mateLength }
    case 'node_limit':
      issues.push({
        level: 'error',
        message: '読み切れませんでした（局面が複雑すぎます。駒を減らすか、手数を短くしてください）',
      })
      return empty(nodes)
    case 'app_failed':
      issues.push({
        level: 'error',
        message:
          'アプリの詰将棋画面の玉方（読む量に上限があります）の応手だと、手数以内に詰ませられません',
      })
      break
  }
  const bookLine = analysis.bookLine ?? []

  let solutionLine: LineMove[] = []
  try {
    if (solution.length > 0) {
      solutionLine = checkSolution(sfen, moveCount, solution, options.nodeLimit, issues)
    } else {
      checkBookLineAlternatives(sfen, moveCount, bookLine, options.nodeLimit, issues)
      issues.push({
        level: 'info',
        message: '正解手順が未入力です（余詰は将棋エンジンが読んだ手順に沿って調べました）',
      })
    }
  } catch (e) {
    if (!(e instanceof SearchLimitError)) throw e
    issues.push({ level: 'error', message: '手順を調べる途中で読み切れませんでした' })
  }

  return {
    ok: !issues.some((i) => i.level === 'error'),
    issues,
    mateLength,
    bookLine,
    solutionLine,
    nodes,
  }
}

/**
 * USI の手順を日本語の表記にする（読めない手・動かす駒のない手からあとは USI のまま）
 */
export function toKifLine(sfen: string, usis: string[]): string[] {
  let state: BoardState
  try {
    state = parseSfen(sfen)
  } catch {
    return usis
  }
  const attacker = state.turn
  let prevTo: { row: number; col: number } | null = null
  const out: string[] = []
  for (let i = 0; i < usis.length; i++) {
    const move = parseUsi(usis[i]!, state)
    if (!move) return [...out, ...usis.slice(i)]
    out.push(toKif(move, i % 2 === 0 ? attacker : opponent(attacker), prevTo, state))
    state = applyMove(state, move)
    prevTo = move.to
  }
  return out
}

/** はじめの局面から USI の手を順に指した局面（読めない手があればそこまで） */
function applyUsis(start: BoardState, usis: string[]): BoardState {
  let state = start
  for (const usi of usis) {
    const move = parseUsi(usi, state)
    if (!move) break
    state = applyMove(state, move)
  }
  return state
}
