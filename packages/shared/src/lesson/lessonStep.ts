/**
 * レッスンのステップ（指す問題・説明・クイズ）の共通の型と検査
 *
 * 1つのレッスンは「ステップ」の並び。ステップの種類は次の3つ:
 * - move: 盤で正しい手を指す問題（今までの問題。sfen・moveTree・instruction・explanation を使う）
 * - slide: 説明。駒猫のせりふと、任意の盤の図。「次へ」で進む
 * - quiz: 選択クイズ。問い、任意の盤の図、選択肢 2〜4、正解の番号、解説
 *
 * slide・quiz の中身は LessonProblem.content（JSON）に入れる。move の content は null。
 * 指す問題を1つも含まないレッスンはハートを使わない（lessonUsesHearts）。
 *
 * 詳細: docs/designs/lesson-lecture-steps.md
 */

// =============================================================================
// 型
// =============================================================================

export const LESSON_STEP_TYPES = ['move', 'slide', 'quiz'] as const

/** ステップの種類 */
export type LessonStepType = (typeof LESSON_STEP_TYPES)[number]

/** 強調するマスの色の種類（strong: 濃いオレンジ、soft: 淡いオレンジ） */
export const DIAGRAM_HIGHLIGHT_TONES = ['strong', 'soft'] as const
export type DiagramHighlightTone = (typeof DIAGRAM_HIGHLIGHT_TONES)[number]

/**
 * 盤の図で表示する範囲（筋は 1〜9、段は 1〜9。両端を含む）
 *
 * 例: 筋5〜1・段6〜9 → { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 }
 */
export interface DiagramRange {
  fileMin: number
  fileMax: number
  rankMin: number
  rankMax: number
}

/** 強調するマス。square は SFEN のマス（例: "7h" = ７八） */
export interface DiagramHighlight {
  square: string
  tone: DiagramHighlightTone
}

/** 矢印（マスからマスへ） */
export interface DiagramArrow {
  from: string
  to: string
}

/** 盤の図 */
export interface BoardDiagram {
  /** 局面（SFEN）。持ち駒は図には出さない */
  sfen: string
  /** 表示する範囲（省略時は盤全体） */
  range?: DiagramRange
  highlights?: DiagramHighlight[]
  arrows?: DiagramArrow[]
}

/** 説明のステップの中身 */
export interface SlideStepContent {
  title: string
  /** 本文（駒猫のせりふ） */
  body: string
  diagram?: BoardDiagram
}

/** クイズのステップの中身 */
export interface QuizStepContent {
  question: string
  diagram?: BoardDiagram
  /** 選択肢（2〜4） */
  choices: string[]
  /** 正解の番号（0 から） */
  answerIndex: number
  /** 答えたあとに出す解説 */
  explanation: string
}

export type LessonStepContent = SlideStepContent | QuizStepContent

// =============================================================================
// 上限
// =============================================================================

export const LESSON_STEP_LIMITS = {
  slideTitle: 60,
  slideBody: 500,
  quizQuestion: 200,
  quizChoice: 40,
  quizExplanation: 1000,
  minChoices: 2,
  maxChoices: 4,
  maxArrows: 12,
} as const

// =============================================================================
// 小さな関数
// =============================================================================

/** ステップの種類か */
export function isLessonStepType(value: unknown): value is LessonStepType {
  return typeof value === 'string' && (LESSON_STEP_TYPES as readonly string[]).includes(value)
}

/** 種類をそろえる（なし・知らない値は move。今までの問題は move） */
export function normalizeLessonStepType(value: unknown): LessonStepType {
  return isLessonStepType(value) ? value : 'move'
}

/** 指す問題を1つでも含むか（含まないレッスンはハートを使わない） */
export function lessonUsesHearts(steps: ReadonlyArray<{ type?: unknown }>): boolean {
  return steps.some((step) => normalizeLessonStepType(step.type) === 'move')
}

/** 種類ごとの数 */
export function countLessonSteps(
  steps: ReadonlyArray<{ type?: unknown }>,
): Record<LessonStepType, number> {
  const counts: Record<LessonStepType, number> = { move: 0, slide: 0, quiz: 0 }
  for (const step of steps) {
    counts[normalizeLessonStepType(step.type)]++
  }
  return counts
}

const SQUARE_PATTERN = /^[1-9][a-i]$/

/** SFEN のマス（例: "7h"）か */
export function isDiagramSquare(value: unknown): value is string {
  return typeof value === 'string' && SQUARE_PATTERN.test(value)
}

