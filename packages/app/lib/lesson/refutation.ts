/**
 * 間違えた手を「とがめる」相手の手
 *
 * レッスンで間違えた手のあと、相手（後手）にとっていちばん良い手を浅い読みで1つ選び、
 * それが意味のある手（こちらの駒を取る、ねらわれた駒を逃がす、王手を防ぐ・玉が逃げる、詰みを防ぐ、守る）なら、
 * 盤で指して見せてから×を出す。意味のある手がなければ null（今まで通りすぐ×）。
 *
 * 選び方（乱数なし）:
 * - 応手 r の点 = r で取ったこちらの駒の価値 − r のあとこちらが次の1手で得られるいちばん大きい得
 *   （取り合いまで読む。こちらが詰ませられるなら 1000。lib/shogi/material.ts）
 * - 点がいちばん大きい手。同じ点なら、取る駒の価値が大きい手、手の文字（USI）の順で先の手
 * - 意味のある手: 相手が王手されている（どの手も王手を防ぐ手）か、何も指さなかったとき（点 = −こちらの得）より点が大きい手。
 *   ただし正解の手を指しても同じ手で同じくらい得できる手（前から取られる形だった駒を取る、など）は、間違えたせいではないので選ばない
 */

import {
  MATE_GAIN,
  applyFor,
  bestMoveGain,
  moveGain,
  opponentOf,
  takenValue,
} from '@/lib/shogi/material'
import { makeDrop, makeMove } from '@/lib/shogi/moveGenerator'
import { getAllLegalMoves, isCheck, isCheckmate } from '@/lib/shogi/rules'
import type { BoardState, Move, PieceType, Player } from '@/lib/shogi/types'
import type { SequenceMove } from '@/mocks/lessonData'

/** 起きたことの種類（一言の文を選ぶ） */
export type RefutationKind =
  | 'mate' // こちらの玉が詰まされた
  | 'king-capture' // こちらの玉を取られた（王手をほうっておいた・利きに玉を動かした）
  | 'recapture' // 取った駒を取り返された
  | 'capture' // こちらの駒を取られた
  | 'king-escape' // 相手の玉が逃げた
  | 'block' // 王手を合い駒で防がれた
  | 'escape' // ねらった駒に逃げられた
  | 'prevent-mate' // 詰みを防がれた
  | 'defend' // ねらった駒を守られた

export interface Refutation {
  /** 相手の手 */
  move: Move
  kind: RefutationKind
  /** 駒猫の一言 */
  message: string
}

/** 一言に使う駒の名前 */
const PIECE_LABELS: Record<PieceType, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛車',
  ou: '玉',
  to: 'と金',
  narikyo: '成香',
  narikei: '成桂',
  narigin: '成銀',
  uma: '馬',
  ryu: '龍',
}

export function pieceLabel(type: PieceType): string {
  return PIECE_LABELS[type]
}

/** 種類ごとの一言 */
export function refutationMessage(
  kind: RefutationKind,
  pieces: { theirs: PieceType; mine?: PieceType; drop?: boolean; leftInCheck?: boolean },
): string {
  const theirs = pieceLabel(pieces.theirs)
  const mine = pieces.mine ? pieceLabel(pieces.mine) : '駒'
  switch (kind) {
    case 'mate':
      return 'こっちの玉が詰まされちゃったにゃ…。'
    case 'king-capture':
      return pieces.leftInCheck
        ? `王手をほうっておくと、玉を${theirs}に取られちゃうにゃ。`
        : `そこは${theirs}の利きにゃ。玉を取られちゃうにゃ。`
    case 'recapture':
      return `${mine}を${theirs}で取り返されちゃったにゃ。`
    case 'capture':
      return `${mine}を${theirs}に取られちゃったにゃ。`
    case 'king-escape':
      return '玉に逃げられちゃったにゃ。'
    case 'block':
      return pieces.drop
        ? `${theirs}を打って、王手を防がれちゃったにゃ。`
        : `${theirs}で王手を防がれちゃったにゃ。`
    case 'escape':
      return `${theirs}に逃げられちゃったにゃ。`
    case 'prevent-mate':
      return pieces.drop
        ? `${theirs}を打って、詰みを防がれちゃったにゃ。`
        : `${theirs}で詰みを防がれちゃったにゃ。`
    case 'defend':
      return pieces.drop
        ? `${theirs}を打って守られちゃったにゃ。`
        : `${theirs}で守られちゃったにゃ。`
  }
}

/** レッスンの手（SequenceMove）を盤の手（Move）にする */
function toMove(state: BoardState, m: SequenceMove): Move | null {
  if (m.type === 'drop') return m.piece ? { type: 'drop', to: m.to, piece: m.piece } : null
  if (!m.from) return null
  const piece = state.board[m.from.row][m.from.col]
  if (!piece) return null
  return { type: 'move', from: m.from, to: m.to, piece: piece.type, promote: m.promote ?? false }
}

/** 盤の手（Move）をレッスンの手（SequenceMove）にする */
export function toSequenceMove(m: Move): SequenceMove {
  return m.type === 'drop'
    ? { type: 'drop', to: m.to, piece: m.piece }
    : { type: 'move', from: m.from, to: m.to, ...(m.promote && { promote: true }) }
}

