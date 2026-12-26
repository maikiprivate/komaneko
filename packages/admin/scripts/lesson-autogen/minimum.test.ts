/**
 * 最小コース「駒の動かし方」の自動生成のテスト
 *
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - アプリの判定: アプリの盤面で指せる手をすべて列挙し、アプリの判定（parseSfenMove / movesMatch）で
 *   正解になる手が「指示文どおりの手」とちょうど一致するか。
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
import {
  appGetAllLegalMoves,
  appGetDropPositions,
  appGetPossibleMoves,
  appGetPromotionOptions,
  appIsCheck,
  appIsCheckmate,
  appIsDropPawnMate,
  appMakeDrop,
  appMakeMove,
  appParseSfen,
  appPieceValues,
  movesMatch,
  parseSfenMove,
} from './appLogic'
import { type GeneratedProblem, type LessonFullExport, generateCourse } from './generator'
import { MATE3_SOURCES, deriveMate1, matingMoves } from './patterns/mate'
import { minimumCourse } from './patterns/minimum'
import { createRng } from './rng'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(minimumCourse, createRng(seed), EXPORTED_AT)

// =============================================================================
// アプリの操作をまねる
// =============================================================================

/** アプリの盤面で先手が指せる手をすべて列挙する（駒を動かす手＋持ち駒を打つ手） */
function allUiMoves(state: BoardState): SequenceMove[] {
  const moves: SequenceMove[] = []
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      if (!piece || piece.owner !== 'sente') continue
      const from = { row, col }
      for (const to of appGetPossibleMoves(state.board, from, piece)) {
        for (const promote of appGetPromotionOptions(piece.type, from, to, 'sente')) {
          moves.push({ type: 'move', from, to, ...(promote && { promote: true }) })
        }
      }
    }
  }
  for (const [piece, n] of Object.entries(state.capturedPieces.sente)) {
    if (!n) continue
    for (const to of appGetDropPositions(state.board, piece as PieceType, 'sente')) {
      moves.push({ type: 'drop', piece: piece as PieceType, to })
    }
  }
  return moves
}

function appApply(state: BoardState, move: SequenceMove): BoardState {
  if (move.type === 'drop' && move.piece) return appMakeDrop(state, move.piece, move.to, 'sente')
  if (move.type === 'move' && move.from) {
    return appMakeMove(state, move.from, move.to, move.promote ?? false)
  }
  throw new Error('不正な手')
}

/** アプリの判定（useLessonGame）: moveTree のどれかの1手目と一致すれば正解 */
function judgedCorrect(moveTree: string[][], move: SequenceMove): boolean {
  return moveTree.some((seq) => {
    const first = parseSfenMove(seq[0])
    return first !== null && movesMatch(move, first)
  })
}

// =============================================================================
// 指示文どおりの手か（生成とは別に、アプリ側のルールで決める）
// =============================================================================

interface Ctx {
  state: BoardState
  instruction: string
  legal: SequenceMove[]
}

const pieceOf = (s: BoardState, m: SequenceMove): PieceType | undefined =>
  m.type === 'drop' ? m.piece : m.from ? s.board[m.from.row][m.from.col]?.type : undefined
const capturedOf = (s: BoardState, m: SequenceMove) => {
  const p = m.type === 'move' ? s.board[m.to.row][m.to.col] : null
  return p?.owner === 'gote' ? p : null
}
const delta = (m: SequenceMove) =>
  m.from ? { dr: m.to.row - m.from.row, dc: m.to.col - m.from.col } : null

/** 指した後、その駒が相手の駒をねらっているか（次に取れるか） */
function attacksEnemyAfter(s: BoardState, m: SequenceMove): boolean {
  const next = appApply(s, m)
  const piece = next.board[m.to.row][m.to.col]
  if (!piece) return false
  return appGetPossibleMoves(next.board, m.to, piece).some(
    (p: Position) => next.board[p.row][p.col]?.owner === 'gote',
  )
}