/**
 * SFEN のマスを筋・段の数にする（"7h" → { file: 7, rank: 8 }）。マスでなければ null
 */
export function parseDiagramSquare(square: string): { file: number; rank: number } | null {
  if (!isDiagramSquare(square)) return null
  return { file: Number(square[0]), rank: square.charCodeAt(1) - 'a'.charCodeAt(0) + 1 }
}

/** 筋・段の数を SFEN のマスにする（7, 8 → "7h"） */
export function toDiagramSquare(file: number, rank: number): string {
  return `${file}${String.fromCharCode('a'.charCodeAt(0) + rank - 1)}`
}

/** 範囲（省略時は盤全体） */
export function resolveDiagramRange(range: DiagramRange | undefined): DiagramRange {
  return range ?? { fileMin: 1, fileMax: 9, rankMin: 1, rankMax: 9 }
}

/** マスが範囲に入っているか */
export function isSquareInRange(square: string, range: DiagramRange | undefined): boolean {
  const pos = parseDiagramSquare(square)
  if (!pos) return false
  const r = resolveDiagramRange(range)
  return (
    pos.file >= r.fileMin && pos.file <= r.fileMax && pos.rank >= r.rankMin && pos.rank <= r.rankMax
  )
}

// =============================================================================
// 検査
// =============================================================================

/** 局面の SFEN（盤面 手番 持ち駒 手数） */
const SFEN_PATTERN = /^[plnsgbrkPLNSGBRK+1-9/]+\s+[bw]\s+(-|[PLNSGBRLplnsgbrl0-9]+)\s+\d+$/

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function checkKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  label: string,
  errors: string[],
): void {
  const extra = Object.keys(value).filter((k) => !allowed.includes(k))
  if (extra.length > 0) {
    errors.push(`${label}使えない項目があります（${extra.join(', ')}）`)
  }
}

function checkText(
  value: unknown,
  name: string,
  max: number,
  errors: string[],
  { required }: { required: boolean },
): void {
  if (typeof value !== 'string') {
    errors.push(`${name}は文字列で指定してください`)
    return
  }
  if (required && value.trim() === '') {
    errors.push(`${name}は必須です`)
  }
  if (value.length > max) {
    errors.push(`${name}は${max}文字以内で入力してください`)
  }
}

function isIntIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

/**
 * 盤の図を検査する
 *
 * @returns エラー文の配列（空なら正しい）
 */
export function validateBoardDiagram(value: unknown): string[] {
  const errors: string[] = []
  if (!isPlainObject(value)) {
    return ['盤の図はオブジェクトで指定してください']
  }
  checkKeys(value, ['sfen', 'range', 'highlights', 'arrows'], '盤の図: ', errors)

  if (typeof value.sfen !== 'string' || !SFEN_PATTERN.test(value.sfen.trim())) {
    errors.push('盤の図: 無効なSFEN形式です')
  }

  let range: DiagramRange | undefined
  if (value.range !== undefined) {
    const r = value.range
    if (!isPlainObject(r)) {
      errors.push('盤の図: 範囲はオブジェクトで指定してください')
    } else {
      checkKeys(r, ['fileMin', 'fileMax', 'rankMin', 'rankMax'], '盤の図の範囲: ', errors)
      const { fileMin, fileMax, rankMin, rankMax } = r
      if (
        !isIntIn(fileMin, 1, 9) ||
        !isIntIn(fileMax, 1, 9) ||
        !isIntIn(rankMin, 1, 9) ||
        !isIntIn(rankMax, 1, 9)
      ) {
        errors.push('盤の図: 範囲の筋・段は 1〜9 の整数で指定してください')
      } else if (fileMin > fileMax || rankMin > rankMax) {
        errors.push('盤の図: 範囲の小さいほうが大きいほうを超えています')
      } else {
        range = { fileMin, fileMax, rankMin, rankMax }
      }
    }
  }

  if (value.highlights !== undefined) {
    if (!Array.isArray(value.highlights)) {
      errors.push('盤の図: 強調するマスは配列で指定してください')
    } else {
      const seen = new Set<string>()
      value.highlights.forEach((h, i) => {
        const label = `盤の図の強調${i + 1}: `
        if (!isPlainObject(h)) {
          errors.push(`${label}{ square, tone } で指定してください`)
          return
        }
        checkKeys(h, ['square', 'tone'], label, errors)
        if (!isDiagramSquare(h.square)) {
          errors.push(`${label}マスは "7h" の形で指定してください`)
        } else {
          if (seen.has(h.square)) errors.push(`${label}同じマスが2回あります（${h.square}）`)
          seen.add(h.square)
          if (range && !isSquareInRange(h.square, range)) {
            errors.push(`${label}表示する範囲の外のマスです（${h.square}）`)
          }
        }
        if (!(DIAGRAM_HIGHLIGHT_TONES as readonly unknown[]).includes(h.tone)) {
          errors.push(`${label}色の種類は ${DIAGRAM_HIGHLIGHT_TONES.join(' か ')} です`)
        }
      })
    }
  }

  if (value.arrows !== undefined) {
    if (!Array.isArray(value.arrows)) {
      errors.push('盤の図: 矢印は配列で指定してください')
    } else {
      if (value.arrows.length > LESSON_STEP_LIMITS.maxArrows) {
        errors.push(`盤の図: 矢印は${LESSON_STEP_LIMITS.maxArrows}本までです`)
      }
      value.arrows.forEach((a, i) => {
        const label = `盤の図の矢印${i + 1}: `
        if (!isPlainObject(a)) {
          errors.push(`${label}{ from, to } で指定してください`)
          return
        }
        checkKeys(a, ['from', 'to'], label, errors)
        if (!isDiagramSquare(a.from) || !isDiagramSquare(a.to)) {
          errors.push(`${label}マスは "7h" の形で指定してください`)
          return
        }
        if (a.from === a.to) {
          errors.push(`${label}始まりと終わりが同じマスです`)
        }
        if (range && (!isSquareInRange(a.from, range) || !isSquareInRange(a.to, range))) {
          errors.push(`${label}表示する範囲の外のマスがあります`)
        }
      })
    }
  }

  return errors
}

