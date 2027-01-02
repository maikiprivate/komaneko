/**
 * 生成結果を Markdown のレポートにする
 */

import { isPassMove } from '@komaneko/shared'
import { applyMoveFromSfen, sfenMoveToJapanese } from '../../src/lib/lesson/moveTreeUtils'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { PieceType } from '../../src/lib/shogi/types'
import { PIECE_NAMES, SFEN_TO_PIECE } from '../../src/lib/shogi/types'
import {
  type CourseSpec,
  type GeneratedLesson,
  type GeneratedProblem,
  type LectureStep,
  type LessonSpec,
  type Pattern,
  type Step,
  stepMove,
} from './generator'

/** "5e5d" → "５五→５四"（移動元も書く） */
export function describeMove(sfenMove: string): string {
  const zen = (d: string) => String.fromCharCode(d.charCodeAt(0) - 0x30 + 0xff10)
  if (sfenMove.includes('*')) return sfenMoveToJapanese(sfenMove)
  const from = sfenMoveToJapanese(`0a${sfenMove.slice(0, 2)}`)
  const to = sfenMoveToJapanese(sfenMove)
  return `${zen(from[0])}${from.slice(1)}→${zen(to[0])}${to.slice(1)}`
}

export function renderReport(spec: LessonSpec, problems: GeneratedProblem[], seed: number): string {
  const lines: string[] = []
  lines.push(`# ${spec.courseTitle} / ${spec.sectionTitle} / ${spec.lessonTitle}`)
  lines.push('')
  lines.push(`- seed: ${seed}`)
  lines.push(`- 問題数: ${problems.length}`)
  lines.push('- 盤面図の記号: `v` = 相手の駒、`◎` = 正解の移動先、`*` = 正解で取る相手の駒')
  lines.push('')
  for (const [i, p] of problems.entries()) {
    const pattern = spec.patterns[i]
    lines.push(`## 問${i + 1}: ${pattern.id}`)
    lines.push('')
    lines.push(`型: ${pattern.description}`)
    lines.push('')
    lines.push('```')
    lines.push(p.diagram)
    lines.push('```')
    lines.push('')
    lines.push(`- SFEN: \`${p.sfen}\``)
    lines.push(`- 指示文: ${p.instruction}`)
    lines.push(
      `- 正解（${p.moveTree.length}通り）: ${p.moveTree.map((seq) => `${describeMove(stepMove(seq[0]))} \`${seq.map(stepMove).join(' ')}\``).join('、')}`,
    )
    lines.push(`- 解説: ${p.explanation}`)
    const rej = Object.entries(p.rejections)
    lines.push(
      `- 採用までの試行: ${p.attempts}回${rej.length > 0 ? `（不採用: ${rej.map(([r, n]) => `${r} ×${n}`).join('、')}）` : ''}`,
    )
    lines.push('')
  }
  return lines.join('\n')
}

// =============================================================================
// 複数手の手順・コース全体のレポート（手筋・囲い）
// =============================================================================

const FILE_ZEN = ['', '１', '２', '３', '４', '５', '６', '７', '８', '９']
const RANK_KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

/** 手順を「▲３五桂打 △３二玉 ▲２三桂成」のように書く（駒の名前は盤面から読む） */
export function describeSequence(sfen: string, sequence: Step[]): string {
  let state = parseSfen(sfen)
  const parts: string[] = []
  for (const [i, step] of sequence.entries()) {
    const move = stepMove(step)
    const mark = i % 2 === 0 ? '▲' : '△'
    if (isPassMove(move)) {
      parts.push('△パス')
      state = applyMoveFromSfen(state, move) ?? state
      continue
    }
    const to = FILE_ZEN[Number(move[2])]
    const toRank = RANK_KANJI[move.charCodeAt(3) - 97]
    let text: string
    if (move[1] === '*') {
      text = `${to}${toRank}${PIECE_NAMES[SFEN_TO_PIECE[move[0]]]}打`
    } else {
      const from = { row: move.charCodeAt(1) - 97, col: 9 - Number(move[0]) }
      const piece = state.board[from.row][from.col]
      // 玉将（自分）と王将（相手）を書き分ける
      const name = !piece
        ? '?'
        : piece.type === 'ou' && piece.owner === 'sente'
          ? '玉'
          : PIECE_NAMES[piece.type]
      text = `${to}${toRank}${name}${move.endsWith('+') ? '成' : ''}（${move[0]}${move.charCodeAt(1) - 96}）`
    }
    parts.push(`${mark}${text}`)
    const next = applyMoveFromSfen(state, move)
    if (!next) break
    state = next
  }
  return parts.join(' ')
}

/** 持ち駒の表記（例: "桂"、なければ "なし"） */
export function describeHand(sfen: string): string {
  const hand = parseSfen(sfen).capturedPieces.sente
  const items = Object.entries(hand)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([t, n]) => `${PIECE_NAMES[t as PieceType]}${(n ?? 0) > 1 ? n : ''}`)
  return items.length > 0 ? items.join('、') : 'なし'
}

export function renderCourseReport(
  spec: CourseSpec,
  lessons: GeneratedLesson[],
  seed: number,
): string {
  const lines: string[] = []
  lines.push(`# ${spec.courseTitle}`)
  lines.push('')
  lines.push(`- seed: ${seed}`)
  lines.push(
    `- レッスン数: ${lessons.length}、問題数: ${lessons.reduce((s, l) => s + l.problems.length, 0)}`,
  )
  const lectures = lessons.reduce((s, l) => s + l.lecture.length, 0)
  if (lectures > 0) lines.push(`- 座学のステップ（説明・クイズ）: ${lectures}`)
  lines.push('- 盤面図の記号: `v` = 相手の駒、`◎` = 正解の行き先、`*` = 正解で取る相手の駒')
  lines.push('- 手順の記号: ▲ = 自分（先手）、△ = 相手（アプリが自動で指す）')
  lines.push('')
  for (const lesson of lessons) {
    lines.push(`## ${lesson.sectionTitle} / ${lesson.lessonTitle}`)
    lines.push('')
    if (lesson.problems.length === 0) {
      lines.push('座学だけのレッスン（ハートを使わない）')
      lines.push('')
    }
    lines.push(...renderLecture(lesson.lecture))
    for (const [i, p] of lesson.problems.entries()) {
      lines.push(...renderProblem(`問${i + 1}`, p, lesson.patterns[i]))
    }
  }
  return lines.join('\n')
}

