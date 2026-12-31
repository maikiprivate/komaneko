/**
 * 棋譜の文字（KIF・KI2・CSA・USI・SFEN・JKF）を読む（tsshogi を使う）
 *
 * 1局だけ読む（分岐は本譜だけ）。Floodgate の CSA は、コメントにあるレーティングと対局の結果（summary）も読む。
 */

import {
  Color,
  Move,
  type Record,
  RecordFormatType,
  RecordMetadataKey,
  SpecialMoveType,
  detectRecordFormat,
  importCSA,
  importJKFString,
  importKI2,
  importKIF,
} from 'tsshogi'
import { Record as TsRecord } from 'tsshogi'

export type KifuResult = 'sente' | 'gote' | 'draw' | 'unknown'

export interface ParsedKifu {
  format: 'kif' | 'ki2' | 'csa' | 'usi' | 'jkf'
  startSfen: string
  /** 指し手（USI） */
  moves: string[]
  result: KifuResult
  /** resign | timeout | sennichite | illegal | max_moves | jishogi | mate | abort | draw | '' */
  endReason: string
  senteName: string
  goteName: string
  senteRate: number | null
  goteRate: number | null
  playedAt: Date | null
}

const FORMAT_NAMES: Partial<{ [K in RecordFormatType]: ParsedKifu['format'] }> = {
  [RecordFormatType.KIF]: 'kif',
  [RecordFormatType.KI2]: 'ki2',
  [RecordFormatType.CSA]: 'csa',
  [RecordFormatType.USI]: 'usi',
  [RecordFormatType.SFEN]: 'usi',
  [RecordFormatType.JKF]: 'jkf',
}

function importByFormat(text: string, format: RecordFormatType): TsRecord | Error {
  switch (format) {
    case RecordFormatType.KIF:
      return importKIF(text)
    case RecordFormatType.KI2:
      return importKI2(text)
    case RecordFormatType.CSA:
      return importCSA(text)
    case RecordFormatType.JKF:
      return importJKFString(text)
    case RecordFormatType.USI:
    case RecordFormatType.SFEN:
      return TsRecord.newByUSI(text.trim())
    default:
      return new Error('この形式の棋譜は読めません')
  }
}

/** 最後の特別な手（投了など）から、結果と終わり方を決める */
function resultOf(record: Record, moveCount: number): { result: KifuResult; endReason: string } {
  const lastNode = record.moves[record.moves.length - 1]
  const last = lastNode?.move
  if (!last || last instanceof Move || last.type === SpecialMoveType.START) {
    return { result: 'unknown', endReason: '' }
  }
  // 特別な手の時点で手番の側（はじめの手番から、指した手の数で決める）
  const firstSente = record.initialPosition.color === Color.BLACK
  const toMoveIsSente = moveCount % 2 === 0 ? firstSente : !firstSente
  const toMove: KifuResult = toMoveIsSente ? 'sente' : 'gote'
  const other: KifuResult = toMoveIsSente ? 'gote' : 'sente'
  switch (last.type) {
    case SpecialMoveType.RESIGN:
      return { result: other, endReason: 'resign' }
    case SpecialMoveType.TIMEOUT:
      return { result: other, endReason: 'timeout' }
    case SpecialMoveType.MATE:
      return { result: other, endReason: 'mate' }
    case SpecialMoveType.FOUL_LOSE:
      return { result: other, endReason: 'illegal' }
    case SpecialMoveType.FOUL_WIN:
      return { result: toMove, endReason: 'illegal' }
    case SpecialMoveType.ENTERING_OF_KING:
      return { result: toMove, endReason: 'jishogi' }
    case SpecialMoveType.REPETITION_DRAW:
      return { result: 'draw', endReason: 'sennichite' }
    case SpecialMoveType.MAX_MOVES:
      return { result: 'draw', endReason: 'max_moves' }
    case SpecialMoveType.IMPASS:
      return { result: 'draw', endReason: 'jishogi' }
    case SpecialMoveType.DRAW:
      return { result: 'draw', endReason: 'draw' }
    case SpecialMoveType.INTERRUPT:
      return { result: 'unknown', endReason: 'abort' }
    default:
      return { result: 'unknown', endReason: '' }
  }
}

