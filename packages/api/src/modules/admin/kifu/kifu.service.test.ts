/**
 * 参考棋譜サービスのテスト（リポジトリは作り物）
 */

import { beforeEach, describe, expect, it } from 'vitest'

import { AppError } from '../../../shared/errors/AppError.js'
import { HIRATE_SFEN } from './kifu.classify.js'
import type { Kifu } from './kifu.db.js'
import { parseFloodgateCsa, parseKifuText } from './kifu.parse.js'
import type { CreateKifuData, KifuRepository } from './kifu.repository.js'
import { listKifuQuerySchema } from './kifu.schema.js'
import { KifuService, manualSourceRef, toKifuData } from './kifu.service.js'

const KIF = `先手：A
後手：B
手数----指手---------消費時間--
   1 ７六歩(77)
   2 ３四歩(33)
   3 ６六歩(67)
   4 投了
`

function fakeRepository(): KifuRepository & { rows: Kifu[] } {
  const rows: Kifu[] = []
  const toRow = (data: CreateKifuData): Kifu => ({
    ...data,
    id: `k${rows.length + 1}`,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  })
  return {
    rows,
    async findMany() {
      return { items: rows, total: rows.length }
    },
    async findById(id) {
      return rows.find((r) => r.id === id) ?? null
    },
    async findBySourceRef(ref) {
      return rows.find((r) => r.sourceRef === ref) ?? null
    },
    async findSourceRefs(source) {
      return new Set(rows.filter((r) => r.source === source).map((r) => r.sourceRef ?? ''))
    },
    async create(data) {
      const row = toRow(data)
      rows.push(row)
      return row
    },
    async createMany(data) {
      let n = 0
      for (const d of data) {
        if (rows.some((r) => r.sourceRef === d.sourceRef)) continue
        rows.push(toRow(d))
        n++
      }
      return n
    },
    async delete(id) {
      rows.splice(
        rows.findIndex((r) => r.id === id),
        1,
      )
    },
    async counts() {
      return { total: rows.length, bySource: {} }
    },
    async strategies() {
      return []
    },
  }
}

describe('KifuService', () => {
  let repo: ReturnType<typeof fakeRepository>
  let service: KifuService

  beforeEach(() => {
    repo = fakeRepository()
    service = new KifuService(repo)
  })

  it('preview は保存せずに、読んだ結果と戦型・囲いを返す', async () => {
    const p = await service.preview({ text: KIF })
    expect(p).toMatchObject({
      format: 'kif',
      moveCount: 3,
      result: 'sente',
      senteName: 'A',
      duplicateId: null,
    })
    expect(p.classification.senteStyle).toBeNull() // 10手未満
    expect(repo.rows).toHaveLength(0)
  })

  it('create は手で入れた棋譜として保存し、同じ棋譜は 409', async () => {
    const k = await service.create({
      text: KIF,
      sourceNote: '自分の対局',
      tags: ['a', 'a'],
      note: '',
    })
    expect(k).toMatchObject({
      source: 'manual',
      sourceRef: manualSourceRef(HIRATE_SFEN, ['7g7f', '3c3d', '6g6f']),
      sourceNote: '自分の対局',
      moves: ['7g7f', '3c3d', '6g6f'],
      moveCount: 3,
      tags: ['a'],
    })
    await expect(
      service.create({ text: KIF, sourceNote: 'もう一度', tags: [], note: '' }),
    ).rejects.toMatchObject({ code: 'KIFU_DUPLICATE' })
    expect((await service.preview({ text: KIF })).duplicateId).toBe(k.id)
  })

  it('読めない棋譜・指し手のない棋譜は KIFU_PARSE_ERROR', async () => {
    await expect(service.preview({ text: 'あいうえお' })).rejects.toBeInstanceOf(AppError)
    await expect(
      service.create({ text: 'position startpos', sourceNote: 'x', tags: [], note: '' }),
    ).rejects.toMatchObject({ code: 'KIFU_PARSE_ERROR' })
  })

  it('get は盤で再生する局面をつける。ない ID は 404', async () => {
    const k = await service.create({ text: KIF, sourceNote: 'x', tags: [], note: '' })
    const detail = await service.get(k.id)
    expect(detail.replay.map((s) => s.label)).toEqual(['開始局面', '▲７六歩', '△３四歩', '▲６六歩'])
    await expect(service.get('none')).rejects.toMatchObject({ code: 'KIFU_NOT_FOUND' })
  })

  it('delete はない ID なら 404', async () => {
    const k = await service.create({ text: KIF, sourceNote: 'x', tags: [], note: '' })
    await service.delete(k.id)
    expect(repo.rows).toHaveLength(0)
    await expect(service.delete(k.id)).rejects.toMatchObject({ code: 'KIFU_NOT_FOUND' })
  })
})