/** 指示文の向き（「右斜め後ろ」「真後ろ」「右に」など）を、駒の動いた向きに直す */
function directionInInstruction(text: string): { dr: number; dc: number } {
  const dc = text.includes('右') ? 1 : text.includes('左') ? -1 : 0
  const dr = text.includes('後ろ') ? 1 : text.includes('前') ? -1 : 0
  return { dr, dc }
}

const movesPiece = (type: PieceType) => (m: SequenceMove, c: Ctx) => pieceOf(c.state, m) === type
const captures = (m: SequenceMove, c: Ctx) => capturedOf(c.state, m) !== null
const both =
  (...fs: ((m: SequenceMove, c: Ctx) => boolean)[]) =>
  (m: SequenceMove, c: Ctx) =>
    fs.every((f) => f(m, c))
const towardInstruction = (m: SequenceMove, c: Ctx) => {
  const d = delta(m)
  const want = directionInInstruction(c.instruction)
  return d !== null && d.dr === want.dr && d.dc === want.dc
}
const givesCheck = (m: SequenceMove, c: Ctx) => appIsCheck(appApply(c.state, m).board, 'gote')

/** 型ごとの「指示文どおりの手」（合法手であることは別に確かめる） */
const INTENDED: Record<string, (m: SequenceMove, c: Ctx) => boolean> = {
  'fu-free': movesPiece('fu'),
  'fu-capture': both(movesPiece('fu'), captures),
  'fu-blocked': movesPiece('fu'),
  'kyo-free': movesPiece('kyo'),
  'kyo-capture': both(movesPiece('kyo'), captures),
  'kyo-which': both(movesPiece('kyo'), captures),
  'kei-free': movesPiece('kei'),
  'kei-jump': movesPiece('kei'),
  'kei-capture': both(movesPiece('kei'), captures),
  'gin-free': movesPiece('gin'),
  'gin-back': both(movesPiece('gin'), towardInstruction),
  'gin-capture': both(movesPiece('gin'), captures),
  'kin-free-basic': movesPiece('kin'),
  'kin-target': both(movesPiece('kin'), towardInstruction),
  'kin-capture': both(movesPiece('kin'), captures),
  'kin-vs-gin': captures,
  'kaku-free': movesPiece('kaku'),
  'kaku-capture': both(movesPiece('kaku'), captures),
  'kaku-blocked': both(movesPiece('kaku'), captures),
  'kaku-back': both(movesPiece('kaku'), captures),
  'hi-free': movesPiece('hi'),
  'hi-side': both(movesPiece('hi'), captures),
  'hi-blocked': both(movesPiece('hi'), captures),
  'hi-back': both(movesPiece('hi'), captures),
  'ou-free': movesPiece('ou'),
  'ou-safe': movesPiece('ou'),
  'ou-capture': both(movesPiece('ou'), captures),
  'take-to-hand': captures,
  'take-value': (m, c) => {
    const target = capturedOf(c.state, m)
    if (!target) return false
    const best = Math.max(
      ...c.legal.map((x) => capturedOf(c.state, x)).map((p) => (p ? appPieceValues[p.type] : 0)),
    )
    return appPieceValues[target.type] === best
  },
  'take-safe': (m, c) => {
    if (!captures(m, c) || pieceOf(c.state, m) !== 'kin') return false
    const next = appApply(c.state, m)
    return !appGetAllLegalMoves(next, 'gote').some(
      (r: { to: Position }) => r.to.row === m.to.row && r.to.col === m.to.col,
    )
  },
  'naru-fu': (m, c) => movesPiece('fu')(m, c) && m.promote === true,
  'naru-hi': (m, c) => movesPiece('hi')(m, c) && captures(m, c) && m.promote === true,
  'naru-gin-narazu': (m, c) => movesPiece('gin')(m, c) && m.to.row <= 2 && !m.promote,
  'naru-to': both(movesPiece('to'), towardInstruction),
  'utsu-free': (m) => m.type === 'drop' && m.piece === 'kin',
  'utsu-fu': (m, c) => m.type === 'drop' && m.piece === 'fu' && attacksEnemyAfter(c.state, m),
  'utsu-kei': (m, c) => m.type === 'drop' && m.piece === 'kei' && attacksEnemyAfter(c.state, m),
  'oute-give': givesCheck,
  'oute-escape': movesPiece('ou'),
  'oute-capture': captures,
  'oute-aigoma': (m) => m.type === 'drop',
  'nifu-all': (m) => m.type === 'drop' && m.piece === 'fu',
  'nifu-target': (m, c) => m.type === 'drop' && m.piece === 'fu' && attacksEnemyAfter(c.state, m),
  uchifuzume: (m, c) => m.type === 'drop' && givesCheck(m, c),
  ikidokoro: movesPiece('kei'),
  'mate1-from-mate3': (m, c) => appIsCheckmate(appApply(c.state, m), 'gote'),
}

