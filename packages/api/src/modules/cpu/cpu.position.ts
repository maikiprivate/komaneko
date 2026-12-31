/**
 * 局面と指し手を確かめる（やねうら王に正しくない局面を送ると、エンジンが止まるため）
 *
 * 将棋のルールは tsshogi（MIT、参考棋譜でも使っている）で見る。
 * tsshogi の型定義は、この API の設定（NodeNext）では読めないので、使う所だけ型を書いて require で読む。
 */

import { createRequire } from 'node:module'

import { AppError } from '../../shared/errors/AppError.js'

interface TsshogiMove {
  readonly __move?: never
}

interface TsshogiPosition {
  createMoveByUSI(usi: string): TsshogiMove | null
  isValidMove(move: TsshogiMove): boolean
  doMove(move: TsshogiMove): boolean
  readonly sfen: string
}

interface Tsshogi {
  Position: { new (): TsshogiPosition; newBySFEN(sfen: string): TsshogiPosition | null }
}

const require = createRequire(import.meta.url)
const tsshogi = require('tsshogi') as Tsshogi

export interface UsiPosition {
  /** USI の position コマンドの後ろ（'startpos' か 'sfen ...'） */
  position: string
  /** 指したあとの局面（SFEN。手数は 1 になる） */
  currentSfen: string
}

/**
 * はじめの局面と指し手を確かめて、USI の形にする
 * @throws AppError('CPU_ILLEGAL_POSITION') SFEN が読めない・ルールに合わない手があるとき
 */
export function toUsiPosition(input: { sfen?: string; moves: readonly string[] }): UsiPosition {
  const position = input.sfen ? tsshogi.Position.newBySFEN(input.sfen) : new tsshogi.Position()
  if (!position) throw new AppError('CPU_ILLEGAL_POSITION', { reason: 'sfen' })
  // 余計な空白だけ落として送る（tsshogi の sfen は手数を 1 にしてしまうので使わない）
  const start = input.sfen ? `sfen ${input.sfen.trim().split(/\s+/).join(' ')}` : 'startpos'
  for (let i = 0; i < input.moves.length; i++) {
    const usi = input.moves[i] ?? ''
    const move = position.createMoveByUSI(usi)
    if (!move || !position.isValidMove(move) || !position.doMove(move)) {
      throw new AppError('CPU_ILLEGAL_POSITION', { reason: 'move', index: i, move: usi })
    }
  }
  return {
    position: start,
    currentSfen: position.sfen,
  }
}
