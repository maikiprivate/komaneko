/**
 * 「手筋と囲い（試作）」の自動生成のテスト
 *
 * - 取り込みスキーマ・問題作成スキーマ・合法手の検証（validateExport）
 * - 型の性質を、生成とは別に確かめる（両取りが本当に決まるか、囲いが本当に完成するか）
 * - アプリの判定ロジック（parseSfenMove / movesMatch / 相手の自動応手）で、正解の手順だけが正解になるか
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { SequenceMove } from '../../../app/mocks/lessonData'
import { applyMoveFromSfen } from '../../src/lib/lesson/moveTreeUtils'
import { getPossibleMoves } from '../../src/lib/shogi/moveGenerator'
import { isCheck } from '../../src/lib/shogi/rules'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState } from '../../src/lib/shogi/types'
import {
  appGetDropPositions,
  appGetPossibleMoves,
  appGetPromotionOptions,
  appMakeDrop,
  appMakeMove,
  movesMatch,
  parseSfenMove,
} from './appLogic'
import { legalMoves } from './board'
import { type LessonFullExport, buildContext, generateCourse, stepMove } from './generator'
import { advancedCourse } from './patterns/advanced'
import { findCompletions, missingCount, sq } from './patterns/castle'
import { ginForkPattern, kakuOuteHishaPattern, keiForkPattern } from './patterns/tesuji'
import { createRng } from './rng'
import { withStableKeys } from './stableKeys'
import { analyzeAll, material } from './tactics'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(advancedCourse, createRng(seed), EXPORTED_AT)

// 手筋と囲いの問題は手がすべて文字列なので、文字列の手順として扱う
type ExportProblem = Omit<
  LessonFullExport['items'][0]['sections'][0]['lessons'][0]['problems'][0],
  'moveTree'
> & { moveTree: string[][] }
const lessonsOf = (data: LessonFullExport) =>
  data.items[0].sections.flatMap((s) =>
    s.lessons.map((l) => ({
      section: s.title,
      ...l,
      problems: l.problems.map(
        (p): ExportProblem => ({ ...p, moveTree: p.moveTree.map((seq) => seq.map(stepMove)) }),
      ),
    })),
  )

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
    for (const to of appGetDropPositions(state.board, piece as never, 'sente')) {
      moves.push({ type: 'drop', piece: piece as never, to })
    }
  }
  return moves
}

function appApply(state: BoardState, move: SequenceMove, player: 'sente' | 'gote'): BoardState {
  if (move.type === 'drop' && move.piece) return appMakeDrop(state, move.piece, move.to, player)
  if (move.type === 'move' && move.from) {
    return appMakeMove(state, move.from, move.to, move.promote ?? false)
  }
  throw new Error('不正な手')
}

/**
 * useLessonGame と同じ流れでレッスンを進め、各局面で正解・不正解になる手を数える
 * - 自分の番: 指せる手のうち、残っている正解手順の次の手と一致するものだけが正解
 * - 正解なら、相手の手（残っている手順の1つ目のもの）を自動で指す
 * 戻り値: 最後まで正解でたどり着いた手順の数
 */
function playThroughApp(problem: ExportProblem): number {
  const sequences = problem.moveTree.map((seq) =>
    seq.map((m) => {
      const parsed = parseSfenMove(m)
      if (!parsed) throw new Error(`アプリが読めない手: ${m}`)
      return parsed
    }),
  )
  let completed = 0
  const walk = (state: BoardState, index: number, active: number[]) => {
    const ui = allUiMoves(state)
    const expected = new Set(active.map((v) => problem.moveTree[v][index]))
    const correct = ui.filter((m) => active.some((v) => movesMatch(m, sequences[v][index])))
    // 正解の手はすべてアプリで指せて、正解以外の指せる手はすべて不正解
    expect(correct).toHaveLength(expected.size)
    expect(ui.length).toBeGreaterThan(correct.length)

    for (const move of correct) {
      const matching = active.filter((v) => movesMatch(move, sequences[v][index]))
      const afterMine = appApply(state, move, 'sente')
      const next = index + 1
      if (next >= sequences[matching[0]].length) {
        // 一致した手順はどれも、ここで終わっている
        for (const v of matching) expect(sequences[v]).toHaveLength(next)
        completed++
        continue
      }
      // 相手の手は、アプリと同じく最初に一致した手順のものを使う。ほかの手順でも同じ手のはず
      for (const v of matching)
        expect(problem.moveTree[v][next]).toBe(problem.moveTree[matching[0]][next])
      const afterOpponent = appApply(afterMine, sequences[matching[0]][next], 'gote')
      walk(afterOpponent, next + 1, matching)
    }
  }
  walk(
    parseSfen(problem.sfen),
    0,
    problem.moveTree.map((_, i) => i),
  )
  return completed
}

