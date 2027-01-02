/**
 * レッスンのステップ（指す問題・説明・クイズ）の共通の型と検査
 *
 * 1つのレッスンは「ステップ」の並び。ステップの種類は次の3つ:
 * - move: 盤で正しい手を指す問題（今までの問題。sfen・moveTree・instruction・explanation を使う）
 * - slide: 説明。駒猫のせりふと、任意の盤の図。「次へ」で進む
 * - quiz: 選択クイズ。問い、任意の盤の図、選択肢 2〜4、正解の番号、解説
 * - match: 駒猫との対局。決まった局面から目的を手数の上限までに果たす（matchStep.ts）
 *
 * slide・quiz の中身は LessonProblem.content（JSON）に入れる。move の content は null か、
 * ヒントだけ（MoveStepContent。応用・実戦の問題で、答えの駒を光らせる代わりに見る場所と考え方を出す）。
 * ハートの数はレッスンごとに管理画面で決める（Lesson.heartCost）。決めていなければ、
 * 指す問題を1つも含まないレッスンと、おさらい（復習）のレッスンは 0、ほかは 1（lessonHeartCost）。
 *
 * 詳細: docs/designs/lesson-lecture-steps.md
 */

import { type MatchStepContent, validateMatchContent } from './matchStep.js'

// =============================================================================
// 型
// =============================================================================

export const LESSON_STEP_TYPES = ['move', 'slide', 'quiz', 'match'] as const

/** ステップの種類 */
export type LessonStepType = (typeof LESSON_STEP_TYPES)[number]

/**
 * レッスンの種類
 * - normal: ふつうのレッスン
 * - review: おさらい（復習）のレッスン。前に習ったユニットから出す。ハートを使わない
 *
 * 詳細: docs/designs/lesson-review.md
 */
export const LESSON_KINDS = ['normal', 'review'] as const
export type LessonKind = (typeof LESSON_KINDS)[number]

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

/**
 * 図がない説明の見せ方
 * - character: 駒猫が主役（大きな駒猫と吹き出し。本文だけで作れる）。省略時はこれ
 * - points: ポイントカード（大事な一文と要点 2〜3。本文はカードの下の駒猫の一言）
 * - chart: 図解つき（横棒のくらべ図。本文はカードの下の駒猫の説明）
 * 盤の図があるときは使わない（図と吹き出しの今の見せ方）
 */
export const SLIDE_LAYOUTS = ['character', 'points', 'chart'] as const
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number]

/** ポイントカードの要点の丸アイコン */
export const SLIDE_POINT_ICONS = ['bolt', 'shield', 'check', 'clock', 'star'] as const
export type SlidePointIcon = (typeof SLIDE_POINT_ICONS)[number]

/** ポイントカード（案B） */
export interface SlidePoints {
  /** 大事な一文（2行まで） */
  headline: string
  /** 要点 2〜3 */
  items: { icon?: SlidePointIcon; title: string; text: string }[]
}

/** 図解つき（案C）: 横棒のくらべ図 */
export interface SlideChart {
  /** 図の見出し（「組むのにかかる手数」） */
  title: string
  /** 注記（省略時は「だいたいの目安」） */
  note?: string
  /** 目盛りの両端の言葉（「少ない」「多い」） */
  minLabel: string
  maxLabel: string
  /** 棒 2〜5。value は 0〜100 の目安 */
  bars: { label: string; value: number }[]
}

/** 説明のステップの中身 */
export interface SlideStepContent {
  title: string
  /** 本文（駒猫のせりふ） */
  body: string
  diagram?: BoardDiagram
  /** 図がないときの見せ方（省略時は character） */
  layout?: SlideLayout
  /** layout が points のとき */
  points?: SlidePoints
  /** layout が chart のとき */
  chart?: SlideChart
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

export type LessonStepContent = SlideStepContent | QuizStepContent | MatchStepContent

/**
 * 指す問題のヒント（答えの駒・升は言わず、見る場所と考え方だけ）
 *
 * ないときは、アプリは今までどおり正解の手の駒を光らせる。
 */
export interface MoveHint {
  /** 駒猫が言うヒントの文 */
  text: string
  /** 見る場所として光らせるマス（SFEN のマス。例: "5a"）。省略 = 光らせない */
  squares?: string[]
}

/** 指す問題の中身（ヒントだけ。null でもよい） */
export interface MoveStepContent {
  hint?: MoveHint
}

// =============================================================================
// 上限
// =============================================================================

export const LESSON_STEP_LIMITS = {
  /** 指す問題のヒントの文 */
  moveHintText: 80,
  /** 指す問題のヒントで光らせるマスの数 */
  moveHintSquares: 12,
  slideTitle: 60,
  slideBody: 500,
  quizQuestion: 200,
  quizChoice: 40,
  quizExplanation: 1000,
  minChoices: 2,
  maxChoices: 4,
  maxArrows: 12,
  pointHeadline: 32,
  pointTitle: 20,
  pointText: 30,
  minPoints: 2,
  maxPoints: 3,
  chartTitle: 30,
  chartNote: 20,
  chartScaleLabel: 8,
  chartBarLabel: 8,
  minBars: 2,
  maxBars: 5,
} as const

/** 図解の注記の既定 */
export const DEFAULT_CHART_NOTE = 'だいたいの目安'

/** 説明の見せ方（図があるときは null = 図と吹き出し） */
export function resolveSlideLayout(content: {
  diagram?: unknown
  layout?: unknown
}): SlideLayout | null {
  if (content.diagram) return null
  return (SLIDE_LAYOUTS as readonly unknown[]).includes(content.layout)
    ? (content.layout as SlideLayout)
    : 'character'
}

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

/** レッスンの種類か */
export function isLessonKind(value: unknown): value is LessonKind {
  return typeof value === 'string' && (LESSON_KINDS as readonly string[]).includes(value)
}

/** 種類をそろえる（なし・知らない値は normal。今までのレッスンは normal） */
export function normalizeLessonKind(value: unknown): LessonKind {
  return isLessonKind(value) ? value : 'normal'
}

/** 1レッスンで使えるハートの数の上限（ハートの最大と同じ） */
export const LESSON_HEART_COST_MAX = 10

/** レッスンに決めたハートの数として正しいか（0〜LESSON_HEART_COST_MAX の整数） */
export function isLessonHeartCost(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= LESSON_HEART_COST_MAX
  )
}

