/**
 * 参考棋譜 サービス（手元だけ）
 *
 * - 一覧（戦型・囲い・手数・対局日・勝敗などで絞り込み）・1局（盤で再生する局面つき）・件数
 * - 1局の取り込み（貼り付け・ファイル。KIF・KI2・CSA・USI・JKF）。読み取りだけの preview と、保存の create
 * - Floodgate の一括取り込みは scripts/kifu/import-floodgate.ts（toKifuData を使う）
 */

import { createHash } from 'node:crypto'

import { AppError } from '../../../shared/errors/AppError.js'
import { type KifuClassification, classifyKifu } from './kifu.classify.js'
import type { Kifu } from './kifu.db.js'
import { type ParsedKifu, parseKifuText } from './kifu.parse.js'
import { type KifuReplayStep, buildReplay } from './kifu.replay.js'
import type { CreateKifuData, KifuCounts, KifuRepository, KifuSummary } from './kifu.repository.js'
import type { CreateKifuInput, ListKifuQuery, PreviewKifuInput } from './kifu.schema.js'

export interface KifuDetail extends Kifu {
  replay: KifuReplayStep[]
}

export interface KifuPreview {
  format: ParsedKifu['format']
  startSfen: string
  moveCount: number
  result: ParsedKifu['result']
  endReason: string
  senteName: string
  goteName: string
  playedAt: Date | null
  classification: KifuClassification
  /** 同じ棋譜（はじめの局面と指し手が同じ）がもうあれば、その ID */
  duplicateId: string | null
}

/** 手で入れた棋譜の目印（はじめの局面と指し手から作る。同じ棋譜を二度入れない） */
export function manualSourceRef(startSfen: string, moves: readonly string[]): string {
  const hash = createHash('sha1')
    .update(`${startSfen}\n${moves.join(' ')}`)
    .digest('hex')
  return `manual:${hash}`
}

/** 読んだ棋譜を DB の形にする（戦型・囲いも決める） */
export function toKifuData(
  parsed: ParsedKifu,
  extra: { source: string; sourceRef: string; sourceNote?: string; tags?: string[]; note?: string },
): CreateKifuData {
  return {
    source: extra.source,
    sourceRef: extra.sourceRef,
    sourceNote: extra.sourceNote ?? '',
    startSfen: parsed.startSfen,
    moves: parsed.moves,
    moveCount: parsed.moves.length,
    result: parsed.result,
    endReason: parsed.endReason,
    senteName: parsed.senteName,
    goteName: parsed.goteName,
    senteRate: parsed.senteRate,
    goteRate: parsed.goteRate,
    playedAt: parsed.playedAt,
    ...classifyKifu(parsed.startSfen, parsed.moves),
    tags: extra.tags ?? [],
    note: extra.note ?? '',
  }
}

export class KifuService {
  constructor(private readonly repository: KifuRepository) {}

  list(filter: ListKifuQuery): Promise<{ items: KifuSummary[]; total: number }> {
    return this.repository.findMany(filter)
  }

  counts(): Promise<KifuCounts> {
    return this.repository.counts()
  }

  async get(id: string): Promise<KifuDetail> {
    const kifu = await this.repository.findById(id)
    if (!kifu) throw new AppError('KIFU_NOT_FOUND')
    return { ...kifu, replay: buildReplay(kifu.startSfen, kifu.moves) }
  }

  async preview(input: PreviewKifuInput): Promise<KifuPreview> {
    const parsed = this.parse(input.text)
    const existing = await this.repository.findBySourceRef(
      manualSourceRef(parsed.startSfen, parsed.moves),
    )
    return {
      format: parsed.format,
      startSfen: parsed.startSfen,
      moveCount: parsed.moves.length,
      result: parsed.result,
      endReason: parsed.endReason,
      senteName: parsed.senteName,
      goteName: parsed.goteName,
      playedAt: parsed.playedAt,
      classification: classifyKifu(parsed.startSfen, parsed.moves),
      duplicateId: existing?.id ?? null,
    }
  }

  async create(input: CreateKifuInput): Promise<Kifu> {
    const parsed = this.parse(input.text)
    const sourceRef = manualSourceRef(parsed.startSfen, parsed.moves)
    if (await this.repository.findBySourceRef(sourceRef)) throw new AppError('KIFU_DUPLICATE')
    return this.repository.create(
      toKifuData(parsed, {
        source: 'manual',
        sourceRef,
        sourceNote: input.sourceNote,
        tags: [...new Set(input.tags)],
        note: input.note,
      }),
    )
  }

  async delete(id: string): Promise<void> {
    const kifu = await this.repository.findById(id)
    if (!kifu) throw new AppError('KIFU_NOT_FOUND')
    await this.repository.delete(id)
  }

  private parse(text: string): ParsedKifu {
    const parsed = parseKifuText(text)
    if (parsed instanceof Error) {
      throw new AppError('KIFU_PARSE_ERROR', { reason: parsed.message })
    }
    if (parsed.moves.length === 0) {
      throw new AppError('KIFU_PARSE_ERROR', { reason: '指し手がありません' })
    }
    return parsed
  }
}
