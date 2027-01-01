/**
 * バックアップの取り込み: 試しに取り込む（dry run）と差分
 *
 * リポジトリはモック。dry run で書き込みの関数が呼ばれないこと、差分（足す・変わる・消える）と
 * 消えるレッスンの学習記録を持つ人の数を確かめる。
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { CourseForDiff } from './backup.diff.js'
import type { BackupRepository } from './backup.repository.js'
import type { CourseExport, TsumeshogiExportItem } from './backup.schema.js'
import { BackupService } from './backup.service.js'

const SFEN = '9/9/9/9/9/9/9/9/9 b - 1'

function problem(order: number, instruction = '') {
  return {
    order,
    sfen: SFEN,
    playerTurn: 'black' as const,
    moveTree: [['7g7f']],
    instruction,
    explanation: '',
    type: 'move' as const,
  }
}

function createRepository(overrides: Partial<BackupRepository> = {}): BackupRepository {
  const repo: BackupRepository = {
    findAllTsumeshogi: vi.fn(),
    findTsumeshogiBySfen: vi.fn(),
    findTsumeshogiBySfens: vi.fn().mockResolvedValue(new Map()),
    findTsumeshogiByKeys: vi.fn().mockResolvedValue(new Map()),
    writeTsumeshogiImport: vi.fn().mockResolvedValue(undefined),
    findTsumeshogiByIds: vi.fn().mockResolvedValue(new Map()),
    findAllCoursesWithNested: vi.fn(),
    findCourseByOrder: vi.fn(),
    deleteCourseById: vi.fn(),
    createCourseWithNested: vi.fn().mockResolvedValue({ id: 'c-new' }),
    findCourseStructure: vi.fn(),
    overwriteCourseInPlace: vi.fn(),
    findCourseForDiff: vi.fn(),
    findLessonLearners: vi.fn().mockResolvedValue(new Map()),
    findCourseIndex: vi.fn().mockResolvedValue([]),
    findLessonKeyOwners: vi.fn().mockResolvedValue(new Map()),
    findSectionKeyOwners: vi.fn().mockResolvedValue(new Map()),
    findLessonTombstones: vi.fn().mockResolvedValue(new Map()),
    runInTransaction: vi.fn(),
    ...overrides,
  }
  vi.mocked(repo.runInTransaction).mockImplementation(async (fn) => fn(repo))
  return repo
}

// =============================================================================
// 詰将棋
// =============================================================================

describe('詰将棋の取り込み（差分）', () => {
  const items: TsumeshogiExportItem[] = [
    { sfen: 'A', moveCount: 3, problemNumber: 1, status: 'published' },
    { sfen: 'B', moveCount: 3, problemNumber: 2, status: 'published' },
    { sfen: 'C', moveCount: 5, problemNumber: 1, status: 'draft' },
  ]
  let repo: BackupRepository

  beforeEach(() => {
    repo = createRepository({
      findTsumeshogiBySfens: vi.fn().mockResolvedValue(
        new Map([
          ['A', 'id-a'],
          ['B', 'id-b'],
        ]),
      ),
      findTsumeshogiByIds: vi.fn().mockResolvedValue(
        new Map([
          ['id-a', { sfen: 'A', moveCount: 3, problemNumber: 1, status: 'published' }],
          ['id-b', { sfen: 'B', moveCount: 3, problemNumber: 2, status: 'draft' }],
        ]),
      ),
    })
  })

  it('dry run（上書き）: 書き込まず、足す・変わる・変わらないを返す', async () => {
    const service = new BackupService(repo)
    const result = await service.importTsumeshogiFromData(
      items,
      { duplicateAction: 'overwrite' },
      { dryRun: true },
    )

    expect(repo.writeTsumeshogiImport).not.toHaveBeenCalled()
    expect(result).toMatchObject({ dryRun: true, total: 3, created: 1, updated: 2, skipped: 0 })
    expect(result.diff.added.map((d) => d.label)).toEqual(['5手詰 第1問'])
    expect(result.diff.updated).toEqual([
      { label: '3手詰 第2問', moveCount: 3, problemNumber: 2, changes: ['公開状態'] },
    ])
    expect(result.diff.unchangedCount).toBe(1)
    expect(result.diff.deleted).toEqual([])
  })

  it('dry run（上書き）: 正解手順・解説の違いも差分に出る（ファイルにないときは変えないので出さない）', async () => {
    repo = createRepository({
      findTsumeshogiBySfens: vi.fn().mockResolvedValue(
        new Map([
          ['A', 'id-a'],
          ['B', 'id-b'],
        ]),
      ),
      findTsumeshogiByIds: vi.fn().mockResolvedValue(
        new Map([
          [
            'id-a',
            {
              sfen: 'A',
              moveCount: 3,
              problemNumber: 1,
              status: 'published',
              solution: [],
              explanation: '',
            },
          ],
          [
            'id-b',
            {
              sfen: 'B',
              moveCount: 3,
              problemNumber: 2,
              status: 'published',
              solution: ['x'],
              explanation: 'e',
            },
          ],
        ]),
      ),
    })
    const service = new BackupService(repo)
    const result = await service.importTsumeshogiFromData(
      [
        {
          sfen: 'A',
          moveCount: 3,
          problemNumber: 1,
          status: 'published',
          solution: ['a', 'b', 'c'],
        },
        { sfen: 'B', moveCount: 3, problemNumber: 2, status: 'published' },
      ],
      { duplicateAction: 'overwrite' },
      { dryRun: true },
    )
    expect(result.diff.updated).toEqual([
      { label: '3手詰 第1問', moveCount: 3, problemNumber: 1, changes: ['正解手順'] },
    ])
    expect(result.diff.unchangedCount).toBe(1)
  })

  it('スキップ: すでにあるものはスキップの一覧に出る。実際に取り込むと新しいものだけ書く', async () => {
    const service = new BackupService(repo)
    const result = await service.importTsumeshogiFromData(items, { duplicateAction: 'skip' })

    expect(result.dryRun).toBe(false)
    expect(result.diff.skipped.map((d) => d.label)).toEqual(['3手詰 第1問', '3手詰 第2問'])
    expect(repo.writeTsumeshogiImport).toHaveBeenCalledTimes(1)
    expect(repo.writeTsumeshogiImport).toHaveBeenCalledWith([{ item: items[2], existingId: null }])
    expect(repo.findTsumeshogiByIds).not.toHaveBeenCalled()
  })

  it('上書きで問題番号がずれる: まとめて1回で書く（番号の入れ替えはリポジトリが1つのトランザクションで行う）', async () => {
    // DB: A=第1問、B=第2問。ファイル: B を第1問、A を第2問に入れ替える
    repo = createRepository({
      findTsumeshogiBySfens: vi.fn().mockResolvedValue(
        new Map([
          ['A', 'id-a'],
          ['B', 'id-b'],
        ]),
      ),
      findTsumeshogiByKeys: vi.fn().mockResolvedValue(
        new Map([
          ['3:1', 'id-a'],
          ['3:2', 'id-b'],
        ]),
      ),
    })
    const swapped: TsumeshogiExportItem[] = [
      { sfen: 'B', moveCount: 3, problemNumber: 1, status: 'published' },
      { sfen: 'A', moveCount: 3, problemNumber: 2, status: 'published' },
    ]
    const service = new BackupService(repo)
    const result = await service.importTsumeshogiFromData(swapped, { duplicateAction: 'overwrite' })

    expect(result).toMatchObject({ created: 0, updated: 2 })
    expect(repo.writeTsumeshogiImport).toHaveBeenCalledTimes(1)
    expect(repo.writeTsumeshogiImport).toHaveBeenCalledWith([
      { item: swapped[0], existingId: 'id-b' },
      { item: swapped[1], existingId: 'id-a' },
    ])
  })

  it('上書き: 局面が別の番号へ移り、空いた番号に新しい局面が入る（移る問題は上書き、新しい局面は追加）', async () => {
    // DB: A=第1問、B=第2問。ファイル: 新しい C を第1問、A を第2問、B を第3問へ
    repo = createRepository({
      findTsumeshogiBySfens: vi.fn().mockResolvedValue(
        new Map([
          ['A', 'id-a'],
          ['B', 'id-b'],
        ]),
      ),
      findTsumeshogiByKeys: vi.fn().mockResolvedValue(
        new Map([
          ['3:1', 'id-a'],
          ['3:2', 'id-b'],
        ]),
      ),
    })
    const file: TsumeshogiExportItem[] = [
      { sfen: 'C', moveCount: 3, problemNumber: 1, status: 'published' },
      { sfen: 'A', moveCount: 3, problemNumber: 2, status: 'published' },
      { sfen: 'B', moveCount: 3, problemNumber: 3, status: 'published' },
    ]
    const service = new BackupService(repo)
    const result = await service.importTsumeshogiFromData(file, { duplicateAction: 'overwrite' })

    expect(result).toMatchObject({ created: 1, updated: 2 })
    expect(result.diff.added.map((d) => d.label)).toEqual(['3手詰 第1問'])
    expect(repo.writeTsumeshogiImport).toHaveBeenCalledWith([
      { item: file[0], existingId: null },
      { item: file[1], existingId: 'id-a' },
      { item: file[2], existingId: 'id-b' },
    ])
  })

  it('取り込むと同じ手数・問題番号が2つになるとき: dry run でもエラーにし、何も書かない', async () => {
    // DB: A=第1問、B=第2問。ファイルは A だけを第2問にする → B（ファイルにない）と番号がぶつかる
    repo = createRepository({
      findTsumeshogiBySfens: vi.fn().mockResolvedValue(new Map([['A', 'id-a']])),
      findTsumeshogiByKeys: vi.fn().mockResolvedValue(new Map([['3:2', 'id-b']])),
    })
    const service = new BackupService(repo)
    const moveA: TsumeshogiExportItem[] = [
      { sfen: 'A', moveCount: 3, problemNumber: 2, status: 'published' },
    ]
    for (const dryRun of [true, false]) {
      await expect(
        service.importTsumeshogiFromData(moveA, { duplicateAction: 'overwrite' }, { dryRun }),
      ).rejects.toMatchObject({ code: 'TSUMESHOGI_IMPORT_CONFLICT' })
    }
    expect(repo.writeTsumeshogiImport).not.toHaveBeenCalled()
  })

  it('ファイルの中で同じ手数・問題番号が2つあるときもエラー', async () => {
    const service = new BackupService(repo)
    await expect(
      service.importTsumeshogiFromData(
        [
          { sfen: 'X', moveCount: 7, problemNumber: 9, status: 'published' },
          { sfen: 'Y', moveCount: 7, problemNumber: 9, status: 'published' },
        ],
        { duplicateAction: 'overwrite' },
      ),
    ).rejects.toMatchObject({ code: 'TSUMESHOGI_IMPORT_CONFLICT' })
    expect(repo.writeTsumeshogiImport).not.toHaveBeenCalled()
  })
})

// =============================================================================
// レッスン
// =============================================================================

describe('レッスンの取り込み（差分）', () => {
  /** DB にあるコース（order 1）: セクション2つ、レッスン3つ */
  const existing: CourseForDiff = {
    id: 'course-1',
    title: '駒の動き',
    description: '',
    status: 'published',
    sections: [
      {
        id: 's1',
        order: 1,
        title: '歩',
        lessons: [
          {
            id: 'l1',
            order: 1,
            title: '歩の動き',
            kind: 'normal',
            heartCost: null,
            problems: [{ ...problem(1), content: null }],
          },
          {
            id: 'l2',
            order: 2,
            title: '歩の成り',
            kind: 'normal',
            heartCost: null,
            problems: [{ ...problem(1), content: null }],
          },
        ],
      },
      {
        id: 's2',
        order: 2,
        title: '香',
        lessons: [
          {
            id: 'l3',
            order: 1,
            title: '香の動き',
            kind: 'normal',
            heartCost: null,
            problems: [{ ...problem(1), content: null }],
          },
        ],
      },
    ],
  }

  /** 取り込むファイル: 「歩」は1つ目そのまま・2つ目なし・新しいレッスン、「香」はなし、新しい章も1つ */
  const incoming: CourseExport[] = [
    {
      order: 1,
      title: '駒の動き',
      description: '',
      status: 'published',
      sections: [
        {
          order: 1,
          title: '歩',
          lessons: [
            { order: 1, title: '歩の動き', kind: 'normal', problems: [problem(1)] },
            { order: 2, title: '歩で取る', kind: 'normal', problems: [problem(1, 'とるにゃ')] },
          ],
        },
      ],
    },
    {
      order: 2,
      title: '基本のルール',
      description: '',
      status: 'draft',
      sections: [
        {
          order: 1,
          title: '二歩',
          lessons: [{ order: 1, title: '二歩はだめ', kind: 'normal', problems: [] }],
        },
      ],
    },
  ]

  function overwriteRepository() {
    return createRepository({
      findCourseIndex: vi.fn().mockResolvedValue([{ id: 'course-1', order: 1, key: 'course-1' }]),
      findCourseStructure: vi.fn().mockResolvedValue({
        sections: existing.sections.map((s) => ({
          id: s.id,
          order: s.order,
          title: s.title,
          key: s.id,
          lessons: s.lessons.map((l) => ({ id: l.id, order: l.order, title: l.title, key: l.id })),
        })),
      }),
      findCourseForDiff: vi.fn().mockResolvedValue(existing),
      findLessonLearners: vi.fn().mockResolvedValue(
        new Map([
          ['l1', new Set(['u1', 'u2'])],
          ['l3', new Set(['u1', 'u3'])],
        ]),
      ),
    })
  }

  it('dry run（上書き）: 書き込まず、足す・変わる・消えるの名前と、消えるレッスンの人数を返す', async () => {
    const repo = overwriteRepository()
    const service = new BackupService(repo)
    const result = await service.importLessonFromData(
      incoming,
      { duplicateAction: 'overwrite' },
      { dryRun: true },
    )

    expect(repo.runInTransaction).not.toHaveBeenCalled()
    expect(repo.overwriteCourseInPlace).not.toHaveBeenCalled()
    expect(repo.createCourseWithNested).not.toHaveBeenCalled()
    expect(result).toMatchObject({ dryRun: true, total: 2, created: 1, updated: 1, skipped: 0 })

    const { diff } = result
    expect(diff.courses.added.map((c) => c.title)).toEqual(['基本のルール'])
    expect(diff.courses.updated.map((c) => c.title)).toEqual(['駒の動き'])
    expect(diff.sections.added.map((s) => s.title)).toEqual(['二歩'])
    expect(diff.sections.deleted).toEqual([{ course: '駒の動き', title: '香' }])
    expect(diff.sections.unchangedCount).toBe(1)
    // 「歩の成り」は順番で「歩で取る」に対応づく（ID を残して中身を入れ替える）ので「変わる」
    expect(diff.lessons.updated.map((l) => l.title)).toEqual(['歩で取る'])
    expect(diff.lessons.added.map((l) => l.title)).toEqual(['二歩はだめ'])
    expect(diff.lessons.deleted).toEqual([
      { course: '駒の動き', section: '香', title: '香の動き', learnerCount: 2 },
    ])
    expect(diff.lessons.unchangedCount).toBe(1)
    expect(diff.deletedLessonLearnerCount).toBe(2)
  })

  it('実際に取り込むと、トランザクションの中で同じ差分を返して書き込む', async () => {
    const repo = overwriteRepository()
    const service = new BackupService(repo)
    const result = await service.importLessonFromData(incoming, { duplicateAction: 'overwrite' })

    expect(repo.runInTransaction).toHaveBeenCalledTimes(1)
    expect(repo.overwriteCourseInPlace).toHaveBeenCalledTimes(1)
    expect(repo.createCourseWithNested).toHaveBeenCalledTimes(1)
    expect(result.dryRun).toBe(false)
    expect(result.diff.lessons.deleted.map((l) => l.title)).toEqual(['香の動き'])
  })

  it('同じ中身を上書きすると「変わらない」になる', async () => {
    const same: CourseExport = {
      order: 1,
      title: '駒の動き',
      description: '',
      status: 'published',
      sections: existing.sections.map((s) => ({
        order: s.order,
        title: s.title,
        lessons: s.lessons.map((l) => ({
          order: l.order,
          title: l.title,
          kind: 'normal' as const,
          problems: [problem(1)],
        })),
      })),
    }
    const repo = overwriteRepository()
    const result = await new BackupService(repo).importLessonFromData(
      [same],
      { duplicateAction: 'overwrite' },
      { dryRun: true },
    )
    expect(result.diff.courses.unchanged.map((c) => c.title)).toEqual(['駒の動き'])
    expect(result.diff.courses.updated).toEqual([])
    expect(result.diff.lessons.updated).toEqual([])
    expect(result.diff.lessons.deleted).toEqual([])
    expect(result.diff.lessons.unchangedCount).toBe(3)
  })

  it('ハートの数だけ変えても「変わる」になり、書き込む中身に数が入る', async () => {
    const changed: CourseExport = {
      order: 1,
      title: '駒の動き',
      description: '',
      status: 'published',
      sections: existing.sections.map((s) => ({
        order: s.order,
        title: s.title,
        lessons: s.lessons.map((l) => ({
          order: l.order,
          title: l.title,
          kind: 'normal' as const,
          ...(l.id === 'l2' && { heartCost: 2 }),
          problems: [problem(1)],
        })),
      })),
    }
    const repo = overwriteRepository()
    const result = await new BackupService(repo).importLessonFromData([changed], {
      duplicateAction: 'overwrite',
    })
    expect(result.diff.lessons.updated.map((l) => l.title)).toEqual(['歩の成り'])
    expect(result.diff.lessons.unchangedCount).toBe(2)
    const written = vi.mocked(repo.overwriteCourseInPlace).mock.calls[0]?.[1]
    const lessons = written?.sections.flatMap((s) => s.lessons) ?? []
    expect(lessons.map((l) => l.heartCost)).toEqual([null, 2, null])
  })

  it('スキップ: すでにあるコースはスキップに出て、中身は読まない', async () => {
    const repo = overwriteRepository()
    const result = await new BackupService(repo).importLessonFromData(
      incoming,
      { duplicateAction: 'skip' },
      { dryRun: true },
    )
    expect(repo.findCourseForDiff).not.toHaveBeenCalled()
    expect(result.diff.courses.skipped.map((c) => c.title)).toEqual(['駒の動き'])
    expect(result.diff.courses.added.map((c) => c.title)).toEqual(['基本のルール'])
    expect(result.diff.lessons.deleted).toEqual([])
  })

  describe('key（取り込み直しで記録を戻す）', () => {
    /** いまの「駒の動き」と同じ中身に、key を付けたもの */
    function keyed(overrides: (c: CourseExport) => void = () => {}): CourseExport {
      const course: CourseExport = {
        key: 'course-1',
        order: 1,
        title: '駒の動き',
        description: '',
        status: 'published',
        sections: existing.sections.map((s) => ({
          key: s.id,
          order: s.order,
          title: s.title,
          lessons: s.lessons.map((l) => ({
            key: l.id,
            order: l.order,
            title: l.title,
            kind: 'normal' as const,
            problems: [problem(1)],
          })),
        })),
      }
      overrides(course)
      return course
    }

    it('消したレッスンの key があれば、控えの ID で作り直し、記録が戻る人数を出す', async () => {
      const repo = overwriteRepository()
      repo.findLessonTombstones = vi.fn().mockResolvedValue(new Map([['k-gone', 'old-lesson']]))
      repo.findLessonLearners = vi
        .fn()
        .mockResolvedValue(new Map([['old-lesson', new Set(['u1', 'u9'])]]))
      const course = keyed((c) => {
        c.sections[0]?.lessons.push({
          key: 'k-gone',
          order: 3,
          title: '歩の成り',
          kind: 'normal',
          problems: [],
        })
      })
      const result = await new BackupService(repo).importLessonFromData([course], {
        duplicateAction: 'overwrite',
      })

      const plan = vi.mocked(repo.overwriteCourseInPlace).mock.calls[0]?.[1]
      const added = plan?.sections[0]?.lessons[2]
      expect(added).toMatchObject({ existingId: null, key: 'k-gone', restoreId: 'old-lesson' })
      expect(plan?.restoreIds).toEqual(['old-lesson'])
      expect(result.diff.lessons.added).toEqual([
        {
          course: '駒の動き',
          section: '歩',
          title: '歩の成り',
          restored: true,
          restoredLearnerCount: 2,
        },
      ])
    })

    it('名前・順番が変わっても key が同じなら同じレッスン（変わる）', async () => {
      const repo = overwriteRepository()
      const course = keyed((c) => {
        const lessons = c.sections[0]?.lessons ?? []
        lessons.reverse()
        lessons.forEach((l, i) => {
          l.order = i + 1
        })
        if (lessons[0]) lessons[0].title = '歩で取る（直した）'
      })
      const result = await new BackupService(repo).importLessonFromData(
        [course],
        { duplicateAction: 'overwrite' },
        { dryRun: true },
      )
      expect(result.diff.lessons.added).toEqual([])
      expect(result.diff.lessons.deleted).toEqual([])
      expect(result.diff.lessons.updated.map((l) => l.title)).toEqual([
        '歩で取る（直した）',
        '歩の動き',
      ])
    })

    it('同じコースの別のセクションへ動かしたレッスンは、同じ ID で作り直し「消える」に出さない', async () => {
      const repo = overwriteRepository()
      repo.findLessonKeyOwners = vi
        .fn()
        .mockResolvedValue(new Map([['l3', { id: 'l3', courseId: 'course-1' }]]))
      const course = keyed((c) => {
        const moved = c.sections[1]?.lessons.pop()
        if (moved) c.sections[0]?.lessons.push({ ...moved, order: 3 })
      })
      const result = await new BackupService(repo).importLessonFromData(
        [course],
        { duplicateAction: 'overwrite' },
        { dryRun: true },
      )
      expect(result.diff.lessons.deleted).toEqual([])
      expect(result.diff.lessons.added).toEqual([
        expect.objectContaining({ title: '香の動き', restored: true, restoredLearnerCount: 2 }),
      ])
      expect(result.diff.deletedLessonLearnerCount).toBe(0)
    })

    it('ほかのコースにある key のレッスンは取り込まない（IMPORT_KEY_CONFLICT）', async () => {
      const repo = overwriteRepository()
      repo.findLessonKeyOwners = vi
        .fn()
        .mockResolvedValue(new Map([['k-other', { id: 'x', courseId: 'course-9' }]]))
      const course = keyed((c) => {
        c.sections[0]?.lessons.push({
          key: 'k-other',
          order: 3,
          title: 'よそのレッスン',
          kind: 'normal',
          problems: [],
        })
      })
      await expect(
        new BackupService(repo).importLessonFromData(
          [course],
          { duplicateAction: 'overwrite' },
          { dryRun: true },
        ),
      ).rejects.toMatchObject({ code: 'IMPORT_KEY_CONFLICT' })
    })

    it('コースは順番が変わっても key で照らし合わせる', async () => {
      const repo = overwriteRepository()
      const course = keyed((c) => {
        c.order = 5
      })
      await new BackupService(repo).importLessonFromData([course], { duplicateAction: 'overwrite' })
      expect(repo.createCourseWithNested).not.toHaveBeenCalled()
      expect(vi.mocked(repo.overwriteCourseInPlace).mock.calls[0]?.[0]).toBe('course-1')
      expect(vi.mocked(repo.overwriteCourseInPlace).mock.calls[0]?.[1].order).toBe(5)
    })

    it('key のないコースを順番で照らし合わせたら、ファイルの key を付ける', async () => {
      const repo = overwriteRepository()
      const course = keyed((c) => {
        c.key = 'ag:駒の動き'
      })
      await new BackupService(repo).importLessonFromData([course], { duplicateAction: 'overwrite' })
      expect(vi.mocked(repo.overwriteCourseInPlace).mock.calls[0]?.[1].key).toBe('ag:駒の動き')
    })
  })
})
