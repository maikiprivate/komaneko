/**
 * 型（パターン）からレッスン問題を組み立てるエンジン
 *
 * 流れ（1問ごと）:
 *   1. 型の sample() でランダムに駒を置く（シード付き乱数）
 *   2. 共通チェック（行き場のない駒・二重配置など）
 *   3. 合法手を生成し、型の reject() で「教える目的に合わない局面」を捨てる
 *   4. 型の solve() で、合法手の中から正解手を選ぶ（手で書かない）
 *   5. テンプレート文で instruction / explanation を作る
 *
 * LLM は使わない。盤面も正解も、ここでの計算だけで決まる。
 */

import type { BoardState, Move, Position } from '../../src/lib/shogi/types'
import { type Placement, buildState, hasDeadPiece, legalMoves, renderBoard, toSfen } from './board'
import type { Rng } from './rng'

/** 合法手1つ（Move と SFEN文字列） */
export interface LegalMove {
  move: Move
  sfen: string
}

/** 型の判定に渡す局面情報 */
export interface PatternContext {
  placements: Placement[]
  /** 主役の駒（この型で教える駒）の位置 */
  subject: Position
  state: BoardState
  sfen: string
  /** 先手の全合法手 */
  legal: LegalMove[]
  /** 主役の駒の合法手 */
  subjectMoves: LegalMove[]
}

/** sample() の戻り値 */
export interface Sampled {
  placements: Placement[]
  subject: Position
  /** 型固有の情報（目標マスなど） */
  params?: Record<string, unknown>
}

/** 型の定義 */
export interface Pattern {
  /** 型のID（レポート用） */
  id: string
  /** 型の説明（レポート用） */
  description: string
  /** ランダムに駒を置く */
  sample(rng: Rng): Sampled
  /** 教える目的に合わなければ、不採用の理由を返す。合えば null */
  reject(ctx: PatternContext, params: Record<string, unknown>): string | null
  /** 正解の手順（moveTree）を合法手から選ぶ */
  solve(ctx: PatternContext, params: Record<string, unknown>): string[][]
  instruction(ctx: PatternContext, params: Record<string, unknown>): string
  explanation(ctx: PatternContext, params: Record<string, unknown>, moveTree: string[][]): string
}

/** 生成された1問 */
export interface GeneratedProblem {
  patternId: string
  sfen: string
  playerTurn: 'black'
  moveTree: string[][]
  instruction: string
  explanation: string
  /** 何回目の試行で採用されたか（レポート用） */
  attempts: number
  /** 不採用にした理由の集計（レポート用） */
  rejections: Record<string, number>
  /** 盤面図（正解の移動先に印付き） */
  diagram: string
}

const MAX_ATTEMPTS = 1000

/** 駒の配置から、型の判定に渡す局面情報を作る */
export function buildContext(placements: Placement[], subject: Position): PatternContext {
  const state = buildState(placements)
  const legal = legalMoves(state, 'sente')
  const subjectMoves = legal.filter(
    (m) =>
      m.move.type === 'move' && m.move.from.row === subject.row && m.move.from.col === subject.col,
  )
  return { placements, subject, state, sfen: toSfen(state), legal, subjectMoves }
}

/** 型から1問を作る。条件に合う局面が見つからなければ例外 */
export function generateProblem(pattern: Pattern, rng: Rng): GeneratedProblem {
  const rejections: Record<string, number> = {}
  const reject = (reason: string) => {
    rejections[reason] = (rejections[reason] ?? 0) + 1
  }

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const { placements, subject, params = {} } = pattern.sample(rng)

    // 共通チェック
    const keys = placements.map((p) => `${p.pos.row},${p.pos.col}`)
    if (new Set(keys).size !== keys.length) {
      reject('同じマスに駒が重なった')
      continue
    }
    if (hasDeadPiece(placements)) {
      reject('行き場のない駒がある')
      continue
    }

    const ctx = buildContext(placements, subject)
    if (ctx.legal.length === 0) {
      reject('先手に合法手がない')
      continue
    }
    const { state, legal } = ctx

    const reason = pattern.reject(ctx, params)
    if (reason) {
      reject(reason)
      continue
    }

    const moveTree = pattern.solve(ctx, params)
    if (moveTree.length === 0 || moveTree.some((seq) => seq.length === 0)) {
      reject('正解手が作れなかった')
      continue
    }

    const targets = moveTree.map((seq) => {
      const first = legal.find((m) => m.sfen === seq[0])
      if (!first) throw new Error(`solve() が合法手以外を返した: ${seq[0]}`)
      return first.move.to
    })

    return {
      patternId: pattern.id,
      sfen: ctx.sfen,
      playerTurn: 'black',
      moveTree,
      instruction: pattern.instruction(ctx, params),
      explanation: pattern.explanation(ctx, params, moveTree),
      attempts: attempt,
      rejections,
      diagram: renderBoard(state, targets),
    }
  }

  throw new Error(`型 ${pattern.id}: ${MAX_ATTEMPTS}回試しても条件に合う局面が見つからなかった`)
}

/** 生成スクリプトの出力（lessonFullExport 形式） */
export interface LessonFullExport {
  meta: { version: string; exportedAt: string; type: 'lesson'; count: number }
  items: {
    order: number
    title: string
    description: string
    status: 'draft'
    sections: {
      order: number
      title: string
      lessons: {
        order: number
        title: string
        problems: {
          order: number
          sfen: string
          playerTurn: 'black'
          moveTree: string[][]
          instruction: string
          explanation: string
        }[]
      }[]
    }[]
  }[]
}

export interface LessonSpec {
  courseOrder: number
  courseTitle: string
  courseDescription: string
  sectionTitle: string
  lessonTitle: string
  patterns: Pattern[]
}

/** 型の並びから1レッスンを作り、lessonFullExport 形式にまとめる */
export function generateLesson(
  spec: LessonSpec,
  rng: Rng,
  exportedAt: string,
): { data: LessonFullExport; problems: GeneratedProblem[] } {
  const problems = spec.patterns.map((pattern) => generateProblem(pattern, rng))

  const data: LessonFullExport = {
    meta: { version: '1.0', exportedAt, type: 'lesson', count: 1 },
    items: [
      {
        order: spec.courseOrder,
        title: spec.courseTitle,
        description: spec.courseDescription,
        status: 'draft',
        sections: [
          {
            order: 1,
            title: spec.sectionTitle,
            lessons: [
              {
                order: 1,
                title: spec.lessonTitle,
                problems: problems.map((p, i) => ({
                  order: i + 1,
                  sfen: p.sfen,
                  playerTurn: p.playerTurn,
                  moveTree: p.moveTree,
                  instruction: p.instruction,
                  explanation: p.explanation,
                })),
              },
            ],
          },
        ],
      },
    ],
  }
  return { data, problems }
}
