/**
 * 管理画面: 説明（slide）・クイズ（quiz）のステップの編集用の形と変換
 *
 * 編集中は「下書き」（LectureDraft）で持ち、保存のときに content（@komaneko/shared の形）にする。
 * 盤の図の局面は問題の sfen（盤の編集で作るもの）を使う。
 * 詳細: docs/designs/lesson-lecture-steps.md
 */

import {
  type BoardDiagram,
  type DiagramArrow,
  type DiagramHighlight,
  type DiagramHighlightTone,
  type DiagramRange,
  LESSON_STEP_LIMITS,
  type LessonStepContent,
  type LessonStepType,
  type QuizStepContent,
  type SlideChart,
  type SlideLayout,
  type SlidePoints,
  type SlideStepContent,
  isSquareInRange,
  parseDiagramSquare,
  toDiagramSquare,
} from '@komaneko/shared'

import type { Position } from '../shogi/types'

export type LectureStepType = Exclude<LessonStepType, 'move'>

/** 盤全体 */
export const FULL_RANGE: DiagramRange = { fileMin: 1, fileMax: 9, rankMin: 1, rankMax: 9 }

/** 説明・クイズの下書き（両方の項目を持ち、種類に合うものだけを保存する） */
export interface LectureDraft {
  /** 説明: タイトル */
  title: string
  /** 説明: 本文（駒猫のせりふ） */
  body: string
  /** 説明: 図がないときの見せ方 */
  layout: SlideLayout
  /** 説明: ポイントカード（layout が points のとき保存） */
  points: SlidePoints
  /** 説明: 図解（layout が chart のとき保存） */
  chart: SlideChart
  /** クイズ: 問い */
  question: string
  /** クイズ: 選択肢（2〜4） */
  choices: string[]
  /** クイズ: 正解の番号（0 から） */
  answerIndex: number
  /** クイズ: 解説 */
  explanation: string
  /** 盤の図を出すか */
  hasDiagram: boolean
  range: DiagramRange
  highlights: DiagramHighlight[]
  arrows: DiagramArrow[]
}

export function createEmptyPoints(): SlidePoints {
  return {
    headline: '',
    items: Array.from({ length: LESSON_STEP_LIMITS.minPoints }, () => ({ title: '', text: '' })),
  }
}

export function createEmptyChart(): SlideChart {
  return {
    title: '',
    minLabel: '少ない',
    maxLabel: '多い',
    bars: Array.from({ length: LESSON_STEP_LIMITS.minBars }, () => ({ label: '', value: 50 })),
  }
}

export function createEmptyDraft(type: LectureStepType): LectureDraft {
  return {
    title: '',
    body: '',
    layout: 'character',
    points: createEmptyPoints(),
    chart: createEmptyChart(),
    question: '',
    choices: type === 'quiz' ? ['', ''] : [],
    answerIndex: 0,
    explanation: '',
    hasDiagram: false,
    range: FULL_RANGE,
    highlights: [],
    arrows: [],
  }
}

/** 保存されている content を下書きにする（形が違っても空の下書きから埋める） */
export function toLectureDraft(type: LectureStepType, content: unknown): LectureDraft {
  const draft = createEmptyDraft(type)
  if (typeof content !== 'object' || content === null) return draft
  const c = content as Partial<SlideStepContent & QuizStepContent>
  const diagram = c.diagram
  return {
    ...draft,
    title: c.title ?? '',
    body: c.body ?? '',
    layout: c.layout ?? 'character',
    points: c.points
      ? { headline: c.points.headline, items: c.points.items.map((i) => ({ ...i })) }
      : draft.points,
    chart: c.chart ? { ...c.chart, bars: c.chart.bars.map((b) => ({ ...b })) } : draft.chart,
    question: c.question ?? '',
    choices: Array.isArray(c.choices) ? [...c.choices] : draft.choices,
    answerIndex: typeof c.answerIndex === 'number' ? c.answerIndex : 0,
    explanation: c.explanation ?? '',
    hasDiagram: !!diagram,
    range: diagram?.range ?? FULL_RANGE,
    highlights: diagram?.highlights ? [...diagram.highlights] : [],
    arrows: diagram?.arrows ? [...diagram.arrows] : [],
  }
}

function isFullRange(range: DiagramRange): boolean {
  return range.fileMin === 1 && range.fileMax === 9 && range.rankMin === 1 && range.rankMax === 9
}

/** 下書きの盤の図（範囲の外の強調・矢印は落とす。盤全体なら range を書かない） */
export function buildDiagram(draft: LectureDraft, sfen: string): BoardDiagram | undefined {
  if (!draft.hasDiagram) return undefined
  const range = isFullRange(draft.range) ? undefined : draft.range
  const highlights = draft.highlights.filter((h) => isSquareInRange(h.square, range))
  const arrows = draft.arrows.filter(
    (a) => isSquareInRange(a.from, range) && isSquareInRange(a.to, range),
  )
  return {
    sfen,
    ...(range && { range }),
    ...(highlights.length > 0 && { highlights }),
    ...(arrows.length > 0 && { arrows }),
  }
}