/** 指す問題1問のレポート */
function renderProblem(heading: string, p: GeneratedProblem, pattern: Pattern): string[] {
  const lines: string[] = []
  const stars = p.difficulty ? ` ${'★'.repeat(p.difficulty)}` : ''
  // 段階（docs/plans/lesson-volume-up.md）。ブラウザの検索（⌘F）で「【応用】」「【実戦】」を探せる
  const stage = p.level === 'applied' ? '【応用】' : p.level === 'real' ? '【実戦】' : ''
  lines.push(`### ${heading}: ${stage}${p.patternId}${stars}`)
  lines.push('')
  lines.push(`型: ${pattern.description}`)
  lines.push('')
  lines.push('```')
  lines.push(p.diagram)
  lines.push('```')
  lines.push('')
  lines.push(`- SFEN: \`${p.sfen}\``)
  lines.push(`- 持ち駒: ${describeHand(p.sfen)}`)
  lines.push(`- 指示文: ${p.instruction}`)
  lines.push(`- 正解（${p.moveTree.length}通り）:`)
  for (const seq of p.moveTree) {
    lines.push(`  - ${describeSequence(p.sfen, seq)} \`${seq.map(stepMove).join(' ')}\``)
    for (const [k, step] of seq.entries()) {
      if (typeof step !== 'string' && step.instruction) {
        lines.push(`    - ${k + 1}手目の前の指示文: ${step.instruction}`)
      }
    }
  }
  lines.push(`- 解説: ${p.explanation}`)
  const rej = Object.entries(p.rejections)
  lines.push(
    `- 採用までの試行: ${p.attempts}回${rej.length > 0 ? `（不採用: ${rej.map(([r, n]) => `${r} ×${n}`).join('、')}）` : ''}`,
  )
  if (p.rejectedExample) {
    lines.push(`- 捨てた候補の例: ${p.rejectedExample.reason}`)
    lines.push('')
    lines.push('```')
    lines.push(p.rejectedExample.diagram)
    lines.push('```')
  }
  lines.push('')
  return lines
}

