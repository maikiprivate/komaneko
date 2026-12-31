/**
 * 最小コース「駒の動かし方」の自動生成のテスト
 *
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - アプリの判定: レッスン画面と同じ関数（convertProblem / sequence）で問題を進め、
 *   アプリの盤面で指せる手をすべて試して、正解になる手が「指示文どおりの手」とちょうど一致するか。
 *   2手の問題（自分→相手の応手→自分）は、相手の応手が相手にいちばん良い手かと、応手の後の局面でも同じことを確かめる。
 *   「指示文どおりの手」は生成とは別に、アプリ側のルール（app/lib/shogi の合法手・王手・詰み）で決める
 * - 多数のシードで壊れた問題が出ないか
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { SequenceMove } from '../../../app/mocks/lessonData'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import { applyMove } from '../../src/lib/shogi/moveGenerator'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Position } from '../../src/lib/shogi/types'
import { allUiMoves, checkProblem, playerStates, toAppProblem, toSequenceMove } from './appCheck'
import {
  appGetAllLegalMoves,
  appIsDropPawnMate,
  appParseSfen,
  movesMatch,
  parseSfenMove,
} from './appLogic'
import { appMatchPlayerMove } from './appSequence'
import { type GeneratedLesson, type LessonFullExport, generateCourse, stepMove } from './generator'
import { MATE3_SOURCES, deriveMate1, matingMoves } from './patterns/mate'
import { minimumCourse } from './patterns/minimum'
import { createRng } from './rng'
import { withStableKeys } from './stableKeys'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(minimumCourse, createRng(seed), EXPORTED_AT)

/** 生成を1シード1回にする（同じシードを何度も使うテストがあるため） */
const cache = new Map<number, ReturnType<typeof generate>>()
const generated = (seed: number) => {
  const hit = cache.get(seed)
  if (hit) return hit
  const g = generate(seed)
  cache.set(seed, g)
  return g
}

const COORD = /[１２３４５６７８９][一二三四五六七八九]|[1-9][a-i]/

const LESSON_TITLES = [
  '歩の動き',
  '香の動き',
  '桂の動き',
  '銀の動き',
  '金の動き',
  '角の動き',
  '飛車の動き',
  '玉の動き',
  '駒を取る',
  '成る',
  '持ち駒を打つ',
  '王手',
  '反則（禁じ手）',
  '1手詰め（やさしい）',
  '1手詰め（むずかしい）',
]

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) => checkProblem(`seed=${seed} ${l.lessonTitle} 問${i + 1}`, p, i)),
  )

// =============================================================================
// テスト
// =============================================================================

