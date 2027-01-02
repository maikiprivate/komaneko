/**
 * 管理画面「駒塾の中身」ページの表示用の変換
 *
 * - 正解の手順を棋譜の表記（▲7六歩 △同歩 など）にする
 * - 盤の図（BoardDiagram）を盤の重ね描きの形にする
 * - レッスンのまとめ（ステップ数・ハートを使うか）
 *
 * 画面は読むだけ。ここの関数は副作用なし。
 */

import {
  type BoardDiagram,
  type LessonStepType,
  countLessonSteps,
  defaultLessonHeartCost,
  isLessonHeartCost,
  isPassMove,
  lessonHeartCost,
  normalizeMoveTree,
} from '@komaneko/shared'

import type { DiagramOverlay } from '../../components/shogi/ShogiBoard'
import { canPromote, makeDrop, makeMove } from '../shogi/moveGenerator'
import { parseSfen } from '../shogi/sfen'
import type { BoardState, PieceType, Player, Position } from '../shogi/types'
import { PIECE_NAMES, SFEN_TO_PIECE } from '../shogi/types'
import { squareToPosition } from './lectureStep'

// =============================================================================
// 棋譜の表記
// =============================================================================

const RANK_KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

/** 棋譜の1手 */
export interface KifuMove {
  /** 表示（例: "▲7六歩"、"△同歩"、"△（指さない）"） */
  label: string
  /** 自分（問題を解く人）の手か */
  isPlayer: boolean
  /** 相手が指さない手か */
  isPass: boolean
  /** その手番で出す指示文（自分の手だけ） */
  instruction?: string
  /** この手を指して正解したときの解説（自分の手だけ。正解ごとの解説） */
  explanation?: string
  /** 盤に合わない手（駒がない・持ち駒がない・形が違う）。label は元の SFEN をそのまま出す */
  invalid?: boolean
}

/** 先手 ▲ / 後手 △ */
function turnMark(player: Player): string {
  return player === 'sente' ? '▲' : '△'
}

function otherPlayer(player: Player): Player {
  return player === 'sente' ? 'gote' : 'sente'
}

/** SFEN のマス（"7g"）を盤の位置に */
function sfenSquareToPosition(file: string, rank: string): Position | null {
  const f = Number(file)
  const r = rank.charCodeAt(0) - 'a'.charCodeAt(0) + 1
  if (!(f >= 1 && f <= 9 && r >= 1 && r <= 9)) return null
  return { row: r - 1, col: 9 - f }
}

/** 盤の位置を棋譜のマス（"7六"）に */
export function positionToKifuSquare(pos: Position): string {
  return `${9 - pos.col}${RANK_KANJI[pos.row]}`
}

/** 駒の名前（棋譜では王・玉を「玉」に、成香などはそのまま） */
function pieceLabel(type: PieceType, owner: Player): string {
  if (type === 'ou') return owner === 'sente' ? '玉' : '王'
  return PIECE_NAMES[type]
}

/** 1手を指したあとの局面と表記。盤に合わないときは null */
function applyKifuMove(
  state: BoardState,
  move: string,
  mover: Player,
  previousTo: Position | null,
): { state: BoardState; text: string; to: Position } | null {
  // 駒打ち（"P*5e"）
  const drop = /^([PLNSGBR])\*([1-9])([a-i])$/.exec(move)
  if (drop) {
    const pieceType = SFEN_TO_PIECE[drop[1]]
    const to = sfenSquareToPosition(drop[2], drop[3])
    if (!pieceType || !to) return null
    if (!state.capturedPieces[mover][pieceType] || state.board[to.row][to.col]) return null
    const next = makeDrop({ ...state, turn: mover }, pieceType, to, mover)
    return { state: next, text: `${positionToKifuSquare(to)}${PIECE_NAMES[pieceType]}打`, to }
  }

  // 移動（"7g7f" / "8h2b+"）
  const m = /^([1-9])([a-i])([1-9])([a-i])(\+?)$/.exec(move)
  if (!m) return null
  const from = sfenSquareToPosition(m[1], m[2])
  const to = sfenSquareToPosition(m[3], m[4])
  if (!from || !to) return null
  const piece = state.board[from.row][from.col]
  if (!piece || piece.owner !== mover) return null
  const target = state.board[to.row][to.col]
  if (target && target.owner === mover) return null

  const promoted = m[5] === '+'
  const promotable = canPromote(piece.type, from, to, mover)
  if (promoted && !promotable) return null

  const square =
    previousTo && previousTo.row === to.row && previousTo.col === to.col
      ? '同'
      : positionToKifuSquare(to)
  const suffix = promoted ? '成' : promotable ? '不成' : ''
  const next = makeMove({ ...state, turn: mover }, from, to, promoted)
  return { state: next, text: `${square}${pieceLabel(piece.type, mover)}${suffix}`, to }
}