// =============================================================================
// テスト
// =============================================================================

describe('手筋と囲いの自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generate(42).data))
    expect(JSON.stringify(generate(42).data)).not.toBe(JSON.stringify(generate(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'advanced-lesson.json'), 'utf-8'),
    ) as LessonFullExport
    expect(withStableKeys(generate(42).data)).toEqual(committed)
  })

  it('コースの構成が仕様どおり（手筋3レッスン×3問、囲い2レッスン）', () => {
    const { data } = generate(42)
    const course = data.items[0]
    expect(course.order).toBe(901)
    expect(course.status).toBe('draft')
    expect(course.sections.map((s) => s.title)).toEqual(['手筋', '囲い'])
    expect(lessonsOf(data).map((l) => [l.title, l.problems.length])).toEqual([
      ['ふんどしの桂', 3],
      ['割り打ちの銀', 3],
      ['王手飛車', 3],
      ['美濃囲い', 3],
      ['舟囲い', 2],
    ])
    for (const l of lessonsOf(data)) {
      for (const p of l.problems) {
        expect(p.instruction).toMatch(/にゃ/)
        expect(p.explanation).toMatch(/にゃ/)
      }
      // 同じレッスンに同じ局面は出ない
      expect(new Set(l.problems.map((p) => p.sfen)).size).toBe(l.problems.length)
    }
  })

  it.each(Array.from({ length: 60 }, (_, i) => i + 1))(
    'seed=%i: 取り込みスキーマ・問題作成スキーマ・合法手の検証に通る',
    (seed) => {
      expect(validateExport(generate(seed).data)).toEqual([])
    },
  )
})