describe('最小コース「駒の動かし方」の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'minimum-course.json'), 'utf-8'),
    ) as LessonFullExport
    expect(withStableKeys(generated(42).data)).toEqual(committed)
  })

  it('コースの構成: 15レッスン・86問、歩は4問、ほかの駒とルールのレッスンは6問、1手詰めは5問ずつ', () => {
    const { data } = generated(42)
    const course = data.items[0]
    expect(course.title).toBe('駒の動かし方')
    expect(course.order).toBe(1)
    expect(course.status).toBe('draft')
    const lessons = course.sections.flatMap((s) => s.lessons)
    expect(lessons.map((l) => l.title)).toEqual(LESSON_TITLES)
    for (const l of lessons) {
      expect(l.problems.length, l.title).toBe(
        l.title.startsWith('1手詰め') ? 5 : l.title === '歩の動き' ? 4 : 6,
      )
    }
    expect(lessons.reduce((n, l) => n + l.problems.length, 0)).toBe(86)
  })

  it('難しさ: 各レッスンの中は 易→難 の順で、駒とルールのレッスンは最後の2問が ★★★ で2手の問題か実戦の形', () => {
    const multi = new Set<string>()
    for (const l of generated(42).lessons) {
      const ds = l.problems.map((p) => p.difficulty ?? 0)
      expect(
        ds.every((d) => d >= 1 && d <= 3),
        l.lessonTitle,
      ).toBe(true)
      expect([...ds].sort(), l.lessonTitle).toEqual(ds)
      if (l.lessonTitle.startsWith('1手詰め')) continue
      expect(ds[0], l.lessonTitle).toBe(1)
      expect(ds.slice(-1)[0], l.lessonTitle).toBe(3)
      for (const p of l.problems)
        if (p.moveTree.some((path) => path.length > 1)) multi.add(l.lessonTitle)
    }
    // 2手の問題が入っていないのは、実戦の形（打ち歩詰め・反則）で終わるレッスンと、
    // 歩だけのレッスン（歩しか使えないと、守られた駒も2手のねらいも作れない）だけ
    expect(LESSON_TITLES.filter((t) => !t.startsWith('1手詰め') && !multi.has(t))).toEqual([
      '歩の動き',
      '反則（禁じ手）',
    ])
  })

  it('まだ習っていない駒を使わない（盤の上の駒と、両方の持ち駒。相手の手のあとの局面も）', () => {
    const order: PieceType[] = ['fu', 'kyo', 'kei', 'gin', 'kin', 'kaku', 'hi', 'ou']
    const promoted: PieceType[] = ['to', 'narikyo', 'narikei', 'narigin', 'uma', 'ryu']
    const learned = (title: string): Set<PieceType> | null => {
      const i = LESSON_TITLES.indexOf(title)
      if (i < order.length) return new Set(order.slice(0, i + 1))
      if (title === '駒を取る') return new Set(order)
      if (title.startsWith('1手詰め')) return null
      return new Set([...order, ...promoted])
    }
    const errors: string[] = []
    for (const seed of [42, ...Array.from({ length: 100 }, (_, k) => k + 1)]) {
      for (const l of generated(seed).lessons) {
        const allowed = learned(l.lessonTitle)
        if (!allowed) continue
        for (const [i, p] of l.problems.entries()) {
          for (const s of playerStates(p)) {
            const used = new Set<PieceType>()
            for (const row of s.board) for (const piece of row) if (piece) used.add(piece.type)
            for (const side of ['sente', 'gote'] as const) {
              for (const [t, n] of Object.entries(s.capturedPieces[side])) {
                if (n) used.add(t as PieceType)
              }
            }
            for (const t of used) {
              if (!allowed.has(t)) errors.push(`seed=${seed} ${l.lessonTitle} 問${i + 1}: ${t}`)
            }
          }
        }
      }
    }
    expect(errors).toEqual([])
  })

  it('検証（validate）は、まだ習っていない駒のある問題を落とす', () => {
    const data = structuredClone(generated(42).data)
    const fu = data.items[0].sections[0].lessons[0]
    expect(fu.title).toBe('歩の動き')
    expect(validateExport(data, minimumCourse)).toEqual([])
    // 歩のレッスンの1問目の左上に、相手の飛車を置く
    const p = fu.problems[0]
    const [board, ...rest] = p.sfen.split(' ')
    const ranks = board.split('/')
    const first = ranks[0].match(/^(\d)(.*)$/)
    expect(first, ranks[0]).not.toBeNull()
    if (!first) return
    ranks[0] = `r${Number(first[1]) - 1 || ''}${first[2]}`
    p.sfen = [ranks.join('/'), ...rest].join(' ')
    expect(validateExport(data, minimumCourse).join('\n')).toMatch(
      /歩の動き 問1: 初期局面にまだ習っていない駒（hi）/,
    )
    // コースの定義を渡さなければ、駒の制限は確かめない
    expect(validateExport(data)).toEqual([])
  })

  it('指示文・解説は駒猫の口調で、指示文に座標を使わない（手ごとの指示文も）', () => {
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems) {
          expect(p.instruction).toMatch(/にゃ/)
          expect(p.explanation).toMatch(/にゃ/)
          expect(p.instruction).not.toMatch(COORD)
          expect(p.playerTurn).toBe('black')
          for (const path of p.moveTree) {
            for (const step of path) {
              if (typeof step === 'string' || !step.instruction) continue
              expect(step.instruction).toMatch(/にゃ/)
              expect(step.instruction).not.toMatch(COORD)
            }
          }
        }
      }
    }
  })

  it('「成る」を習う前のレッスン（駒の動き・駒を取る）では、どの局面でも成りの選択が出ない', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        if (l.sectionTitle !== '駒の動き' && l.lessonTitle !== '駒を取る') continue
        for (const p of l.problems) {
          for (const s of playerStates(p)) {
            const promotions = allUiMoves(s).filter((m) => m.promote)
            expect(promotions, `${l.lessonTitle} ${p.sfen}`).toHaveLength(0)
          }
        }
      }
    }
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる（2手の問題は3手目も）', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  })

  it('seed 1〜100: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 100; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, minimumCourse).map((e) => `seed=${seed}: ${e}`))
      errors.push(...checkLessons(seed, lessons))
      for (const l of lessons) {
        for (const [i, p] of l.problems.entries()) {
          problems++
          // 管理画面の手順ツリーに読み込んで、同じ moveTree に戻る
          const back = serializeMoveTree(deserializeMoveTree(p.moveTree, p.sfen))
          const key = (t: unknown[]) => JSON.stringify(t.map((x) => JSON.stringify(x)).sort())
          if (key(back) !== key(p.moveTree)) {
            errors.push(
              `seed=${seed} ${l.lessonTitle} 問${i + 1}: 管理画面の手順ツリーに読み込むと moveTree が変わる`,
            )
          }
        }
      }
    }
    expect(problems).toBe(100 * 86)
    expect(errors).toEqual([])
  }, 600_000)

  it('打ち歩詰め: 玉の前に歩を打つ手はアプリで押せるが、不正解になる', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      const lesson = generated(seed).lessons.find((l) => l.lessonTitle === '反則（禁じ手）')
      for (const id of ['uchifuzume', 'uchifuzume-mate']) {
        const p = lesson?.problems.find((x) => x.patternId === id)
        if (!p) throw new Error(`${id} の問題がない`)
        const state = appParseSfen(p.sfen)
        const king = state.board
          .flatMap((row, r) => row.map((pc, col) => ({ pc, r, col })))
          .find((x) => x.pc?.type === 'ou' && x.pc.owner === 'gote')
        if (!king) throw new Error('相手の玉がない')
        const front = { row: king.r + 1, col: king.col }
        expect(appIsDropPawnMate(state, front, 'sente')).toBe(true)
        const drop: SequenceMove = { type: 'drop', piece: 'fu', to: front }
        expect(allUiMoves(state).some((m) => movesMatch(m, drop))).toBe(true)
        expect(appMatchPlayerMove(toAppProblem(p), [0], 0, drop)).toEqual([])
      }
    }
  })

  it('1手詰め: 頭金・腹金・香・飛車・銀・桂・角・実戦の形がそろい、打つ手と動かす手の両方がある', () => {
    const ids = new Set<string>()
    let drops = 0
    let moves = 0
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons.filter((x) => x.lessonTitle.startsWith('1手詰め'))) {
        for (const p of l.problems) {
          ids.add(p.patternId)
          for (const path of p.moveTree) {
            expect(path).toHaveLength(1)
            if (stepMove(path[0]).includes('*')) drops++
            else moves++
          }
        }
      }
    }
    expect([...ids].sort()).toEqual(
      [
        'mate-atama-kin-drop',
        'mate-atama-kin-move',
        'mate-hara-kin',
        'mate-kyo-drop',
        'mate-hi',
        'mate-gin',
        'mate-kei',
        'mate-kaku',
        'mate1-from-mate3',
      ].sort(),
    )
    expect(drops).toBeGreaterThan(0)
    expect(moves).toBeGreaterThan(0)
  })
})

