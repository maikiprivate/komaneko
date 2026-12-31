/**
 * 詰将棋を総当たりで読む（確かめ直し用。verify.ts とは別のやり方）
 *
 * verify.ts はアプリの詰将棋の探索（packages/app/lib/tsumeshogi/mateSolver.ts。速い局面表現と置換表）を使う。
 * こちらは管理画面の盤のルール（lib/shogi の getAllLegalMoves・isCheck・isCheckmate。打ち歩詰めは指せない）で、
 * 置換表なしにすべての王手とすべての応手を読む。遅いので、3手詰めの確かめ直しと、直した問題のテストに使う。
 *
 * 玉方の応手はすべて1手と数える（無駄合も数える）。無駄合かどうかの判断は、手順を書き出して人が見る。
 */

import { getAllLegalMoves, isCheck, isCheckmate } from '../shogi/rules'
import type { BoardState, Move, Player } from '../shogi/types'
import { applyMove, parseSfen } from './bruteForceBoard'

export interface BruteNode {
  /** USI */
  usi: string
  /** この手のあとの応手と、その先（攻め方の手なら玉方の応手、玉方の手なら攻め方の詰ませる手） */
  children: BruteNode[]
}

function opponent(p: Player): Player {
  return p === 'sente' ? 'gote' : 'sente'
}

const FILES = '987654321'
const RANKS = 'abcdefghi'
const USI_PIECE: Record<string, string> = {
  fu: 'P',
  kyo: 'L',
  kei: 'N',
  gin: 'S',
  kin: 'G',
  kaku: 'B',
  hi: 'R',
}

/** USI 形式（"7g7f"、"7g7f+"、"P*5e"） */
export function moveToUsi(move: Move): string {
  const sq = (p: { row: number; col: number }) => `${FILES[p.col]}${RANKS[p.row]}`
  if (move.type === 'drop') return `${USI_PIECE[move.piece]}*${sq(move.to)}`
  return `${sq(move.from)}${sq(move.to)}${move.promote ? '+' : ''}`
}

/** 攻め方の王手になる合法手（打ち歩詰めは getAllLegalMoves が除く） */
export function checkMoves(state: BoardState, attacker: Player): Move[] {
  const defender = opponent(attacker)
  return getAllLegalMoves(state, attacker).filter((m) =>
    isCheck(applyMove(state, m, attacker).board, defender),
  )
}

/** 攻め方の手番で、plies 手以内に必ず詰むか */
export function mateWithin(state: BoardState, attacker: Player, plies: number): boolean {
  if (plies < 1) return false
  for (const m of checkMoves(state, attacker)) {
    if (defenderMated(applyMove(state, m, attacker), attacker, plies - 1)) return true
  }
  return false
}

/** 玉方の手番（王手されている）で、残り plies 手以内に必ず詰むか */
function defenderMated(state: BoardState, attacker: Player, plies: number): boolean {
  const defender = opponent(attacker)
  if (isCheckmate(state, defender)) return true
  if (plies < 2) return false
  for (const reply of getAllLegalMoves(state, defender)) {
    if (!mateWithin(applyMove(state, reply, defender), attacker, plies - 1)) return false
  }
  return true
}

/** いちばん短く詰む手数（maxPlies 手以内に詰まなければ null） */
export function shortestMateBrute(sfen: string, maxPlies: number): number | null {
  const state = parseSfen(sfen)
  for (let n = 1; n <= maxPlies; n += 2) {
    if (mateWithin(state, state.turn, n)) return n
  }
  return null
}

/** 攻め方の手番で、plies 手以内に詰ませられる手をすべて（USI） */
export function matingMovesBrute(sfen: string, plies: number): string[] {
  const state = parseSfen(sfen)
  return checkMoves(state, state.turn)
    .filter((m) => defenderMated(applyMove(state, m, state.turn), state.turn, plies - 1))
    .map(moveToUsi)
}

/**
 * 詰む手順の木（攻め方は plies 手以内に詰ませる手をすべて、玉方はすべての応手）
 * 3手詰めの確かめ直しで、手順を書き出すのに使う
 */
export function mateTree(sfen: string, plies: number): BruteNode[] {
  const state = parseSfen(sfen)
  return attackerNodes(state, state.turn, plies)
}

function attackerNodes(state: BoardState, attacker: Player, plies: number): BruteNode[] {
  const nodes: BruteNode[] = []
  for (const m of checkMoves(state, attacker)) {
    const after = applyMove(state, m, attacker)
    if (!defenderMated(after, attacker, plies - 1)) continue
    const defender = opponent(attacker)
    const children = isCheckmate(after, defender)
      ? []
      : getAllLegalMoves(after, defender).map((reply) => ({
          usi: moveToUsi(reply),
          children: attackerNodes(applyMove(after, reply, defender), attacker, plies - 2),
        }))
    nodes.push({ usi: moveToUsi(m), children })
  }
  return nodes
}