/**
 * 決めていないときのハートの数（自動）
 *
 * - おさらい（kind = review）のレッスンは 0
 * - 指す問題も対局も1つも含まないレッスン（座学だけ）は 0
 * - ほかは 1
 */
export function defaultLessonHeartCost(
  steps: ReadonlyArray<{ type?: unknown }>,
  kind?: unknown,
): number {
  if (normalizeLessonKind(kind) === 'review') return 0
  return steps.some((step) => {
    const type = normalizeLessonStepType(step.type)
    return type === 'move' || type === 'match'
  })
    ? 1
    : 0
}

/**
 * レッスンの完了で使うハートの数
 *
 * 管理画面でレッスンに数を決めていれば（heartCost が 0〜10）それを使う。
 * 決めていなければ（null・なし）自動の数（defaultLessonHeartCost）。
 */
export function lessonHeartCost(
  steps: ReadonlyArray<{ type?: unknown }>,
  kind?: unknown,
  heartCost?: unknown,
): number {
  return isLessonHeartCost(heartCost) ? heartCost : defaultLessonHeartCost(steps, kind)
}

/**
 * レッスンの完了でハートを使うか（使う数が1以上か）
 */
export function lessonUsesHearts(
  steps: ReadonlyArray<{ type?: unknown }>,
  kind?: unknown,
  heartCost?: unknown,
): boolean {
  return lessonHeartCost(steps, kind, heartCost) > 0
}

