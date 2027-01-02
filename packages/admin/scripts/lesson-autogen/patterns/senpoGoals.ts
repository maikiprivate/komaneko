/**
 * 第7章「戦法」の手順の問題（基本）で、指示文の「目的」に合う手を合法手から数える
 *
 * 指示文は答えの駒・向き・マスを言わず、目的（「片美濃囲いを完成させる」「玉を美濃囲いの場所へ1つ近づける」）だけを言う。
 * その目的に合う手が、定跡の次の手1つだけの局面を使う（goalIssue）。テスト（senpo.test.ts）も同じ数え方で確かめる。
 */

import { applyMove, getPossibleMoves } from '../../../src/lib/shogi/moveGenerator'
import type { BoardState, PieceType, Position } from '../../../src/lib/shogi/types'
import { legalMoves } from '../board'
import type { Senpo } from './senpoPatterns'

/** 「４八」→ 盤の位置（row 0 = 一段、col 0 = ９筋） */
const sq = (name: string): Position => ({ row: Number(name[1]) - 1, col: 9 - Number(name[0]) })

const has = (s: BoardState, name: string, type: PieceType) => {
  const p = sq(name)
  const x = s.board[p.row][p.col]
  return x?.owner === 'sente' && x.type === type
}
const empty = (s: BoardState, name: string) => {
  const p = sq(name)
  return !s.board[p.row][p.col]
}
const find = (s: BoardState, type: PieceType): Position[] => {
  const out: Position[] = []
  s.board.forEach((row, r) =>
    row.forEach((x, c) => {
      if (x?.owner === 'sente' && x.type === type) out.push({ row: r, col: c })
    }),
  )
  return out
}
const dist = (a: Position, b: Position) =>
  Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col))

/** 目的（局面がその目的の形になっているか） */
type Goal =
  | { kind: 'shape'; test: (s: BoardState) => boolean }
  /** 駒（type）を、target へ近づける（いちばん近くなる手だけ） */
  | { kind: 'closer'; type: PieceType; target: string }

const shape = (test: (s: BoardState) => boolean): Goal => ({ kind: 'shape', test })
const closer = (type: PieceType, target: string): Goal => ({ kind: 'closer', type, target })

/** 角が８六に利いている（△８六歩 に備える） */
const kakuOn86 = (s: BoardState) =>
  find(s, 'kaku').some((p) =>
    getPossibleMoves(s.board, p, { type: 'kaku', owner: 'sente' }).some(
      (t) => t.row === sq('86').row && t.col === sq('86').col,
    ),
  )
const rookFile = (file: number) => (s: BoardState) => find(s, 'hi').some((p) => p.col === 9 - file)
const kataMino = (s: BoardState) => has(s, '28', 'ou') && has(s, '38', 'gin') && has(s, '49', 'kin')
const honMino = (s: BoardState) => kataMino(s) && has(s, '58', 'kin')
const takaMino = (s: BoardState) => kataMino(s) && has(s, '47', 'kin')
const fune = (s: BoardState) => has(s, '78', 'ou') && has(s, '69', 'kin') && has(s, '58', 'kin')

/** 手順の手ごとの目的（0 手目は問題にしない） */
export const SENPO_GOALS: Record<Senpo, (Goal | null)[]> = {
  shiken: [
    null,
    shape((s) => has(s, '66', 'fu')),
    shape(rookFile(6)),
    shape(kakuOn86),
    closer('ou', '28'),
    closer('ou', '28'),
    closer('ou', '28'),
    shape(kataMino),
    shape(honMino),
    shape((s) => has(s, '58', 'kin') && empty(s, '47')),
    shape(takaMino),
  ],
  naka: [
    null,
    shape((s) => has(s, '56', 'fu')),
    shape(kakuOn86),
    shape(rookFile(5)),
    shape((s) => has(s, '55', 'fu')),
    closer('ou', '28'),
    closer('ou', '28'),
    closer('ou', '28'),
    shape(kataMino),
    closer('gin', '57'),
    shape((s) => has(s, '57', 'gin')),
  ],
  kyusen: [
    null,
    shape((s) => has(s, '26', 'fu')),
    shape((s) => has(s, '38', 'gin')),
    closer('ou', '78'),
    closer('ou', '78'),
    shape((s) => empty(s, '57')),
    shape(fune),
    shape((s) => has(s, '25', 'fu')),
    shape((s) => has(s, '27', 'gin')),
    shape((s) => has(s, '26', 'gin')),
  ],
}

/** 目的に合う手（USI） */
export function goalMoves(senpo: Senpo, step: number, state: BoardState): string[] {
  const goal = SENPO_GOALS[senpo][step]
  if (!goal) return []
  const s = { ...state, turn: 'sente' as const }
  const moves = legalMoves(s, 'sente')
  if (goal.kind === 'shape') {
    if (goal.test(s)) return []
    return moves.filter((m) => goal.test(applyMove(s, m.move))).map((m) => m.sfen)
  }
  const target = sq(goal.target)
  const near = (st: BoardState) => Math.min(99, ...find(st, goal.type).map((p) => dist(p, target)))
  const before = near(s)
  const after = moves.map((m) => near(applyMove(s, m.move)))
  const best = Math.min(...after)
  if (best >= before) return []
  return moves.filter((_, i) => after[i] === best).map((m) => m.sfen)
}

/** 目的に合う手が定跡の手 plan だけでなければ、その理由 */
export function goalIssue(
  senpo: Senpo,
  step: number,
  state: BoardState,
  plan: string,
): string | null {
  const ms = goalMoves(senpo, step, state)
  if (ms.length === 1 && ms[0] === plan) return null
  return `指示文の目的に合う手が定跡の手だけでない（${ms.join(',') || 'なし'}）`
}
