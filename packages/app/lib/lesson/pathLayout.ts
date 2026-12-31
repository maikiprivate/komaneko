/**
 * 駒塾の「すごろくの道」の配置を計算する
 *
 * レッスンの丸を縦に、左右にずらして並べる。丸の下にレッスン名（いまのレッスンは「はじめる」ボタン）。
 * 丸と丸の間には点を2つ、丸の中心どうしを結ぶ線の上に置く。
 * 案では点がレッスン名に重なっていたので、点は「前の丸の名前の下端」から「つぎの丸の上端」までの間だけに置く。
 *
 * 座標はセクションの道（帯の下）の左上を原点にした px。
 */

import type { CourseDetailData } from '../api/lesson'

/** done: 終えた / current: いまのレッスン / skipped: 飛び級で開いている（まだ終えていない） / locked: まだ */
export type PathNodeStatus = 'done' | 'current' | 'skipped' | 'locked'

export interface PathNodeInput {
  id: string
  title: string
  status: PathNodeStatus
  /** 名前（ボタン）の下に出す小さな文字（座学の「ハートなし」など） */
  note?: string
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface PathNodeLayout extends PathNodeInput {
  /** 丸の中心 */
  cx: number
  cy: number
  /** 丸の直径（ふちを含む。いま=88、それ以外=68） */
  size: number
  /** 丸が占める範囲（外側の輪・下の段・右下のバッジを含む） */
  node: Rect
  /** レッスン名の範囲（いまのレッスンは名前の代わりにボタンなので null） */
  label: Rect | null
  /** 「はじめる」ボタンの範囲（いまのレッスンだけ） */
  pill: Rect | null
  /** note の範囲（note がなければ null） */
  noteRect: Rect | null
}

export interface PathLayout {
  nodes: PathNodeLayout[]
  /** 点の中心 */
  dots: { x: number; y: number }[]
  dotSize: number
  /** いまのレッスンの横からのぞく駒猫（置ける場所がなければ null） */
  peek: Rect | null
  height: number
}

export interface PathLayoutOptions {
  width: number
  /** コースの中で何番目のレッスンから始まるか（セクションをまたいでジグザグを続けるため） */
  startIndex?: number
}

/** 案の幅（この幅のときに中心 x が 195 → 118 → 175 → 268 → 175 になる） */
const DESIGN_WIDTH = 390
const ZIGZAG_OFFSETS = [0, -77, -20, 73, -20]

export const PATH_SIZES = {
  node: 68,
  currentNode: 88,
  /** いまの丸の外側の輪 */
  currentRing: 4,
  /** 下の段 */
  nodeStep: 4,
  currentStep: 9,
  /** 右下のバッジのはみ出し */
  badgeOverflowX: 6,
  badgeOverflowY: 4,
  labelGap: 8,
  labelHeight: 18,
  labelCharWidth: 12.5,
  noteGap: 4,
  noteHeight: 20,
  noteCharWidth: 11,
  /** note の左のアイコンと余白のぶん */
  noteExtraWidth: 34,
  pillGap: 18,
  pillWidth: 96,
  pillHeight: 34,
  dot: 8,
  peekWidth: 96,
  peekHeight: 113,
} as const

/** 帯から最初の丸までの余白 */
const TOP_PADDING = 28
/** 前の丸のブロック（名前・ボタンまで）の下端から、つぎの丸の上端まで */
const NODE_GAP = 40
/** 点と名前・丸の間にあける余白 */
const DOT_CLEARANCE = 6
/** 2つの点の中心どうしの間隔 */
const DOT_SPACING = 14
/** 最後の丸のブロックの下の余白 */
const BOTTOM_PADDING = 24
/** 名前を左右の端から離す量 */
const EDGE_MARGIN = 8
/** いまの丸の中心から駒猫の画像の端まで */
const PEEK_OFFSET_X = 56
/** いまの丸の中心から駒猫の画像の上端まで（案: 丸の中心 318、駒猫の上端 236） */
const PEEK_OFFSET_Y = 82

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const bottomOf = (rect: Rect) => rect.y + rect.height

/** 丸の下の名前またはボタンまで含めたブロックの下端 */
const blockBottom = (node: PathNodeLayout) =>
  Math.max(
    bottomOf(node.node),
    node.label ? bottomOf(node.label) : 0,
    node.pill ? bottomOf(node.pill) : 0,
    node.noteRect ? bottomOf(node.noteRect) : 0,
  )

function labelWidth(title: string, width: number) {
  return Math.min(width - EDGE_MARGIN * 2, Math.ceil(title.length * PATH_SIZES.labelCharWidth) + 4)
}

/** 名前（ボタン）の下端 below に note を置く */
function placeNote(
  note: string | undefined,
  cx: number,
  below: number,
  width: number,
): Rect | null {
  if (!note) return null
  const s = PATH_SIZES
  const w = Math.min(
    width - EDGE_MARGIN * 2,
    Math.ceil(note.length * s.noteCharWidth) + s.noteExtraWidth,
  )
  return {
    x: clamp(cx - w / 2, EDGE_MARGIN, width - EDGE_MARGIN - w),
    y: below + s.noteGap,
    width: w,
    height: s.noteHeight,
  }
}

/** 1つの丸を、上端 top に置いたときの配置 */
function placeNode(input: PathNodeInput, cx: number, top: number, width: number): PathNodeLayout {
  const s = PATH_SIZES
  if (input.status === 'current') {
    const outer = s.currentNode / 2 + s.currentRing
    const cy = top + outer
    const pillY = cy + s.currentNode / 2 + s.pillGap
    return {
      ...input,
      cx,
      cy,
      size: s.currentNode,
      node: {
        x: cx - outer,
        y: top,
        width: outer * 2,
        height: outer + s.currentNode / 2 + s.currentStep,
      },
      label: null,
      pill: {
        x: cx - s.pillWidth / 2,
        y: pillY,
        width: s.pillWidth,
        height: s.pillHeight,
      },
      noteRect: placeNote(input.note, cx, pillY + s.pillHeight, width),
    }
  }

  const radius = s.node / 2
  const cy = top + radius
  const w = labelWidth(input.title, width)
  const labelY = cy + radius + s.labelGap
  return {
    ...input,
    cx,
    cy,
    size: s.node,
    node: {
      x: cx - radius,
      y: top,
      width: s.node + s.badgeOverflowX,
      height: s.node + Math.max(s.nodeStep, s.badgeOverflowY),
    },
    label: {
      x: clamp(cx - w / 2, EDGE_MARGIN, width - EDGE_MARGIN - w),
      y: labelY,
      width: w,
      height: s.labelHeight,
    },
    pill: null,
    noteRect: placeNote(input.note, cx, labelY + s.labelHeight, width),
  }
}

/**
 * 隣り合う丸の間の点。中心どうしを結ぶ線の上で、前の丸のブロックとつぎの丸の間だけに置く
 * （その間のまん中に、DOT_SPACING あけて2つ）
 */
function dotsBetween(a: PathNodeLayout, b: PathNodeLayout) {
  const r = PATH_SIZES.dot / 2
  const y0 = blockBottom(a) + DOT_CLEARANCE + r
  const y1 = b.node.y - DOT_CLEARANCE - r
  const mid = (y0 + y1) / 2
  const half = Math.min(DOT_SPACING, y1 - y0) / 2
  return [mid - half, mid + half].map((y) => {
    const t = (y - a.cy) / (b.cy - a.cy)
    return { x: a.cx + (b.cx - a.cx) * t, y }
  })
}

function placePeek(
  current: PathNodeLayout,
  nodes: PathNodeLayout[],
  dots: { x: number; y: number }[],
  width: number,
): Rect | null {
  const { peekWidth, peekHeight, dot } = PATH_SIZES
  // 道の上端（セクションの帯）にはかからないようにする
  const y = Math.max(0, current.cy - PEEK_OFFSET_Y)
  const right: Rect = { x: current.cx + PEEK_OFFSET_X, y, width: peekWidth, height: peekHeight }
  const left: Rect = {
    x: current.cx - PEEK_OFFSET_X - peekWidth,
    y,
    width: peekWidth,
    height: peekHeight,
  }
  // 広いほうを先に試す
  const candidates = current.cx <= width / 2 ? [right, left] : [left, right]

  const obstacles: Rect[] = [
    ...nodes.flatMap((n) =>
      [n.node, n.label, n.pill, n.noteRect].filter((r): r is Rect => r !== null),
    ),
    ...dots.map((d) => ({ x: d.x - dot / 2, y: d.y - dot / 2, width: dot, height: dot })),
  ]

  return (
    candidates.find(
      (rect) =>
        rect.x >= 0 &&
        rect.x + rect.width <= width &&
        obstacles.every((obstacle) => !intersects(rect, obstacle)),
    ) ?? null
  )
}

/** 1つのセクションの道を配置する */
export function layoutPathSection(
  inputs: PathNodeInput[],
  { width, startIndex = 0 }: PathLayoutOptions,
): PathLayout {
  if (inputs.length === 0) {
    return { nodes: [], dots: [], dotSize: PATH_SIZES.dot, peek: null, height: 0 }
  }

  const scale = width / DESIGN_WIDTH
  const nodes: PathNodeLayout[] = []
  let top = TOP_PADDING
  inputs.forEach((input, i) => {
    const offset = ZIGZAG_OFFSETS[(startIndex + i) % ZIGZAG_OFFSETS.length]
    const placed = placeNode(input, width / 2 + offset * scale, top, width)
    nodes.push(placed)
    top = blockBottom(placed) + NODE_GAP
  })

  const dots = nodes.slice(1).flatMap((b, i) => dotsBetween(nodes[i], b))
  const current = nodes.find((n) => n.status === 'current')
  const peek = current ? placePeek(current, nodes, dots, width) : null
  const contentBottom = Math.max(blockBottom(nodes[nodes.length - 1]), peek ? bottomOf(peek) : 0)

  return {
    nodes,
    dots,
    dotSize: PATH_SIZES.dot,
    peek,
    height: contentBottom + BOTTOM_PADDING,
  }
}

/**
 * コース詳細（completedLessonIds 付き）から、レッスンごとの状態を決める
 * 終えたレッスン = done、飛び級で開いているレッスン（skippedLessonIds）= skipped、
 * 最初のレッスンか前のレッスンを終えた（または飛び級で開いた）もの = current、それ以外 = locked
 * （サーバーの進捗ロックと同じ決まり。前のレッスンはセクションをまたいで数える）
 */
export function computeLessonStatuses(
  course: Pick<CourseDetailData, 'sections' | 'completedLessonIds' | 'skippedLessonIds'>,
): Map<string, PathNodeStatus> {
  const completed = new Set(course.completedLessonIds)
  const skipped = new Set(course.skippedLessonIds ?? [])
  const statuses = new Map<string, PathNodeStatus>()
  let previousId: string | null = null

  for (const section of course.sections) {
    for (const lesson of section.lessons) {
      if (completed.has(lesson.id)) {
        statuses.set(lesson.id, 'done')
      } else if (skipped.has(lesson.id)) {
        statuses.set(lesson.id, 'skipped')
      } else if (previousId === null || completed.has(previousId) || skipped.has(previousId)) {
        statuses.set(lesson.id, 'current')
      } else {
        statuses.set(lesson.id, 'locked')
      }
      previousId = lesson.id
    }
  }
  return statuses
}