/** 「2025/01/02 03:04:05」などを日本時間として読む */
export function parseJstDateTime(value: string | undefined): Date | null {
  if (!value) return null
  const m = value.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (!m) return null
  const [, y, mo = '', d = '', h = '0', mi = '0', s = '0'] = m
  const iso = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${mi.padStart(2, '0')}:${s.padStart(2, '0')}+09:00`
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

/** 棋譜の文字を読む。読めなければ Error */
export function parseKifuText(text: string): ParsedKifu | Error {
  const trimmed = text.replace(/^﻿/, '')
  if (trimmed.trim() === '') return new Error('棋譜が空です')
  const detected = detectRecordFormat(trimmed)
  const format = FORMAT_NAMES[detected]
  if (!format) return new Error('この形式の棋譜は読めません')
  const record = importByFormat(trimmed, detected)
  if (record instanceof Error) return new Error(`棋譜が読めません: ${record.message}`)

  const moves: string[] = []
  for (const node of record.moves) {
    if (node.move instanceof Move) moves.push(node.move.usi)
  }
  const { result, endReason } = resultOf(record, moves.length)
  const meta = record.metadata
  const get = (key: RecordMetadataKey) => meta.getStandardMetadata(key)?.trim() ?? ''
  return {
    format,
    startSfen: record.initialPosition.sfen,
    moves,
    result,
    endReason,
    senteName: get(RecordMetadataKey.BLACK_NAME) || get(RecordMetadataKey.SHITATE_NAME),
    goteName: get(RecordMetadataKey.WHITE_NAME) || get(RecordMetadataKey.UWATE_NAME),
    senteRate: null,
    goteRate: null,
    playedAt:
      parseJstDateTime(get(RecordMetadataKey.START_DATETIME)) ??
      parseJstDateTime(get(RecordMetadataKey.DATE)),
  }
}

/** Floodgate の CSA のコメント「'black_rate:名前+ハッシュ:4184」からレーティングを読む */
function floodgateRate(text: string, side: 'black' | 'white'): number | null {
  const m = text.match(new RegExp(`^'${side}_rate:.*:(-?\\d+(?:\\.\\d+)?)\\s*$`, 'm'))
  return m ? Math.round(Number(m[1])) : null
}

/**
 * Floodgate の CSA を読む（レーティングと、summary の結果も使う）。
 * summary の例: 'summary:toryo:A lose:B win / 'summary:sennichite:A draw:B draw / 'summary:time up:A win:B lose
 */
export function parseFloodgateCsa(text: string): ParsedKifu | Error {
  const parsed = parseKifuText(text)
  if (parsed instanceof Error) return parsed
  parsed.senteRate = floodgateRate(text, 'black')
  parsed.goteRate = floodgateRate(text, 'white')
  // summary はサーバーが決めた結果なので、こちらを優先する（王手の千日手は %SENNICHITE でも負け など）
  const m = text.match(/^'summary:([^:]+):\S* (win|lose|draw):\S* (win|lose|draw)\s*$/m)
  if (m) {
    const [, reason, sente] = m
    parsed.result = sente === 'win' ? 'sente' : sente === 'lose' ? 'gote' : 'draw'
    parsed.endReason = floodgateReason(reason ?? '')
  }
  return parsed
}

function floodgateReason(reason: string): string {
  switch (reason) {
    case 'toryo':
      return 'resign'
    case 'time up':
      return 'timeout'
    case 'sennichite':
    case 'oute_sennichite':
      return 'sennichite'
    case 'illegal move':
    case 'uchifuzume':
    case 'illegal kachi':
      return 'illegal'
    case 'kachi':
      return 'jishogi'
    case 'max_moves':
      return 'max_moves'
    case 'abnormal':
      return 'abort'
    default:
      return reason
  }
}