describe('toKifuData', () => {
  it('Floodgate の棋譜を DB の形にする（出典・レーティング・戦型）', () => {
    const parsed = parseFloodgateCsa(`V2
N+a
N-b
$START_TIME:2025/03/04 05:06:07
PI
+
'black_rate:a+1:3000
+7776FU
-3334FU
%TORYO
'summary:toryo:a win:b lose
`)
    if (parsed instanceof Error) throw parsed
    const data = toKifuData(parsed, { source: 'floodgate', sourceRef: 'wdoor+x' })
    expect(data).toMatchObject({
      source: 'floodgate',
      sourceRef: 'wdoor+x',
      moveCount: 2,
      result: 'sente',
      senteRate: 3000,
      goteRate: null,
      senteName: 'a',
      tags: [],
      strategy: null,
      genNodes: null,
    })
  })

  it('やねうら王で作った棋譜は、戦法と作り方を入れる', () => {
    const parsed = parseKifuText(KIF)
    if (parsed instanceof Error) throw parsed
    const data = toKifuData(parsed, {
      source: 'yaneuraou',
      sourceRef: 'yaneuraou:shiken-vs-bougin:7',
      sourceNote: 'やねうら王（自作）',
      generation: {
        strategy: 'shiken-vs-bougin',
        strategyLabel: '四間飛車（美濃）vs 棒銀',
        genMethod: '最初の5手を決め、30手目まで戦法の手にしぼる',
        genNodes: 300000,
        genEval: 'やねうら王 532a60f / 水匠5',
        genSeed: 7,
      },
    })
    expect(data).toMatchObject({
      source: 'yaneuraou',
      strategy: 'shiken-vs-bougin',
      strategyLabel: '四間飛車（美濃）vs 棒銀',
      genNodes: 300000,
      genSeed: 7,
      senteAttack: null,
    })
  })
})

describe('listKifuQuerySchema', () => {
  it('既定値と、文字の数を数に直す', () => {
    expect(listKifuQuerySchema.parse({})).toMatchObject({
      page: 1,
      perPage: 50,
      styleSide: 'any',
      castleSide: 'any',
      sort: 'newest',
    })
    expect(listKifuQuerySchema.parse({ minMoves: '40', style: 'shiken' })).toMatchObject({
      minMoves: 40,
      style: 'shiken',
    })
    expect(listKifuQuerySchema.safeParse({ style: 'yagura' }).success).toBe(false)
    expect(listKifuQuerySchema.safeParse({ from: '2025/01/01' }).success).toBe(false)
    expect(
      listKifuQuerySchema.parse({
        source: 'yaneuraou',
        strategy: 'shiken-vs-bougin',
        attack: 'bougin',
      }),
    ).toMatchObject({
      source: 'yaneuraou',
      strategy: 'shiken-vs-bougin',
      attack: 'bougin',
      attackSide: 'any',
    })
    expect(listKifuQuerySchema.safeParse({ strategy: 'DROP TABLE' }).success).toBe(false)
  })
})
