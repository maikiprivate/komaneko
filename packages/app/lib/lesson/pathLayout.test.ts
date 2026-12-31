import { describe, expect, it } from 'vitest'

import type { CourseDetailData } from '../api/lesson'
import {
  type PathNodeInput,
  type Rect,
  computeLessonStatuses,
  layoutPathSection,
} from './pathLayout'

const node = (
  id: string,
  status: PathNodeInput['status'],
  title = `${id}の動き`,
): PathNodeInput => ({
  id,
  title,
  status,
})

const designNodes: PathNodeInput[] = [
  node('歩', 'done'),
  node('香', 'done'),
  node('金', 'current'),
  node('銀', 'locked'),
  node('まとめ', 'locked', 'まとめ'),
]

const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const dotRect = (d: { x: number; y: number }, r: number): Rect => ({
  x: d.x - r,
  y: d.y - r,
  width: r * 2,
  height: r * 2,
})

describe('layoutPathSection', () => {
  it('places node centres in the zigzag of the design (195 → 118 → 175 → 268 → 175)', () => {
    const layout = layoutPathSection(designNodes, { width: 390 })
    expect(layout.nodes.map((n) => Math.round(n.cx))).toEqual([195, 118, 175, 268, 175])
  })

  it('scales the zigzag with the width', () => {
    const layout = layoutPathSection(designNodes, { width: 780 })
    expect(Math.round(layout.nodes[1].cx)).toBe(236)
  })

  it('continues the zigzag from startIndex', () => {
    const layout = layoutPathSection([node('a', 'locked')], { width: 390, startIndex: 3 })
    expect(Math.round(layout.nodes[0].cx)).toBe(268)
  })

  it('uses the large node only for the current lesson', () => {
    const layout = layoutPathSection(designNodes, { width: 390 })
    expect(layout.nodes.map((n) => n.size)).toEqual([68, 68, 88, 68, 68])
    expect(layout.nodes.map((n) => n.pill !== null)).toEqual([false, false, true, false, false])
    expect(layout.nodes.map((n) => n.label !== null)).toEqual([true, true, false, true, true])
  })

  it('puts each name below its own node, clear of every node', () => {
    const layout = layoutPathSection(designNodes, { width: 390 })
    for (const n of layout.nodes) {
      if (!n.label) continue
      expect(n.label.y).toBeGreaterThanOrEqual(n.node.y + n.node.height)
      for (const other of layout.nodes) {
        expect(intersects(n.label, other.node)).toBe(false)
      }
    }
  })

  it('keeps names inside the width', () => {
    const long = node('x', 'done', 'とても長いレッスンの名前がここに入る')
    const layout = layoutPathSection([long, node('y', 'locked')], { width: 390, startIndex: 1 })
    const label = layout.nodes[0].label
    expect(label).not.toBeNull()
    expect(label?.x).toBeGreaterThanOrEqual(0)
    expect((label?.x ?? 0) + (label?.width ?? 0)).toBeLessThanOrEqual(390)
  })

  it('puts two dots between neighbouring nodes, on the line joining their centres', () => {
    const layout = layoutPathSection(designNodes, { width: 390 })
    expect(layout.dots).toHaveLength((designNodes.length - 1) * 2)
    layout.dots.forEach((dot, i) => {
      const a = layout.nodes[Math.floor(i / 2)]
      const b = layout.nodes[Math.floor(i / 2) + 1]
      const t = (dot.y - a.cy) / (b.cy - a.cy)
      expect(t).toBeGreaterThan(0)
      expect(t).toBeLessThan(1)
      expect(Math.abs(a.cx + (b.cx - a.cx) * t - dot.x)).toBeLessThan(0.5)
    })
  })

  it('keeps the dots off names, nodes and the start button', () => {
    const layout = layoutPathSection(designNodes, { width: 390 })
    for (const dot of layout.dots) {
      const rect = dotRect(dot, layout.dotSize / 2)
      for (const n of layout.nodes) {
        expect(intersects(rect, n.node)).toBe(false)
        if (n.label) expect(intersects(rect, n.label)).toBe(false)
        if (n.pill) expect(intersects(rect, n.pill)).toBe(false)
      }
    }
  })

  it('puts the peeking cat beside the current node without covering anything', () => {
    for (const startIndex of [0, 1, 2, 3, 4]) {
      const layout = layoutPathSection(designNodes, { width: 390, startIndex })
      const peek = layout.peek
      expect(peek).not.toBeNull()
      if (!peek) continue
      expect(peek.x).toBeGreaterThanOrEqual(0)
      expect(peek.x + peek.width).toBeLessThanOrEqual(390)
      const current = layout.nodes[2]
      expect(peek.y).toBeLessThan(current.cy)
      expect(peek.y + peek.height).toBeGreaterThan(current.cy)
      for (const n of layout.nodes) {
        expect(intersects(peek, n.node)).toBe(false)
        if (n.label) expect(intersects(peek, n.label)).toBe(false)
        if (n.pill) expect(intersects(peek, n.pill)).toBe(false)
      }
      for (const dot of layout.dots) {
        expect(intersects(peek, dotRect(dot, layout.dotSize / 2))).toBe(false)
      }
    }
  })

  it('keeps the cat below the section band when the first lesson is current', () => {
    const layout = layoutPathSection([node('a', 'current'), node('b', 'locked')], { width: 390 })
    expect(layout.peek).not.toBeNull()
    expect(layout.peek?.y).toBeGreaterThanOrEqual(0)
  })

  it('has no cat when no lesson is current', () => {
    const layout = layoutPathSection([node('a', 'done'), node('b', 'done')], { width: 390 })
    expect(layout.peek).toBeNull()
  })

  it('is tall enough to hold every node, name and button', () => {
    const layout = layoutPathSection(designNodes, { width: 390 })
    const bottoms = layout.nodes.flatMap((n) => [
      n.node.y + n.node.height,
      n.label ? n.label.y + n.label.height : 0,
      n.pill ? n.pill.y + n.pill.height : 0,
    ])
    expect(layout.height).toBeGreaterThanOrEqual(Math.max(...bottoms))
  })

  it('puts a note (「ハートなし」) under the name or the button, clear of the dots and the next node', () => {
    const nodes: PathNodeInput[] = [
      { ...node('囲い', 'done', '囲いって何？'), note: 'ハートなし' },
      { ...node('美濃', 'current', '美濃囲いの形'), note: 'ハートなし' },
      node('組む', 'locked', '美濃囲いを組む'),
    ]
    const layout = layoutPathSection(nodes, { width: 390 })
    const [done, current, locked] = layout.nodes
    expect(done?.noteRect?.y).toBeGreaterThan((done?.label?.y ?? 0) + (done?.label?.height ?? 0))
    expect(current?.noteRect?.y).toBeGreaterThan(
      (current?.pill?.y ?? 0) + (current?.pill?.height ?? 0),
    )
    expect(locked?.noteRect).toBeNull()

    const notes = layout.nodes.flatMap((n) => (n.noteRect ? [n.noteRect] : []))
    for (const note of notes) {
      for (const dot of layout.dots) {
        expect(intersects(note, dotRect(dot, layout.dotSize / 2))).toBe(false)
      }
      for (const other of layout.nodes) {
        expect(intersects(note, other.node)).toBe(false)
      }
      if (layout.peek) expect(intersects(note, layout.peek)).toBe(false)
    }
    expect(layout.height).toBeGreaterThanOrEqual(Math.max(...notes.map((n) => n.y + n.height)))
  })

  it('returns an empty layout for a section with no lessons', () => {
    const layout = layoutPathSection([], { width: 390 })
    expect(layout.nodes).toEqual([])
    expect(layout.dots).toEqual([])
    expect(layout.peek).toBeNull()
    expect(layout.height).toBe(0)
  })
})