function validateSlide(value: Record<string, unknown>): string[] {
  const errors: string[] = []
  checkKeys(value, ['title', 'body', 'diagram'], '', errors)
  checkText(value.title, 'タイトル', LESSON_STEP_LIMITS.slideTitle, errors, { required: true })
  checkText(value.body, '本文', LESSON_STEP_LIMITS.slideBody, errors, { required: true })
  if (value.diagram !== undefined && value.diagram !== null) {
    errors.push(...validateBoardDiagram(value.diagram))
  }
  return errors
}

function validateQuiz(value: Record<string, unknown>): string[] {
  const errors: string[] = []
  checkKeys(value, ['question', 'diagram', 'choices', 'answerIndex', 'explanation'], '', errors)
  checkText(value.question, '問い', LESSON_STEP_LIMITS.quizQuestion, errors, { required: true })
  checkText(value.explanation, '解説', LESSON_STEP_LIMITS.quizExplanation, errors, {
    required: false,
  })
  if (value.diagram !== undefined && value.diagram !== null) {
    errors.push(...validateBoardDiagram(value.diagram))
  }

  const { minChoices, maxChoices } = LESSON_STEP_LIMITS
  if (!Array.isArray(value.choices)) {
    errors.push('選択肢は配列で指定してください')
  } else {
    if (value.choices.length < minChoices || value.choices.length > maxChoices) {
      errors.push(`選択肢は${minChoices}〜${maxChoices}個にしてください`)
    }
    const seen = new Set<string>()
    value.choices.forEach((choice, i) => {
      checkText(choice, `選択肢${i + 1}`, LESSON_STEP_LIMITS.quizChoice, errors, { required: true })
      if (typeof choice === 'string' && choice.trim() !== '') {
        if (seen.has(choice.trim())) errors.push(`選択肢${i + 1}: 同じ選択肢がほかにもあります`)
        seen.add(choice.trim())
      }
    })
    if (!isIntIn(value.answerIndex, 0, Math.max(value.choices.length - 1, 0))) {
      errors.push('正解の番号が選択肢の中にありません')
    }
  }
  return errors
}

/**
 * ステップの中身を検査する
 *
 * - move: content はなし（null か undefined）
 * - slide / quiz: それぞれの形
 *
 * @returns エラー文の配列（空なら正しい）
 */
export function validateLessonStepContent(type: LessonStepType, content: unknown): string[] {
  if (type === 'move') {
    return content === null || content === undefined ? [] : ['指す問題には中身を書けません']
  }
  if (!isPlainObject(content)) {
    return [`${type === 'slide' ? '説明' : 'クイズ'}の中身はオブジェクトで指定してください`]
  }
  return type === 'slide' ? validateSlide(content) : validateQuiz(content)
}