/** 指せる手がすべて正解でもよい型（「好きな所へ」） */
const FREE = new Set(['fu-free', 'kei-free', 'gin-free', 'kin-free-basic', 'ou-free', 'utsu-free'])

function toSequenceMove(m: {
  type: string
  from?: Position
  to: Position
  promote?: boolean
  piece?: PieceType
}): SequenceMove {
  return m.type === 'drop'
    ? { type: 'drop', to: m.to, piece: m.piece }
    : { type: 'move', from: m.from, to: m.to, ...(m.promote && { promote: true }) }
}

/** 1問を確かめる。問題があればその説明を返す */
function checkProblem(label: string, p: GeneratedProblem): string[] {
  const errors: string[] = []
  const intended = INTENDED[p.patternId]
  if (!intended) return [`${label}: 型 ${p.patternId} の確認方法がない`]
  if (p.moveTree.some((seq) => seq.length !== 1)) errors.push(`${label}: 1手で終わらない手順がある`)

  const state = appParseSfen(p.sfen)
  const legal = appGetAllLegalMoves(state, 'sente').map(toSequenceMove)
  const c: Ctx = { state, instruction: p.instruction, legal }
  const ui = allUiMoves(state)
  const isLegal = (m: SequenceMove) => legal.some((l) => movesMatch(m, l))

  for (const m of ui) {
    const judged = judgedCorrect(p.moveTree, m)
    const expected = isLegal(m) && intended(m, c)
    if (judged !== expected) {
      errors.push(`${label}: ${JSON.stringify(m)} の判定が ${judged}（期待 ${expected}）`)
    }
  }
  // 正解の手はすべてアプリで指せる（指せない正解があると、解けない問題になる）
  for (const seq of p.moveTree) {
    const parsed = parseSfenMove(seq[0])
    if (!parsed || !ui.some((m) => movesMatch(m, parsed))) {
      errors.push(`${label}: 正解の手 ${seq[0]} をアプリで指せない`)
    }
  }
  if (!FREE.has(p.patternId) && ui.every((m) => judgedCorrect(p.moveTree, m))) {
    errors.push(`${label}: 間違える手がない`)
  }
  return errors
}

const COORD = /[１２３４５６７８９][一二三四五六七八九]|[1-9][a-i]/

// =============================================================================
// テスト
// =============================================================================