describe('1手詰め（3手詰めから2手進めて作る）', () => {
  it('元の3手詰めは、詰将棋の初期データ（api/prisma/seed.ts の3手詰め10問）と同じ', () => {
    const seed = readFileSync(join(__dirname, '../../../api/prisma/seed.ts'), 'utf-8')
    // 余詰を直した問題は、直す前の SFEN（コメントの「もと: …」）を使う。1手詰めは2手進めた局面から作るので、
    // 初手の余詰を直したかどうかで1手詰めは変わらない
    const mate3 = [
      ...seed.matchAll(/(?:（もと: ([^）]+)）\n\s*)?\{ sfen: '([^']+)', moveCount: 3/g),
    ].map((m) => m[1] ?? m[2])
    expect(mate3).toEqual([...MATE3_SOURCES])
  })

  it('元の局面から2手進めると1手詰めになり、駒を減らしても詰ませ方が変わらない', () => {
    let usable = 0
    for (let i = 0; i < MATE3_SOURCES.length; i++) {
      const d = deriveMate1(i)
      if (!d) continue
      usable++
      // 元の局面から、記録した2手を指すと「取り除く前の局面」になる
      let s = parseSfen(MATE3_SOURCES[i])
      for (const [k, m] of d.played.entries()) {
        const player = k === 0 ? 'sente' : 'gote'
        const found = appGetAllLegalMoves(s, player)
          .map(toSequenceMove)
          .find((x: SequenceMove) => {
            const parsed = parseSfenMove(m)
            return parsed !== null && movesMatch(x, parsed)
          })
        expect(found, `${i}: ${m}`).toBeDefined()
        s = applyMove(s, parseSfenMoveToAdmin(m, s))
      }
      expect(JSON.stringify(s.board)).toBe(JSON.stringify(d.before.board))
      // 1手目は王手、2手目の後は先手の番で1手詰め
      expect(matingMoves(d.before)).toEqual(d.mates)
      expect(matingMoves(d.state)).toEqual(d.mates)
      expect(d.mates.length).toBeGreaterThan(0)
    }
    expect(usable).toBe(MATE3_SOURCES.length)
  })
})

/** SFEN の手を管理画面の Move に直す（駒の種類は盤面から読む） */
function parseSfenMoveToAdmin(sfenMove: string, s: BoardState) {
  const parsed = parseSfenMove(sfenMove)
  if (!parsed) throw new Error(sfenMove)
  if (parsed.type === 'drop') {
    return { type: 'drop' as const, to: parsed.to, piece: parsed.piece as PieceType }
  }
  const from = parsed.from as Position
  const piece = s.board[from.row][from.col]
  if (!piece) throw new Error(`駒がない: ${sfenMove}`)
  return {
    type: 'move' as const,
    from,
    to: parsed.to,
    piece: piece.type,
    promote: parsed.promote ?? false,
  }
}
