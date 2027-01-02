/**
 * 対局のステップの確かめ（管理画面の保存の前）
 *
 * 形の検査（@komaneko/shared の validateMatchContent）のあとで、将棋のルールで局面とお手本を確かめる:
 * - 局面: 手番があなたの側か・二歩・行き所のない駒・駒猫が王手されたまま始まらないか・あなたに指せる手があるか
 * - 目的: 詰ますなら駒猫の玉がある・マスや形のマスに届く
 * - お手本: すべて指せて、上限の手数までに目的を果たす。駒猫の手が手のしぼりに合っているか
 */

import type { MatchStepContent } from '@komaneko/shared'

import { opponentOf } from '../../shogi/game'
import { getAllLegalMoves, isCheck } from '../../shogi/rules'
import { parseSfen } from '../../shogi/sfen'
import type { BoardState, Player } from '../../shogi/types'

import { cpuMoveFilter } from './cpu'
import { judgeMatch } from './judge'
import { playSolution } from './solution'
import { moveToUsi } from './usi'

export type MatchCheckLevel = 'ok' | 'warn' | 'error'

export interface MatchCheckItem {
  label: string
  level: MatchCheckLevel
  detail: string
}

/** 二歩・行き所のない駒 */
function boardProblems(state: BoardState): string[] {
  const problems: string[] = []
  for (const owner of ['sente', 'gote'] as const) {
    for (let col = 0; col < 9; col++) {
      let pawns = 0
      for (let row = 0; row < 9; row++) {
        const p = state.board[row][col]
        if (p?.owner === owner && p.type === 'fu') pawns++
      }
      if (pawns > 1) problems.push(`${owner === 'sente' ? '先手' : '後手'}の二歩（${9 - col}筋）`)
    }
  }
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const p = state.board[row][col]
      if (!p) continue
      const depth = p.owner === 'sente' ? row : 8 - row
      if ((p.type === 'fu' || p.type === 'kyo') && depth === 0) {
        problems.push(`行き所のない駒（${9 - col}${'一二三四五六七八九'[row]}）`)
      }
      if (p.type === 'kei' && depth <= 1) {
        problems.push(`行き所のない駒（${9 - col}${'一二三四五六七八九'[row]}）`)
      }
    }
  }
  return problems
}

function hasKing(state: BoardState, owner: Player): boolean {
  return state.board.some((row) => row.some((p) => p?.owner === owner && p.type === 'ou'))
}

/** 局面と中身を将棋のルールで確かめる */
export function checkMatch(sfen: string, content: MatchStepContent): MatchCheckItem[] {
  const items: MatchCheckItem[] = []
  const side: Player = content.playerSide
  const cpu = opponentOf(side)
  let state: BoardState
  try {
    state = parseSfen(sfen)
    if (state.board.length !== 9 || state.board.some((r) => r.length !== 9)) throw new Error()
  } catch {
    return [{ label: '局面', level: 'error', detail: 'SFEN が読めません' }]
  }

  const problems = boardProblems(state)
  if (state.turn !== side) {
    problems.push(`手番があなたの側（${side === 'sente' ? '先手' : '後手'}）ではない`)
  }
  if (isCheck(state.board, cpu)) problems.push('駒猫の玉が王手されたまま始まる')
  if (getAllLegalMoves(state, side).length === 0) problems.push('あなたに指せる手がない')
  if (content.goal.type === 'mate' && !hasKing(state, cpu))
    problems.push('詰ます目的なのに駒猫の玉がない')
  items.push(
    problems.length === 0
      ? { label: '局面が正しい', level: 'ok', detail: '二歩・行き所のない駒・王手のまま、なし' }
      : { label: '局面が正しい', level: 'error', detail: problems.join('、') },
  )

  // お手本
  const line = playSolution(sfen, content.solution)
  const status = judgeMatch(line.game, content, side)
  if (line.illegalAt !== null) {
    items.push({
      label: 'お手本',
      level: 'error',
      detail: `${line.illegalAt + 1}手目（${content.solution[line.illegalAt]}）が指せません`,
    })
  } else if (status.outcome !== 'cleared') {
    items.push({
      label: 'お手本',
      level: 'error',
      detail: `お手本を最後まで指しても目的を果たせません（${status.movesUsed}手）`,
    })
  } else {
    items.push({
      label: 'お手本で達成できる手数',
      level: 'ok',
      detail: `${status.movesUsed}手（上限${content.maxMoves}手）`,
    })
  }

  // お手本の駒猫の手が、手のしぼりに合っているか
  const off: string[] = []
  const game = line.game
  game.moves.forEach((move, k) => {
    if (game.states[k].turn !== cpu) return
    const before = { ...game, states: game.states.slice(0, k + 1), moves: game.moves.slice(0, k) }
    const filter = cpuMoveFilter(content, before, cpu)
    if (filter && !filter(move)) off.push(`${k + 1}手目 ${moveToUsi(move)}`)
  })
  if (off.length > 0) {
    items.push({
      label: 'お手本の駒猫の手',
      level: 'warn',
      detail: `手のしぼりでは駒猫が指さない手があります（${off.join('、')}）`,
    })
  }
  return items
}
