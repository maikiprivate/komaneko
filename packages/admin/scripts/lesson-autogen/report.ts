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
      const stars = p.difficulty ? ` ${'★'.repeat(p.difficulty)}` : ''
      lines.push(`### 問${i + 1}: ${p.patternId}${stars}`)
      lines.push('')
      lines.push(`型: ${lesson.patterns[i].description}`)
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
    }
  }
  return lines.join('\n')
}

/** 座学のステップ（説明・クイズ）のレポート */
function renderLecture(steps: LectureStep[]): string[] {
  const lines: string[] = []
  let slides = 0
  let quizzes = 0
  for (const step of steps) {
    const d = step.content.diagram
    if (step.type === 'slide') {
      slides++
      lines.push(`### 説明${slides}: ${step.content.title}`)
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
      lines.push(`### クイズ${quizzes}: ${step.content.question}`)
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