function buildPoints(points: SlidePoints): SlidePoints {
  return {
    headline: points.headline,
    items: points.items.map((i) => ({
      ...(i.icon && { icon: i.icon }),
      title: i.title,
      text: i.text,
    })),
  }
}

/** 注記が空なら書かない（アプリが「だいたいの目安」を出す） */
function buildChart(chart: SlideChart): SlideChart {
  const note = chart.note?.trim()
  return {
    title: chart.title,
    ...(note && { note }),
    minLabel: chart.minLabel,
    maxLabel: chart.maxLabel,
    bars: chart.bars.map((b) => ({ label: b.label, value: b.value })),
  }
}

/** 下書きを保存の形（content）にする */
export function buildLectureContent(
  type: LectureStepType,
  draft: LectureDraft,
  sfen: string,
): LessonStepContent {
  const diagram = buildDiagram(draft, sfen)
  if (type === 'slide') {
    if (diagram) return { title: draft.title, body: draft.body, diagram }
    return {
      title: draft.title,
      body: draft.body,
      layout: draft.layout,
      ...(draft.layout === 'points' && { points: buildPoints(draft.points) }),
      ...(draft.layout === 'chart' && { chart: buildChart(draft.chart) }),
    }
  }
  return {
    question: draft.question,
    ...(diagram && { diagram }),
    choices: [...draft.choices],
    answerIndex: draft.answerIndex,
    explanation: draft.explanation,
  }
}

/** 盤の位置（row 0 = 一段目、col 0 = 9筋）を SFEN のマスに */
export function positionToSquare(pos: Position): string {
  return toDiagramSquare(9 - pos.col, pos.row + 1)
}

/** SFEN のマスを盤の位置に */
export function squareToPosition(square: string): Position | null {
  const p = parseDiagramSquare(square)
  return p ? { row: p.rank - 1, col: 9 - p.file } : null
}

/**
 * マスの強調を切り替える
 *
 * 同じ色ならはずす、違う色なら塗りかえる、なければ足す。
 */
export function toggleHighlight(
  highlights: DiagramHighlight[],
  square: string,
  tone: DiagramHighlightTone,
): DiagramHighlight[] {
  const existing = highlights.find((h) => h.square === square)
  if (!existing) return [...highlights, { square, tone }]
  if (existing.tone === tone) return highlights.filter((h) => h.square !== square)
  return highlights.map((h) => (h.square === square ? { square, tone } : h))
}

/**
 * 矢印を切り替える（同じ矢印があればはずす）。始まりと終わりが同じなら何もしない。
 * 上限を超える矢印は足さない。
 */
export function toggleArrow(arrows: DiagramArrow[], from: string, to: string): DiagramArrow[] {
  if (from === to) return arrows
  if (arrows.some((a) => a.from === from && a.to === to)) {
    return arrows.filter((a) => !(a.from === from && a.to === to))
  }
  if (arrows.length >= LESSON_STEP_LIMITS.maxArrows) return arrows
  return [...arrows, { from, to }]
}

/** 選択肢を足す（4つまで） */
export function addChoice(draft: LectureDraft): LectureDraft {
  if (draft.choices.length >= LESSON_STEP_LIMITS.maxChoices) return draft
  return { ...draft, choices: [...draft.choices, ''] }
}

/** 選択肢をはずす（2つは残す）。正解の番号もずらす */
export function removeChoice(draft: LectureDraft, index: number): LectureDraft {
  if (draft.choices.length <= LESSON_STEP_LIMITS.minChoices) return draft
  const choices = draft.choices.filter((_, i) => i !== index)
  let answerIndex = draft.answerIndex
  if (index < answerIndex) answerIndex -= 1
  else if (index === answerIndex) answerIndex = 0
  return { ...draft, choices, answerIndex: Math.min(answerIndex, choices.length - 1) }
}

/** ポイントを足す（3つまで） */
export function addPointItem(draft: LectureDraft): LectureDraft {
  if (draft.points.items.length >= LESSON_STEP_LIMITS.maxPoints) return draft
  return {
    ...draft,
    points: { ...draft.points, items: [...draft.points.items, { title: '', text: '' }] },
  }
}

/** ポイントをはずす（2つは残す） */
export function removePointItem(draft: LectureDraft, index: number): LectureDraft {
  if (draft.points.items.length <= LESSON_STEP_LIMITS.minPoints) return draft
  return {
    ...draft,
    points: { ...draft.points, items: draft.points.items.filter((_, i) => i !== index) },
  }
}

/** 棒を足す（5本まで） */
export function addChartBar(draft: LectureDraft): LectureDraft {
  if (draft.chart.bars.length >= LESSON_STEP_LIMITS.maxBars) return draft
  return {
    ...draft,
    chart: { ...draft.chart, bars: [...draft.chart.bars, { label: '', value: 50 }] },
  }
}

/** 棒をはずす（2本は残す） */
export function removeChartBar(draft: LectureDraft, index: number): LectureDraft {
  if (draft.chart.bars.length <= LESSON_STEP_LIMITS.minBars) return draft
  return {
    ...draft,
    chart: { ...draft.chart, bars: draft.chart.bars.filter((_, i) => i !== index) },
  }
}