/**
 * 正解の手順（1本）を棋譜の表記にする
 *
 * - 最初の手は自分の手番（playerTurn）。以降は自分・相手が交互
 * - "pass" は相手が指さない手（「（指さない）」）
 * - 盤に合わない手があれば、その手から先は SFEN のまま invalid で返す
 */
export function formatMoveSequence(
  sfen: string,
  playerTurn: 'black' | 'white',
  sequence: ReadonlyArray<{ move: string; instruction?: string; explanation?: string }>,
): KifuMove[] {
  const player: Player = playerTurn === 'white' ? 'gote' : 'sente'
  let state: BoardState | null = parseSfen(sfen)
  let previousTo: Position | null = null
  let mover = player

  return sequence.map((step, index) => {
    const isPlayer = index % 2 === 0
    const base = {
      isPlayer,
      ...(isPlayer && step.instruction && { instruction: step.instruction }),
      ...(isPlayer && step.explanation && { explanation: step.explanation }),
    }
    const current = mover
    mover = otherPlayer(mover)

    if (isPassMove(step.move)) {
      return { ...base, label: `${turnMark(current)}（指さない）`, isPass: true }
    }

    const result = state ? applyKifuMove(state, step.move, current, previousTo) : null
    if (!result) {
      state = null
      return {
        ...base,
        label: `${turnMark(current)}${step.move || '？'}`,
        isPass: false,
        invalid: true,
      }
    }
    state = result.state
    previousTo = result.to
    return { ...base, label: `${turnMark(current)}${result.text}`, isPass: false }
  })
}

/** moveTree のすべての正解手順を棋譜の表記にする */
export function formatMoveTree(
  sfen: string,
  playerTurn: 'black' | 'white',
  moveTree: unknown,
): KifuMove[][] {
  return normalizeMoveTree(moveTree)
    .filter((path) => path.length > 0)
    .map((path) => formatMoveSequence(sfen, playerTurn, path))
}

/** 正解ごとの解説（1つ） */
export interface AnswerExplanation {
  /** その解説が出る手までの手順（例: "▲4一飛成 △3一銀 ▲同龍"） */
  moves: string
  text: string
}

/**
 * 正解ごとの解説を並べる（同じ手は1つにまとめる）
 *
 * 書いてある手までの手順を添える。どの手順で出るかは findPathExplanation と同じ
 * （手順のいちばん後ろの解説が勝つ）。
 */
export function listAnswerExplanations(sequences: ReadonlyArray<ReadonlyArray<KifuMove>>) {
  const seen = new Set<string>()
  const result: AnswerExplanation[] = []
  for (const seq of sequences) {
    seq.forEach((m, j) => {
      if (!m.isPlayer || !m.explanation) return
      const moves = seq
        .slice(0, j + 1)
        .map((x) => x.label)
        .join(' ')
      if (seen.has(moves)) return
      seen.add(moves)
      result.push({ moves, text: m.explanation })
    })
  }
  return result
}

/**
 * ヒントで光る駒（アプリは最初の手の駒を光らせる）
 *
 * 例: "7七の銀"、"持ち駒の歩"。読めないときは null
 */
export function describeHint(sfen: string, moveTree: unknown): string | null {
  const first = normalizeMoveTree(moveTree)[0]?.[0]?.move
  if (!first) return null
  const drop = /^([PLNSGBR])\*[1-9][a-i]$/.exec(first)
  if (drop) {
    const type = SFEN_TO_PIECE[drop[1]]
    return type ? `持ち駒の${PIECE_NAMES[type]}` : null
  }
  const m = /^([1-9])([a-i])[1-9][a-i]\+?$/.exec(first)
  if (!m) return null
  const from = sfenSquareToPosition(m[1], m[2])
  if (!from) return null
  const piece = parseSfen(sfen).board[from.row]?.[from.col]
  if (!piece) return null
  return `${positionToKifuSquare(from)}の${pieceLabel(piece.type, piece.owner)}`
}

// =============================================================================
// 盤の図
// =============================================================================

/** 盤の図を盤の重ね描きの形にする（読めないマスは落とす） */
export function diagramToOverlay(diagram: BoardDiagram): DiagramOverlay {
  return {
    range: diagram.range,
    highlights: (diagram.highlights ?? []).flatMap((h) => {
      const pos = squareToPosition(h.square)
      return pos ? [{ pos, tone: h.tone }] : []
    }),
    arrows: (diagram.arrows ?? []).flatMap((a) => {
      const from = squareToPosition(a.from)
      const to = squareToPosition(a.to)
      return from && to ? [{ from, to }] : []
    }),
  }
}

