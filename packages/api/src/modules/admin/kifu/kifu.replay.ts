/**
 * 棋譜を盤で再生するための局面の並び（tsshogi で指し直す）
 */

import { Record } from 'tsshogi'

export interface KifuReplayStep {
  /** 何手目のあとの局面か（0 = はじめ） */
  ply: number
  /** その手（USI）。0 手目は null */
  usi: string | null
  /** その手の書き方（▲７六歩）。0 手目は「開始局面」 */
  label: string
  /** その手のあとの局面（SFEN） */
  sfen: string
}

/** はじめの局面と指し手から、手ごとの局面を作る。指せない手があればそこまで */
export function buildReplay(startSfen: string, moves: readonly string[]): KifuReplayStep[] {
  const usi = moves.length > 0 ? `sfen ${startSfen} moves ${moves.join(' ')}` : `sfen ${startSfen}`
  const record = Record.newByUSI(usi)
  if (record instanceof Error) return [{ ply: 0, usi: null, label: '開始局面', sfen: startSfen }]
  return record.moves.map((node, i) => ({
    ply: node.ply,
    usi: i === 0 ? null : (moves[i - 1] ?? null),
    label: i === 0 ? '開始局面' : node.displayText.replace('☗', '▲').replace('☖', '△'),
    sfen: node.sfen,
  }))
}