describe('型の性質を、生成とは別に確かめる（seed 1〜30）', () => {
  const seeds = Array.from({ length: 30 }, (_, i) => i + 1)

  it('手筋: 打った駒が相手の駒2枚に利き、相手のどの応手でも駒得、ほかの手では駒得できない', () => {
    for (const seed of seeds) {
      for (const lesson of lessonsOf(generate(seed).data).filter((l) => l.section === '手筋')) {
        for (const p of lesson.problems) {
          const label = `seed=${seed} ${lesson.title} 問${p.order}`
          const state = parseSfen(p.sfen)
          const [first, reply] = p.moveTree[0]
          expect(first[1], label).toBe('*') // 持ち駒を打つ手
          // 手順の1手目・2手目はどの正解でも同じ
          for (const seq of p.moveTree) expect(seq.slice(0, 2), label).toEqual([first, reply])
          expect(
            p.moveTree.every((seq) => seq.length === 3),
            label,
          ).toBe(true)

          // 相手の玉は1枚だけで相手陣（1〜3段目）、自分の玉は置かない
          const kings = state.board.flatMap((r, row) =>
            r.flatMap((x) => (x?.type === 'ou' ? [{ owner: x.owner, row }] : [])),
          )
          expect(kings, label).toHaveLength(1)
          expect(kings[0].owner, label).toBe('gote')
          expect(kings[0].row, label).toBeLessThanOrEqual(2)

          // 打った駒が、相手の玉以外も含めて2枚以上の駒（歩以外）に利いている
          const after = applyMoveFromSfen(state, first) as BoardState
          const to = parseSfenMove(first)?.to as { row: number; col: number }
          const piece = after.board[to.row][to.col]
          expect(piece?.owner, label).toBe('sente')
          const attacked = getPossibleMoves(after.board, to, piece as never)
            .map((pos) => after.board[pos.row][pos.col])
            .filter((x) => x && x.owner === 'gote' && x.type !== 'fu')
          expect(attacked.length, label).toBeGreaterThanOrEqual(2)
          if (lesson.title === '王手飛車') expect(isCheck(after.board, 'gote'), label).toBe(true)

          // 浅い読み: 正解の手だけが駒得（2以上）、ほかの手は得なし。どの手でも詰みにならない
          const all = analyzeAll(state)
          expect(
            all.some((a) => a.mate),
            label,
          ).toBe(false)
          const winning = all.filter((a) => a.gain > 0)
          expect(
            winning.map((a) => a.sfen),
            label,
          ).toEqual([first])
          expect(winning[0].gain, label).toBeGreaterThanOrEqual(2)

          // 3手目で取った駒は、打った駒でねらった駒（歩ではない）
          for (const seq of p.moveTree) {
            const s2 = applyMoveFromSfen(after, reply) as BoardState
            const m3 = parseSfenMove(seq[2]) as SequenceMove
            const taken = s2.board[m3.to.row][m3.to.col]
            expect(taken?.owner, label).toBe('gote')
            expect(taken?.type, label).not.toBe('fu')
          }
        }
      }
    }
  })

  it('囲い: どの正解手順でも囲いが完成し、それより短い手順はない', () => {
    const formations = {
      美濃囲い: [
        { type: 'ou', pos: sq(2, 8) },
        { type: 'gin', pos: sq(3, 8) },
        { type: 'kin', pos: sq(4, 9) },
        { type: 'kin', pos: sq(5, 8) },
      ],
      舟囲い: [
        { type: 'ou', pos: sq(7, 8) },
        { type: 'kin', pos: sq(6, 9) },
        { type: 'kin', pos: sq(5, 8) },
      ],
    } as const
    for (const seed of seeds) {
      for (const lesson of lessonsOf(generate(seed).data).filter((l) => l.section === '囲い')) {
        const formation = formations[lesson.title as keyof typeof formations].map((f) => ({
          ...f,
        }))
        for (const p of lesson.problems) {
          const label = `seed=${seed} ${lesson.title} 問${p.order}`
          const start = parseSfen(p.sfen)
          const distance = Number(p.instruction.match(/あと(\d)手/)?.[1])
          expect(distance, label).toBe(p.order)
          expect(missingCount(start, formation), label).toBeGreaterThan(0)
          for (const seq of p.moveTree) {
            expect(seq, label).toHaveLength(distance * 2 - 1)
            let s = start
            for (const m of seq) s = applyMoveFromSfen(s, m) as BoardState
            expect(missingCount(s, formation), label).toBe(0)
            expect(material(s), label).toBe(material(start)) // 駒の取り合いは起きていない
          }
          // 相手の手（はさむ手）は、指した後の自分の手に関係なく同じ
          const fillers = ['9c9d', '1c1d', '8c8d', '4c4d']
          for (let d = 1; d < distance; d++) {
            expect(findCompletions(start, formation, fillers, d), label).toEqual([])
          }
        }
      }
    }
  })
})