/**
 * 説明・クイズ・指す問題を混ぜたコースのレポート（コース「駒とルール」）
 * はじめに一覧（ユニット・レッスン・ステップ数）、続けてレッスンごとにステップを並び順に書く
 */
export function renderMixedCourseReport(
  spec: CourseSpec,
  lessons: GeneratedLesson[],
  seed: number,
): string {
  const lines: string[] = []
  const count = (l: GeneratedLesson, type: 'slide' | 'quiz') =>
    l.lecture.filter((s) => s.type === type).length
  const total = (f: (l: GeneratedLesson) => number) => lessons.reduce((n, l) => n + f(l), 0)
  lines.push(`# ${spec.courseTitle}`)
  lines.push('')
  lines.push(spec.courseDescription)
  lines.push('')
  lines.push(`- seed: ${seed}`)
  lines.push(`- ユニット（セクション）: ${spec.sections.length}、レッスン: ${lessons.length}`)
  lines.push(
    `- ステップ: ${total((l) => l.order.length)}（説明 ${total((l) => count(l, 'slide'))}・クイズ ${total((l) => count(l, 'quiz'))}・指す問題 ${total((l) => l.problems.length)}）`,
  )
  const usesHearts = (l: GeneratedLesson) => l.kind !== 'review' && l.problems.length > 0
  lines.push(
    `- ハートを使わない（指す問題のない）レッスン: ${lessons.filter((l) => l.kind !== 'review' && l.problems.length === 0).length}`,
  )
  const reviews = lessons.filter((l) => l.kind === 'review')
  if (reviews.length > 0) {
    lines.push(
      `- おさらいのレッスン（ハートを使わない。指す問題は元と同じ型で局面を作り直す）: ${reviews.length}`,
    )
  }
  const byLevel = (lv?: string) =>
    total((l) => l.problems.filter((p) => (p.level ?? 'basic') === (lv ?? 'basic')).length)
  if (byLevel('applied') + byLevel('real') > 0) {
    lines.push(
      `- 指す問題の段階: 基本 ${byLevel()}・【応用】 ${byLevel('applied')}・【実戦】 ${byLevel('real')}（見出しに【応用】【実戦】と書く）`,
    )
  }
  lines.push('- 文はすべて下書き（オーナーがあとで直す）')
  lines.push('')
  lines.push('## 一覧')
  lines.push('')
  lines.push('| ユニット | # | レッスン | ステップ | 説明 | クイズ | 指す問題 | ハート |')
  lines.push('|---|---|---|---|---|---|---|---|')
  let n = 0
  for (const [si, section] of spec.sections.entries()) {
    for (const [li, lesson] of lessons.filter((l) => l.sectionTitle === section.title).entries()) {
      n++
      lines.push(
        `| ${li === 0 ? `${si + 1}. ${section.title}` : ''} | ${n} | ${lesson.lessonTitle} | ${lesson.order.length} | ${count(lesson, 'slide')} | ${count(lesson, 'quiz')} | ${lesson.problems.length} | ${usesHearts(lesson) ? '使う' : 'なし'} |`,
      )
    }
  }
  lines.push('')
  lines.push('- 盤面図の記号: `v` = 相手の駒、`◎` = 正解の行き先、`*` = 正解で取る相手の駒')
  lines.push('- 手順の記号: ▲ = 自分（先手）、△ = 相手（アプリが自動で指す）')
  lines.push(
    '- 盤の図の記号: マスは `5e` = ５五（筋の数字＋段の a〜i）。strong = 濃く光る、soft = 淡く光る',
  )
  lines.push('')
  let currentSection = ''
  for (const lesson of lessons) {
    if (lesson.sectionTitle !== currentSection) {
      currentSection = lesson.sectionTitle
      lines.push(`## ${currentSection}`)
      lines.push('')
    }
    lines.push(`### ${lesson.lessonTitle}（${lesson.order.length}ステップ）`)
    lines.push('')
    if (lesson.kind === 'review') {
      lines.push('おさらいのレッスン（ハートを使わない）。最初に要点スライドが1枚。問題の出どころ:')
      lines.push('')
      const counts = new Map<string, number>()
      for (const src of (lesson.sources ?? []).filter((x) => !x.summary)) {
        const k = src.back === 0 ? 'いまのユニット' : `${src.back}つ前`
        counts.set(`${k}（${src.section}）`, (counts.get(`${k}（${src.section}）`) ?? 0) + 1)
      }
      for (const [k, n] of counts) lines.push(`- ${k}: ${n}問`)
      lines.push('')
    } else if (lesson.problems.length === 0) {
      lines.push('座学だけのレッスン（ハートを使わない）')
      lines.push('')
    }
    for (const [i, o] of lesson.order.entries()) {
      const src = lesson.sources?.[i]
      if (src?.summary) {
        lines.push(`${i + 1}. 要点スライド（出題したユニットの要点をまとめたもの）`)
        lines.push('')
      } else if (src) {
        lines.push(
          `${i + 1}. の出どころ: ${src.section} / ${src.lesson}（${src.back === 0 ? 'いまのユニット' : `${src.back}つ前のユニット`}）`,
        )
        lines.push('')
      }
      if (o.kind === 'lecture') {
        lines.push(...renderLecture([lesson.lecture[o.index]], `${i + 1}. `, '####'))
      } else {
        const p = lesson.problems[o.index]
        lines.push(
          ...renderProblem(`${i + 1}. 指す問題`, p, lesson.patterns[o.index]).map((l) =>
            l.startsWith('### ') ? `#${l}` : l,
          ),
        )
      }
    }
  }
  return lines.join('\n')
}