describe('computeLessonStatuses', () => {
  const course = (completedLessonIds: string[]): CourseDetailData => ({
    id: 'c',
    title: 'コース',
    description: '',
    completedLessonIds,
    sections: [
      {
        id: 's1',
        title: 'セクション1',
        lessons: [
          { id: 'l1', title: '歩', problemCount: 1 },
          { id: 'l2', title: '香', problemCount: 1 },
        ],
      },
      {
        id: 's2',
        title: 'セクション2',
        lessons: [
          { id: 'l3', title: '金', problemCount: 1 },
          { id: 'l4', title: '銀', problemCount: 1 },
        ],
      },
    ],
  })

  it('makes only the first lesson current when nothing is done', () => {
    const statuses = computeLessonStatuses(course([]))
    expect([...statuses.values()]).toEqual(['current', 'locked', 'locked', 'locked'])
  })

  it('carries the lock across sections', () => {
    const statuses = computeLessonStatuses(course(['l1', 'l2']))
    expect(Object.fromEntries(statuses)).toEqual({
      l1: 'done',
      l2: 'done',
      l3: 'current',
      l4: 'locked',
    })
  })

  it('marks everything done when the course is finished', () => {
    const statuses = computeLessonStatuses(course(['l1', 'l2', 'l3', 'l4']))
    expect([...statuses.values()]).toEqual(['done', 'done', 'done', 'done'])
  })

  it('opens the lesson after any finished lesson, as the server rule does', () => {
    const statuses = computeLessonStatuses(course(['l2']))
    expect(Object.fromEntries(statuses)).toEqual({
      l1: 'current',
      l2: 'done',
      l3: 'current',
      l4: 'locked',
    })
  })
})

describe('computeLessonStatuses（飛び級）', () => {
  const course = (completedLessonIds: string[], skippedLessonIds?: string[]): CourseDetailData => ({
    id: 'c',
    title: 'コース',
    description: '',
    completedLessonIds,
    ...(skippedLessonIds && { skippedLessonIds }),
    sections: [
      {
        id: 's1',
        title: 'セクション1',
        lessons: [
          { id: 'l1', title: '歩', problemCount: 1 },
          { id: 'l2', title: '香', problemCount: 1 },
          { id: 'l3', title: '金', problemCount: 1 },
        ],
      },
    ],
  })

  it('飛び級で開いたレッスンは skipped（終えたレッスンは done のまま）', () => {
    const statuses = computeLessonStatuses(course(['l1'], ['l2', 'l3']))
    expect(Object.fromEntries(statuses)).toEqual({ l1: 'done', l2: 'skipped', l3: 'skipped' })
  })

  it('飛び級で開いたレッスンのつぎは current', () => {
    const statuses = computeLessonStatuses(course([], ['l1']))
    expect(Object.fromEntries(statuses)).toEqual({ l1: 'skipped', l2: 'current', l3: 'locked' })
  })

  it('skippedLessonIds がない（古いサーバー）ときは今までどおり', () => {
    expect([...computeLessonStatuses(course([])).values()]).toEqual(['current', 'locked', 'locked'])
  })
})
