/**
 * レッスン自動生成（試作）のテスト
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { SequenceMove } from '../../../app/mocks/lessonData'
import { parseSfen } from '../../src/lib/shogi/sfen'
import { appGetPossibleMoves, appGetPromotionOptions, movesMatch, parseSfenMove } from './appLogic'
import { type LessonFullExport, buildContext, generateLesson, stepMove } from './generator'
import { kinLesson } from './patterns/kin'
import { createRng } from './rng'
import { withStableKeys } from './stableKeys'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateLesson(kinLesson, createRng(seed), EXPORTED_AT)
// この型の問題は手がすべて文字列なので、文字列の手順として扱う
const problemsOf = (data: LessonFullExport) =>
  data.items[0].sections[0].lessons[0].problems.map((p) => ({
    ...p,
    moveTree: p.moveTree.map((seq) => seq.map(stepMove)),
  }))

/**
 * アプリの盤面で先手が指せる手をすべて列挙する
 * （useLessonGame と同じく、駒を選ぶと getPossibleMoves の先へ動かせる。成れる所では成り/不成を選ぶ）
 */
function allUiMoves(sfen: string): SequenceMove[] {
  const state = parseSfen(sfen)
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
  // 生成する問題には持ち駒がないので、打つ手は出ない
  expect(Object.keys(state.capturedPieces.sente)).toHaveLength(0)
  return moves
}

/** アプリの判定（1手目）: correctSequences のどれかの1手目と一致すれば正解 */
function isJudgedCorrect(moveTree: string[][], userMove: SequenceMove): boolean {
  const correctSequences = moveTree.map((seq) =>
    seq.map((m) => parseSfenMove(m)).filter((m): m is SequenceMove => m !== null),
  )
  return correctSequences.some((seq) => seq.length > 0 && movesMatch(userMove, seq[0]))
}

describe('レッスン自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generate(42).data))
    expect(JSON.stringify(generate(42).data)).not.toBe(JSON.stringify(generate(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'kin-lesson.json'), 'utf-8'),
    ) as LessonFullExport
    expect(withStableKeys(generate(42).data)).toEqual(committed)
  })

  it('コース・セクション・レッスンの構成が仕様どおり', () => {
    const { data } = generate(42)
    expect(data.meta.type).toBe('lesson')
    expect(data.items).toHaveLength(1)
    const course = data.items[0]
    expect(course.title).toBe('駒の動かし方（試作）')
    expect(course.status).toBe('draft')
    expect(course.sections[0].title).toBe('金')
    expect(course.sections[0].lessons[0].title).toBe('金の動き')
    const problems = problemsOf(data)
    expect(problems.length).toBeGreaterThanOrEqual(3)
    expect(problems.length).toBeLessThanOrEqual(4)
    for (const p of problems) {
      expect(p.playerTurn).toBe('black')
      expect(p.instruction).toMatch(/にゃ/)
      expect(p.explanation).toMatch(/にゃ/)
    }
  })

  it.each(Array.from({ length: 100 }, (_, i) => i + 1))(
    'seed=%i: 取り込みスキーマ・問題作成スキーマ・合法手の検証に通る',
    (seed) => {
      expect(validateExport(generate(seed).data)).toEqual([])
    },
  )

  it('100シード分、型の条件を満たす局面だけが採用されている', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const [free, edge, target, capture] = problemsOf(generate(seed).data)
      expect(free.moveTree).toHaveLength(6) // 中央型: 金の6方向すべて
      expect(edge.moveTree.length).toBeLessThanOrEqual(4) // 端型: 2つ以上減っている
      expect(edge.moveTree.length).toBeGreaterThanOrEqual(1)
      expect(target.moveTree).toHaveLength(1) // 正解は1手
      expect(capture.moveTree).toHaveLength(1)
    }
  })
})