/** 図の範囲を「9〜6筋・一〜四段」の表記に。盤全体なら null */
export function describeDiagramRange(diagram: BoardDiagram): string | null {
  const r = diagram.range
  if (!r) return null
  if (r.fileMin === 1 && r.fileMax === 9 && r.rankMin === 1 && r.rankMax === 9) return null
  return `${r.fileMax}〜${r.fileMin}筋・${RANK_KANJI[r.rankMin - 1]}〜${RANK_KANJI[r.rankMax - 1]}段`
}

/** マスの一覧を「7六・7七」の表記に */
export function formatSquares(squares: string[]): string {
  return squares
    .map((s) => {
      const pos = squareToPosition(s)
      return pos ? positionToKifuSquare(pos) : s
    })
    .join('・')
}

// =============================================================================
// レッスンのまとめ
// =============================================================================

export const STEP_TYPE_LABELS: Record<LessonStepType, string> = {
  slide: '説明',
  quiz: 'クイズ',
  move: '指す問題',
  match: '対局',
}

/** レッスンのまとめ（ステップ数・種類ごとの数・ハートの数） */
export function summarizeLesson(
  steps: ReadonlyArray<{ type?: unknown }>,
  /** レッスンの種類（おさらい = review は、決めていなければハートを使わない） */
  kind?: unknown,
  /** 管理画面で決めたハートの数（null・なしは自動） */
  heartCost?: unknown,
): {
  total: number
  counts: Record<LessonStepType, number>
  /** 完了で使うハートの数 */
  heartCost: number
  usesHearts: boolean
  /** 「説明 3・クイズ 1・指す問題 2」（0 の種類は出さない） */
  countsText: string
} {
  const counts = countLessonSteps(steps)
  const order: LessonStepType[] = ['slide', 'quiz', 'move', 'match']
  const cost = lessonHeartCost(steps, kind, heartCost)
  return {
    total: steps.length,
    counts,
    heartCost: cost,
    usesHearts: cost > 0,
    countsText: order
      .filter((t) => counts[t] > 0)
      .map((t) => `${STEP_TYPE_LABELS[t]} ${counts[t]}`)
      .join('・'),
  }
}

/**
 * レッスンのハートの数の表示（一覧・ダイアログ）
 *
 * - 決めた数: 「ハート 2」
 * - 自動: 「ハート 1（自動）」
 */
export function heartCostLabel(
  steps: ReadonlyArray<{ type?: unknown }>,
  kind: unknown,
  heartCost: unknown,
): string {
  if (isLessonHeartCost(heartCost)) return `ハート ${heartCost}`
  return `ハート ${defaultLessonHeartCost(steps, kind)}（自動）`
}

// =============================================================================
// 盤の切り出し（プレビューの小さな盤）
// =============================================================================

/** 盤の1マス（表示の位置と、元の盤面の位置） */
export interface GridCell {
  /** 表示の行・列（0 から） */
  displayRow: number
  displayCol: number
  /** 元の盤面の位置（row 0 = 一段目、col 0 = 9筋） */
  pos: Position
}

/**
 * 表示する範囲のマスを、表示の順に並べる
 *
 * - 先手から見る: 左が大きい筋、上が一段目
 * - 後手から見る: 左が1筋、上が九段目
 * - range を省略すると盤全体
 *
 * files / ranks は表示の順の筋・段（盤の上と右に出す数字）。
 */
export function buildBoardGrid(
  range: { fileMin: number; fileMax: number; rankMin: number; rankMax: number } | undefined,
  perspective: Player = 'sente',
): { files: number[]; ranks: number[]; cells: GridCell[] } {
  const r = range ?? { fileMin: 1, fileMax: 9, rankMin: 1, rankMax: 9 }
  const files: number[] = []
  for (let f = r.fileMax; f >= r.fileMin; f--) files.push(f)
  const ranks: number[] = []
  for (let k = r.rankMin; k <= r.rankMax; k++) ranks.push(k)
  if (perspective === 'gote') {
    files.reverse()
    ranks.reverse()
  }
  const cells: GridCell[] = []
  ranks.forEach((rank, displayRow) => {
    files.forEach((file, displayCol) => {
      cells.push({ displayRow, displayCol, pos: { row: rank - 1, col: 9 - file } })
    })
  })
  return { files, ranks, cells }
}

/** 段の漢数字 */
export function rankToKanji(rank: number): string {
  return RANK_KANJI[rank - 1] ?? String(rank)
}