/** 手の USI 表記（同じ点の手を一定の順に並べるため。例: 7g7f, 2b3c+, G*5b） */
export function usi(m: Move): string {
  const sq = (p: { row: number; col: number }) => `${9 - p.col}${String.fromCharCode(97 + p.row)}`
  if (m.type === 'drop') {
    const letter: Partial<Record<PieceType, string>> = {
      fu: 'P',
      kyo: 'L',
      kei: 'N',
      gin: 'S',
      kin: 'G',
      kaku: 'B',
      hi: 'R',
    }
    return `${letter[m.piece] ?? '?'}*${sq(m.to)}`
  }
  return `${sq(m.from)}${sq(m.to)}${m.promote ? '+' : ''}`
}

/** 応手 r の点（相手から見て）: r で取った駒の価値 − r のあとのこちらのいちばん大きい得 */
function replyScore(after: BoardState, r: Move, side: Player): number {
  const next = applyFor(after, r, side)
  const me = opponentOf(side)
  if (isCheckmate({ ...next, turn: me }, me)) return MATE_GAIN
  return takenValue(after, r, side) - bestMoveGain(next, me)
}

/** me が before の局面で m を指した局面 */
function play(before: BoardState, m: Move, me: Player): BoardState {
  return m.type === 'move'
    ? makeMove({ ...before, turn: me }, m.from, m.to, m.promote)
    : makeDrop({ ...before, turn: me }, m.piece, m.to, me)
}

export interface ChooseRefutationOptions {
  /**
   * この手番の正解の手。正解の手を指しても同じように指せる相手の手
   * （前から取られる形だった駒を取る、など、間違えたせいでない手）は見せない
   */
  correct?: SequenceMove[]
  /** 自分（既定は先手） */
  me?: Player
}

/**
 * 間違えた手 wrong（before の局面で me が指した手）をとがめる、相手の手を選ぶ
 *
 * @returns 意味のある手がなければ null
 */
export function chooseRefutation(
  before: BoardState,
  wrong: SequenceMove,
  options: ChooseRefutationOptions = {},
): Refutation | null {
  const me = options.me ?? 'sente'
  const wrongMove = toMove(before, wrong)
  if (!wrongMove) return null
  const side = opponentOf(me)
  const after = play(before, wrongMove, me)

  const replies = getAllLegalMoves({ ...after, turn: side }, side)
  if (replies.length === 0) return null
  const inCheck = isCheck(after.board, side)

  // 正解の手を指した局面と、そこで相手が指せる手
  const corrects = (options.correct ?? [])
    .map((c) => toMove(before, c))
    .filter((c): c is Move => c !== null)
    .map((c) => {
      const state = play(before, c, me)
      return { state, legal: new Set(getAllLegalMoves({ ...state, turn: side }, side).map(usi)) }
    })
  // 正解の手のあとでも、同じ手で同じくらい得できる（間違えたせいで指せる手でない）
  const standing = (move: Move, key: string, score: number) =>
    corrects.some((c) => c.legal.has(key) && replyScore(c.state, move, side) >= score)

  let best: { move: Move; score: number; taken: number; key: string } | null = null
  for (const move of replies) {
    const score = replyScore(after, move, side)
    const taken = takenValue(after, move, side)
    const key = usi(move)
    const better =
      !best ||
      score > best.score ||
      (score === best.score && (taken > best.taken || (taken === best.taken && key < best.key)))
    if (!better) continue
    if (!inCheck && standing(move, key, score)) continue
    best = { move, score, taken, key }
  }
  if (!best) return null

  // 何も指さなかったとき（こちらにもう1手指させたとき）の点
  const idle = -bestMoveGain(after, me)
  if (!inCheck && best.score <= idle) return null

  return describe(before, wrong, after, best.move, best.score, side, inCheck)
}

/** 相手の手で起きたことの種類と一言 */
function describe(
  before: BoardState,
  wrong: SequenceMove,
  after: BoardState,
  move: Move,
  score: number,
  side: Player,
  inCheck: boolean,
): Refutation {
  const me = opponentOf(side)
  const theirs = move.piece
  const make = (kind: RefutationKind, mine?: PieceType): Refutation => ({
    move,
    kind,
    message: refutationMessage(kind, {
      theirs,
      mine,
      drop: move.type === 'drop',
      leftInCheck: isCheck(before.board, me),
    }),
  })

  if (score >= MATE_GAIN) {
    const next = applyFor(after, move, side)
    if (isCheckmate({ ...next, turn: me }, me)) return make('mate')
  }
  const target = after.board[move.to.row][move.to.col]
  if (target?.owner === me && target.type === 'ou') return make('king-capture')
  if (target && target.owner === me) {
    const wrongCaptured = before.board[wrong.to.row][wrong.to.col]?.owner === side
    const onWrongSquare = move.to.row === wrong.to.row && move.to.col === wrong.to.col
    return make(wrongCaptured && onWrongSquare ? 'recapture' : 'capture', target.type)
  }
  if (move.type === 'move' && move.piece === 'ou') return make('king-escape')
  if (inCheck) return make('block')
  if (move.type === 'move' && isThreatened(after, move, me)) return make('escape')
  if (bestMoveGain(after, me) >= MATE_GAIN) return make('prevent-mate')
  return make('defend')
}

/** 相手の手 move で動かした駒が、動く前にこちらに得をして取られる駒だったか */
function isThreatened(after: BoardState, move: Move, me: Player): boolean {
  if (move.type !== 'move') return false
  return getAllLegalMoves({ ...after, turn: me }, me).some(
    (m) =>
      m.type === 'move' &&
      m.to.row === move.from.row &&
      m.to.col === move.from.col &&
      moveGain(after, m, me) > 0,
  )
}