describe('型の不採用条件', () => {
  it('桂: 打つマスに相手の金が利いていて、桂をただで取られる局面は不採用', () => {
    // 5五に桂を打つと 6三の飛車・4三の金を両取りだが、5四の相手の金が5五に利く
    const ctx = buildContext(
      [
        { type: 'hi', owner: 'gote', pos: sq(6, 3) },
        { type: 'kin', owner: 'gote', pos: sq(4, 3) },
        { type: 'kin', owner: 'gote', pos: sq(5, 4) },
        { type: 'ou', owner: 'gote', pos: sq(5, 1) },
      ],
      sq(5, 5),
      { kei: 1 },
    )
    const params = {
      drop: sq(5, 5),
      squares: [sq(6, 3), sq(4, 3)],
      types: ['hi', 'kin'],
    }
    expect(keiForkPattern.reject(ctx, params)).toMatch(/両取りが決まらない/)
  })

  it('桂: 同じ局面で相手の金がいなければ採用', () => {
    const ctx = buildContext(
      [
        { type: 'hi', owner: 'gote', pos: sq(6, 3) },
        { type: 'kin', owner: 'gote', pos: sq(4, 3) },
        { type: 'ou', owner: 'gote', pos: sq(5, 1) },
      ],
      sq(5, 5),
      { kei: 1 },
    )
    const params = { drop: sq(5, 5), squares: [sq(6, 3), sq(4, 3)], types: ['hi', 'kin'] }
    expect(keiForkPattern.reject(ctx, params)).toBeNull()
  })

  it('銀: 割り打ち以外の打ち場所でも駒得できる局面は不採用（生成で実際に捨てた例）', () => {
    // 金4五・金2五の割り打ちは3四だが、5四に打っても 4五の金と6三の歩をねらえて駒得になる
    const ctx = buildContext(
      [
        { type: 'ou', owner: 'gote', pos: sq(3, 1) },
        { type: 'fu', owner: 'gote', pos: sq(6, 3) },
        { type: 'kin', owner: 'gote', pos: sq(4, 5) },
        { type: 'kin', owner: 'gote', pos: sq(2, 5) },
      ],
      sq(3, 4),
      { gin: 1 },
    )
    expect(ctx.sfen).toBe('6k2/9/3p5/9/5g1g1/9/9/9/9 b S 1')
    const params = { drop: sq(3, 4), squares: [sq(4, 5), sq(2, 5)], types: ['kin', 'kin'] }
    expect(ginForkPattern.reject(ctx, params)).toMatch(/ほかの手（S\*5d）/)
  })

  it('角: 王手にならない（間に歩がある）局面は不採用', () => {
    const ctx = buildContext(
      [
        { type: 'ou', owner: 'gote', pos: sq(5, 1) },
        { type: 'fu', owner: 'gote', pos: sq(4, 2) },
        { type: 'hi', owner: 'gote', pos: sq(1, 1) },
      ],
      sq(3, 3),
      { kaku: 1 },
    )
    const params = { drop: sq(3, 3), squares: [sq(5, 1), sq(1, 1)], types: ['ou', 'hi'] }
    expect(kakuOuteHishaPattern.reject(ctx, params)).not.toBeNull()
  })

  it('囲い: 2手のはずが1手で完成してしまう局面は不採用', () => {
    const lesson = advancedCourse.sections[1].lessons[0] // 美濃囲い
    const two = (lesson.patterns ?? [])[1]
    // 金だけが６九にいる（1手で完成する）
    const ctx = buildContext(
      parseSfenPlacements('lnsgkgsnl/1r5b1/ppppppppp/9/9/2PPPP3/PPB3PPP/2SR2SK1/LN1G1G1NL b - 1'),
      sq(6, 9),
    )
    expect(two.reject(ctx, {})).toMatch(/1手で完成してしまう/)
  })
})

describe('アプリの判定ロジックで、正解の手順だけが正解になる', () => {
  for (const seed of [42, 1, 2, 3, 4, 5]) {
    for (const lesson of lessonsOf(generate(seed).data)) {
      for (const p of lesson.problems) {
        it(`seed=${seed} ${lesson.title} 問${p.order}`, () => {
          // 正解の手順はすべて最後までたどれる（相手の手はアプリが自動で指す）
          expect(playThroughApp(p)).toBe(p.moveTree.length)
          // 相手の手はアプリのパーサーでも合法手生成でも同じ手として扱える
          const state = parseSfen(p.sfen)
          expect(legalMoves(state, 'sente').some((m) => m.sfen === p.moveTree[0][0])).toBe(true)
        })
      }
    }
  }
})

function parseSfenPlacements(sfen: string) {
  const state = parseSfen(sfen)
  const result: Parameters<typeof buildContext>[0] = []
  state.board.forEach((row, r) =>
    row.forEach((p, c) => {
      if (p) result.push({ type: p.type, owner: p.owner, pos: { row: r, col: c } })
    }),
  )
  return result
}