describe('型の不採用条件', () => {
  const [free, edge, target, capture] = kinLesson.patterns

  it('中央型: 端に置いた金（動ける所が6未満）は不採用', () => {
    const ctx = buildContext([{ type: 'kin', owner: 'sente', pos: { row: 4, col: 0 } }], {
      row: 4,
      col: 0,
    })
    expect(ctx.subjectMoves).toHaveLength(4)
    expect(free.reject(ctx, {})).not.toBeNull()
  })

  it('中央型: 5五の金は採用', () => {
    const ctx = buildContext([{ type: 'kin', owner: 'sente', pos: { row: 4, col: 4 } }], {
      row: 4,
      col: 4,
    })
    expect(free.reject(ctx, {})).toBeNull()
  })

  it('端型: 9段目の金（動ける所が5で1つしか減らない）は不採用、1段目は採用', () => {
    const bottom = buildContext([{ type: 'kin', owner: 'sente', pos: { row: 8, col: 4 } }], {
      row: 8,
      col: 4,
    })
    expect(bottom.subjectMoves).toHaveLength(5)
    expect(edge.reject(bottom, {})).not.toBeNull()
    const top = buildContext([{ type: 'kin', owner: 'sente', pos: { row: 0, col: 4 } }], {
      row: 0,
      col: 4,
    })
    expect(top.subjectMoves).toHaveLength(3)
    expect(edge.reject(top, {})).toBeNull()
  })

  it('目標マス型: 金が行けない斜め後ろのマスを目標にした局面は不採用', () => {
    const ctx = buildContext([{ type: 'kin', owner: 'sente', pos: { row: 4, col: 4 } }], {
      row: 4,
      col: 4,
    })
    expect(target.reject(ctx, { target: { row: 5, col: 5 } })).not.toBeNull()
    expect(target.reject(ctx, { target: { row: 5, col: 4 } })).toBeNull()
  })

  it('取る型: 味方の歩でも相手の歩を取れてしまう局面は不採用', () => {
    // 金4五・味方の歩5五・相手の歩5四: 金(斜め前)でも歩(前)でも5四を取れる → 取る手が2つ
    const ctx = buildContext(
      [
        { type: 'kin', owner: 'sente', pos: { row: 4, col: 5 } },
        { type: 'fu', owner: 'gote', pos: { row: 3, col: 4 } },
        { type: 'fu', owner: 'sente', pos: { row: 4, col: 4 } },
      ],
      { row: 4, col: 5 },
    )
    expect(
      capture.reject(ctx, { enemy: { row: 3, col: 4 }, blocker: { row: 4, col: 4 } }),
    ).not.toBeNull()
  })
})

describe('検証が壊れたデータを見逃さない', () => {
  it('合法手でない手（金が斜め後ろへ動く）を入れると検証エラーになる', () => {
    const { data } = generate(42)
    const broken = structuredClone(data)
    // problemsOf は写しを返すので、壊すときは元のデータを直接書きかえる
    broken.items[0].sections[0].lessons[0].problems[0].moveTree = [['5f6g']] // 金5六
    expect(validateExport(broken).join('\n')).toMatch(/合法手ではない/)
  })

  it('SFENの形式が壊れていると問題作成スキーマでエラーになる', () => {
    const { data } = generate(42)
    const broken = structuredClone(data)
    broken.items[0].sections[0].lessons[0].problems[0].sfen = '9/9/9/9/9/4X4/9/9/9 b - 1'
    expect(validateExport(broken).join('\n')).toMatch(/問題作成スキーマ/)
  })
})

describe('アプリの判定ロジックで、正解手だけが正解になる', () => {
  for (const seed of [42, 1, 2, 3, 4, 5]) {
    const problems = problemsOf(generate(seed).data)
    for (const p of problems) {
      it(`seed=${seed} 問${p.order}`, () => {
        const uiMoves = allUiMoves(p.sfen)
        const correct = uiMoves.filter((m) => isJudgedCorrect(p.moveTree, m))
        const wrong = uiMoves.filter((m) => !isJudgedCorrect(p.moveTree, m))

        // moveTree の手はすべてアプリの盤面で指せて、正解になる
        expect(correct).toHaveLength(p.moveTree.length)
        for (const seq of p.moveTree) {
          const expected = parseSfenMove(seq[0])
          expect(expected).not.toBeNull()
          expect(correct.some((m) => expected && movesMatch(m, expected))).toBe(true)
        }

        if (p.order <= 2) {
          // 金1枚だけの問題: 指せる手はすべて正解
          expect(wrong).toHaveLength(0)
        } else {
          // 正解は1手だけ。他の指せる手はすべて不正解
          expect(correct).toHaveLength(1)
          expect(wrong.length).toBeGreaterThan(0)
        }
      })
    }
  }
})