describe('最小コース「駒の動かし方」の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generate(42).data))
    expect(JSON.stringify(generate(42).data)).not.toBe(JSON.stringify(generate(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'minimum-course.json'), 'utf-8'),
    ) as LessonFullExport
    expect(generate(42).data).toEqual(committed)
  })

  it('コースの構成: 14レッスン・約50問、1レッスン3〜4問', () => {
    const { data } = generate(42)
    const course = data.items[0]
    expect(course.title).toBe('駒の動かし方')
    expect(course.order).toBe(1)
    expect(course.status).toBe('draft')
    const lessons = course.sections.flatMap((s) => s.lessons)
    expect(lessons).toHaveLength(14)
    expect(lessons.map((l) => l.title)).toEqual([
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
      '1手詰め',
    ])
    for (const l of lessons) {
      expect(l.problems.length).toBeGreaterThanOrEqual(3)
      expect(l.problems.length).toBeLessThanOrEqual(4)
    }
    const total = lessons.reduce((n, l) => n + l.problems.length, 0)
    expect(total).toBeGreaterThanOrEqual(45)
    expect(total).toBeLessThanOrEqual(55)
  })

  it('指示文・解説は駒猫の口調で、指示文に座標を使わない', () => {
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generate(seed).lessons) {
        for (const p of l.problems) {
          expect(p.instruction).toMatch(/にゃ/)
          expect(p.explanation).toMatch(/にゃ/)
          expect(p.instruction).not.toMatch(COORD)
          expect(p.playerTurn).toBe('black')
        }
      }
    }
  })

  it('「成る」を習う前のレッスン（駒の動き・駒を取る）では、成りの選択が出る手がない', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generate(seed).lessons) {
        if (l.sectionTitle !== '駒の動き' && l.lessonTitle !== '駒を取る') continue
        for (const p of l.problems) {
          const promotions = allUiMoves(appParseSfen(p.sfen)).filter((m) => m.promote)
          expect(promotions, `${l.lessonTitle} ${p.sfen}`).toHaveLength(0)
        }
      }
    }
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる', () => {
    const errors = generate(42).lessons.flatMap((l) =>
      l.problems.flatMap((p, i) => checkProblem(`${l.lessonTitle} 問${i + 1}`, p)),
    )
    expect(errors).toEqual([])
  })

  it('seed 1〜100: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 100; seed++) {
      const { data, lessons } = generate(seed)
      errors.push(...validateExport(data).map((e) => `seed=${seed}: ${e}`))
      for (const l of lessons) {
        for (const [i, p] of l.problems.entries()) {
          problems++
          const label = `seed=${seed} ${l.lessonTitle} 問${i + 1}`
          errors.push(...checkProblem(label, p))
          // 管理画面の手順ツリーに読み込んで、同じ moveTree に戻る
          const back = serializeMoveTree(deserializeMoveTree(p.moveTree, p.sfen))
          if (JSON.stringify([...back].sort()) !== JSON.stringify([...p.moveTree].sort())) {
            errors.push(`${label}: 管理画面の手順ツリーに読み込むと moveTree が変わる`)
          }
        }
      }
    }
    expect(problems).toBe(100 * 49)
    expect(errors).toEqual([])
  })

  it('打ち歩詰め: 玉の前に歩を打つ手はアプリで押せるが、不正解になる', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      const lesson = generate(seed).lessons.find((l) => l.lessonTitle === '反則（禁じ手）')
      const p = lesson?.problems.find((x) => x.patternId === 'uchifuzume')
      if (!p) throw new Error('打ち歩詰めの問題がない')
      const state = appParseSfen(p.sfen)
      const king = state.board
        .flatMap((row, r) => row.map((pc, col) => ({ pc, r, col })))
        .find((x) => x.pc?.type === 'ou' && x.pc.owner === 'gote')
      if (!king) throw new Error('相手の玉がない')
      const front = { row: king.r + 1, col: king.col }
      expect(appIsDropPawnMate(state, front, 'sente')).toBe(true)
      const drop: SequenceMove = { type: 'drop', piece: 'fu', to: front }
      expect(allUiMoves(state).some((m) => movesMatch(m, drop))).toBe(true)
      expect(judgedCorrect(p.moveTree, drop)).toBe(false)
    }
  })
})

describe('1手詰め（3手詰めから2手進めて作る）', () => {
  it('元の3手詰めは、詰将棋の初期データ（api/prisma/seed.ts の3手詰め10問）と同じ', () => {
    const seed = readFileSync(join(__dirname, '../../../api/prisma/seed.ts'), 'utf-8')
    const mate3 = [...seed.matchAll(/sfen: '([^']+)', moveCount: 3/g)].map((m) => m[1])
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