/** 座学のステップ（説明・クイズ）のレポート */
function renderLecture(steps: LectureStep[], prefix = '', heading = '###'): string[] {
  const lines: string[] = []
  let slides = 0
  let quizzes = 0
  for (const step of steps) {
    const d = step.content.diagram
    if (step.type === 'slide') {
      slides++
      lines.push(`${heading} ${prefix}説明${prefix ? '' : slides}: ${step.content.title}`)
      lines.push('')
      lines.push(`- 本文: ${step.content.body}`)
      const { layout, points, chart } = step.content
      if (layout) lines.push(`- 見せ方: ${layout}`)
      if (points) {
        lines.push(`- ポイント: ${points.headline}`)
        for (const i of points.items) lines.push(`  - [${i.icon ?? 'check'}] ${i.title}: ${i.text}`)
      }
      if (chart) {
        lines.push(
          `- 図解: ${chart.title}（${chart.minLabel}〜${chart.maxLabel}、${chart.note ?? 'だいたいの目安'}）`,
        )
        for (const b of chart.bars) lines.push(`  - ${b.label}: ${b.value}`)
      }
    } else {
      quizzes++
      lines.push(`${heading} ${prefix}クイズ${prefix ? '' : quizzes}: ${step.content.question}`)
      lines.push('')
      for (const [i, c] of step.content.choices.entries()) {
        lines.push(`- ${i === step.content.answerIndex ? '◯' : '　'} ${c}`)
      }
      lines.push(`- 解説: ${step.content.explanation}`)
    }
    if (d) {
      const r = d.range
      const range = r ? `筋${r.fileMax}〜${r.fileMin}・段${r.rankMin}〜${r.rankMax}` : '盤全体'
      const marks = [
        ...(d.highlights ?? []).map((h) => `${h.square}(${h.tone})`),
        ...(d.arrows ?? []).map((a) => `${a.from}→${a.to}`),
      ]
      lines.push(
        `- 盤の図: \`${d.sfen}\` ${range}${marks.length > 0 ? ` ／ ${marks.join(' ')}` : ''}`,
      )
    }
    lines.push('')
  }
  return lines
}