/** 種類ごとの数 */
export function countLessonSteps(
  steps: ReadonlyArray<{ type?: unknown }>,
): Record<LessonStepType, number> {
  const counts: Record<LessonStepType, number> = { move: 0, slide: 0, quiz: 0, match: 0 }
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

function validatePoints(value: unknown, errors: string[]): void {
  const L = LESSON_STEP_LIMITS
  if (!isPlainObject(value)) {
    errors.push('ポイント: { headline, items } で指定してください')
    return
  }
  checkKeys(value, ['headline', 'items'], 'ポイント: ', errors)
  checkText(value.headline, 'ポイントの一文', L.pointHeadline, errors, { required: true })
  if (!Array.isArray(value.items)) {
    errors.push('ポイント: 要点は配列で指定してください')
    return
  }
  if (value.items.length < L.minPoints || value.items.length > L.maxPoints) {
    errors.push(`ポイント: 要点は${L.minPoints}〜${L.maxPoints}個にしてください`)
  }
  value.items.forEach((item, i) => {
    const label = `ポイントの要点${i + 1}`
    if (!isPlainObject(item)) {
      errors.push(`${label}: { title, text } で指定してください`)
      return
    }
    checkKeys(item, ['icon', 'title', 'text'], `${label}: `, errors)
    if (item.icon !== undefined && !(SLIDE_POINT_ICONS as readonly unknown[]).includes(item.icon)) {
      errors.push(`${label}: アイコンは ${SLIDE_POINT_ICONS.join(' / ')} のどれかです`)
    }
    checkText(item.title, `${label}の見出し`, L.pointTitle, errors, { required: true })
    checkText(item.text, `${label}の説明`, L.pointText, errors, { required: true })
  })
}

function validateChart(value: unknown, errors: string[]): void {
  const L = LESSON_STEP_LIMITS
  if (!isPlainObject(value)) {
    errors.push('図解: { title, minLabel, maxLabel, bars } で指定してください')
    return
  }
  checkKeys(value, ['title', 'note', 'minLabel', 'maxLabel', 'bars'], '図解: ', errors)
  checkText(value.title, '図解の見出し', L.chartTitle, errors, { required: true })
  if (value.note !== undefined) {
    checkText(value.note, '図解の注記', L.chartNote, errors, { required: false })
  }
  checkText(value.minLabel, '図解の目盛り（少ないほう）', L.chartScaleLabel, errors, {
    required: true,
  })
  checkText(value.maxLabel, '図解の目盛り（多いほう）', L.chartScaleLabel, errors, {
    required: true,
  })
  if (!Array.isArray(value.bars)) {
    errors.push('図解: 棒は配列で指定してください')
    return
  }
  if (value.bars.length < L.minBars || value.bars.length > L.maxBars) {
    errors.push(`図解: 棒は${L.minBars}〜${L.maxBars}本にしてください`)
  }
  value.bars.forEach((bar, i) => {
    const label = `図解の棒${i + 1}`
    if (!isPlainObject(bar)) {
      errors.push(`${label}: { label, value } で指定してください`)
      return
    }
    checkKeys(bar, ['label', 'value'], `${label}: `, errors)
    checkText(bar.label, `${label}の名前`, L.chartBarLabel, errors, { required: true })
    if (!isIntIn(bar.value, 0, 100)) {
      errors.push(`${label}: 長さは 0〜100 の整数で指定してください`)
    }
  })
}

function validateSlide(value: Record<string, unknown>): string[] {
  const errors: string[] = []
  checkKeys(value, ['title', 'body', 'diagram', 'layout', 'points', 'chart'], '', errors)
  checkText(value.title, 'タイトル', LESSON_STEP_LIMITS.slideTitle, errors, { required: true })
  checkText(value.body, '本文', LESSON_STEP_LIMITS.slideBody, errors, { required: true })
  const hasDiagram = value.diagram !== undefined && value.diagram !== null
  if (hasDiagram) {
    errors.push(...validateBoardDiagram(value.diagram))
  }

  if (value.layout !== undefined) {
    if (!(SLIDE_LAYOUTS as readonly unknown[]).includes(value.layout)) {
      errors.push(`見せ方は ${SLIDE_LAYOUTS.join(' / ')} のどれかです`)
    } else if (hasDiagram) {
      errors.push('盤の図があるときは、見せ方を選べません')
    }
  }
  const layout = value.layout
  if (layout === 'points') validatePoints(value.points, errors)
  else if (value.points !== undefined) errors.push('ポイントは、見せ方が points のときだけ書けます')
  if (layout === 'chart') validateChart(value.chart, errors)
  else if (value.chart !== undefined) errors.push('図解は、見せ方が chart のときだけ書けます')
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
 * - move: content はなし（null か undefined）か、ヒントだけ（{ hint: { text, squares? } }）
 * - slide / quiz: それぞれの形
 *
 * @returns エラー文の配列（空なら正しい）
 */
export function validateLessonStepContent(type: LessonStepType, content: unknown): string[] {
  if (type === 'move') {
    return content === null || content === undefined ? [] : validateMoveContent(content)
  }
  if (type === 'match') return validateMatchContent(content)
  if (!isPlainObject(content)) {
    return [`${type === 'slide' ? '説明' : 'クイズ'}の中身はオブジェクトで指定してください`]
  }
  return type === 'slide' ? validateSlide(content) : validateQuiz(content)
}

/** 指す問題の中身（ヒントだけ）を検査する */
function validateMoveContent(content: unknown): string[] {
  if (!isPlainObject(content)) return ['指す問題の中身はヒントだけ書けます']
  const extra = Object.keys(content).filter((k) => k !== 'hint')
  if (extra.length > 0) return ['指す問題の中身はヒントだけ書けます']
  const hint = content.hint
  if (hint === undefined) return []
  if (!isPlainObject(hint)) return ['ヒントは { text, squares } の形で指定してください']
  const errors: string[] = []
  if (typeof hint.text !== 'string' || hint.text.trim() === '') {
    errors.push('ヒントの文を入力してください')
  } else if (hint.text.length > LESSON_STEP_LIMITS.moveHintText) {
    errors.push(`ヒントの文は${LESSON_STEP_LIMITS.moveHintText}文字以内にしてください`)
  }
  if (hint.squares !== undefined) {
    if (
      !Array.isArray(hint.squares) ||
      hint.squares.length > LESSON_STEP_LIMITS.moveHintSquares ||
      !hint.squares.every(isDiagramSquare)
    ) {
      errors.push(
        `ヒントのマスは ${LESSON_STEP_LIMITS.moveHintSquares} 個までの SFEN のマス（例: "5a"）で指定してください`,
      )
    }
  }
  const unknownKeys = Object.keys(hint).filter((k) => k !== 'text' && k !== 'squares')
  if (unknownKeys.length > 0) errors.push('ヒントに書けるのは text と squares だけです')
  return errors
}

/** 指す問題のヒント（なければ null。形が違うときも null） */
export function moveStepHint(content: unknown): MoveHint | null {
  if (content === null || content === undefined) return null
  if (validateMoveContent(content).length > 0) return null
  const hint = (content as MoveStepContent).hint
  return hint ? { text: hint.text, ...(hint.squares && { squares: [...hint.squares] }) } : null
}
