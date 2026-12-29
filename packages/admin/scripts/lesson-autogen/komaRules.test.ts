/**
 * コース「駒とルール」（駒塾 入門 第1章）の自動生成のテスト
 *
 * 最小コース・囲いのコースと同じ方針で確かめる:
 * - 取り込みスキーマ・管理画面の問題作成スキーマ・合法手の再生・まだ習っていない駒（validateExport）
 * - 管理画面の手順ツリーに読み込めるか（deserializeMoveTree → serializeMoveTree）
 * - 指す問題のアプリの判定（appCheck の checkProblem）: レッスン画面と同じ関数で問題を進め、アプリの盤面で
 *   指せる手をすべて試して、正解になる手が「指示文どおりの手」とちょうど一致するか（2手の問題は3手目も）
 * - 座学: 中身の検査、駒猫の口調、盤の図の「事実」（光ったマス・マスの名前・打てる筋・王手など）を、
 *   生成とは別にアプリ側のルール（app/lib/shogi）で確かめ直す
 * - コースの形: 9ユニット、1ユニット4〜6レッスン、1レッスン5〜8ステップ、練習ユニットは指す問題だけ
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  type BoardDiagram,
  isSquareInRange,
  lessonUsesHearts,
  validateLessonStepContent,
} from '@komaneko/shared'
import { describe, expect, it } from 'vitest'
import { deserializeMoveTree, serializeMoveTree } from '../../src/lib/lesson/moveTreeUtils'
import type { BoardState, PieceType, Position } from '../../src/lib/shogi/types'
import { allUiMoves, checkProblem, playerStates } from './appCheck'
import { appGetDropPositions, appGetPossibleMoves, appIsCheck, appParseSfen } from './appLogic'
import {
  type GeneratedLesson,
  type LessonFullExport,
  generateCourse,
  isLectureStep,
  lessonSteps,
} from './generator'
import { LEARN_ORDER, komaRulesCourse } from './patterns/komaRules'
import type { FactStep, LectureFact } from './patterns/komaRulesDiagram'
import { piecesIn } from './pieces'
import { createRng } from './rng'
import { validateExport } from './validate'

const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const generate = (seed: number) => generateCourse(komaRulesCourse, createRng(seed), EXPORTED_AT)

const cache = new Map<number, ReturnType<typeof generate>>()
const generated = (seed: number) => {
  const hit = cache.get(seed)
  if (hit) return hit
  const g = generate(seed)
  cache.set(seed, g)
  return g
}

const COORD = /[１２３４５６７８９][一二三四五六七八九]|[1-9][a-i]/
/** 「ねこ」と書かない（「駒猫」はよい） */
const NOT_KOMANEKO = /ねこ|ネコ|(?<!駒)猫/

/** ユニット（セクション）の名前と種類（L = 解説、P = 練習） */
const UNITS: [string, 'L' | 'P'][] = [
  ['将棋ってどんなゲーム？', 'L'],
  ['歩・香・桂', 'L'],
  ['金・銀', 'L'],
  ['飛車・角', 'L'],
  ['練習: 駒の動き', 'P'],
  ['取る・打つ（持ち駒）', 'L'],
  ['成る・成らない', 'L'],
  ['反則', 'L'],
  ['練習: ルール', 'P'],
]
const unitIndex = (l: GeneratedLesson) => UNITS.findIndex(([t]) => t === l.sectionTitle)

const checkLessons = (seed: number, lessons: GeneratedLesson[]) =>
  lessons.flatMap((l) =>
    l.problems.flatMap((p, i) => checkProblem(`seed=${seed} ${l.lessonTitle} 問${i + 1}`, p, i)),
  )

const lectureOf = (l: GeneratedLesson) => l.lecture as FactStep[]

// =============================================================================
// 盤の図の「事実」を、アプリ側のルールで確かめる（生成とは別に書いたもの）
// =============================================================================

const ZEN = ['', '１', '２', '３', '４', '５', '６', '７', '８', '９']
const KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九']
const LABEL: Record<string, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛車',
  ou: '玉',
}

/** "5e" → 盤の位置（9筋が col 0、一段目が row 0） */
const pos = (square: string): Position => ({
  row: square.charCodeAt(1) - 'a'.charCodeAt(0),
  col: 9 - Number(square[0]),
})
const name = (square: string) => `${ZEN[Number(square[0])]}${KANJI[pos(square).row + 1]}`
const key = (p: Position) => `${9 - p.col}${String.fromCharCode(97 + p.row)}`
const sorted = (xs: string[]) => [...xs].sort()

function appReach(state: BoardState, square: string): string[] {
  const p = pos(square)
  const piece = state.board[p.row][p.col]
  if (!piece) throw new Error(`${square} に駒がない`)
  return appGetPossibleMoves(state.board, p, piece).map(key)
}

/** 何もない盤に先手の駒を1つ置いたときの動ける先 */
function appReachAlone(type: PieceType, square: string): string[] {
  const state = appParseSfen('9/9/9/9/9/9/9/9/9 b - 1')
  const p = pos(square)
  state.board[p.row][p.col] = { type, owner: 'sente' }
  return appReach(state, square)
}

const tone = (d: BoardDiagram, t: 'strong' | 'soft') =>
  (d.highlights ?? []).filter((h) => h.tone === t).map((h) => h.square)

/** 事実が正しければ空の配列、まちがいがあれば理由 */
function checkFact(step: FactStep, fact: LectureFact): string[] {
  const errors: string[] = []
  const d = step.content.diagram
  const isQuiz = step.type === 'quiz'
  const choices = step.type === 'quiz' ? step.content.choices : []
  const answer = step.type === 'quiz' ? step.content.answerIndex : -1
  const state = d ? appParseSfen(d.sfen) : null
  const need = (cond: boolean, msg: string) => {
    if (!cond) errors.push(msg)
  }

  switch (fact.kind) {
    case 'reach': {
      if (!d || !state) return ['図がない']
      need(
        JSON.stringify(sorted(tone(d, 'strong'))) === JSON.stringify(sorted(fact.from)),
        '濃く光ったマスが、動かす駒のマスでない',
      )
      const want = sorted([...new Set(fact.from.flatMap((sq) => appReach(state, sq)))])
      need(
        JSON.stringify(sorted(tone(d, 'soft'))) === JSON.stringify(want),
        `淡く光ったマスが、駒の動ける先（${want.join(',')}）と同じでない`,
      )
      break
    }
    case 'which-piece': {
      if (!d) return ['図がない']
      need(isQuiz, 'クイズでない')
      need(d.sfen.startsWith('9/9/9/9/9/9/9/9/9 '), '何もない盤でない')
      need(JSON.stringify(tone(d, 'strong')) === JSON.stringify([fact.at]), '濃いマスが at でない')
      const soft = JSON.stringify(sorted(tone(d, 'soft')))
      fact.pieces.forEach((t, i) => {
        need(choices[i] === LABEL[t], `選択肢${i + 1}が ${LABEL[t]} でない`)
        const same = JSON.stringify(sorted(appReachAlone(t, fact.at))) === soft
        need(same === (i === answer), `${LABEL[t]}: 光ったマスとの一致が答えと合わない`)
      })
      break
    }
    case 'square-name': {
      if (!d) return ['図がない']
      const strong = tone(d, 'strong')
      need(strong.length === 1, '濃く光ったマスが1つでない')
      const n = name(strong[0])
      if (step.type === 'quiz') {
        need(choices[answer] === n, `答えが ${n} でない`)
        need(choices.filter((c) => c === n).length === 1, `${n} の選択肢が1つでない`)
      } else {
        need(step.content.body.includes(`「${n}」`), `本文に「${n}」がない`)
      }
      break
    }
    case 'reach-count': {
      if (!state) return ['図がない']
      const n = appReach(state, fact.from).length
      need(fact.counts[answer] === n, `答えが ${n}マス でない`)
      fact.counts.forEach((c, i) => {
        need(choices[i] === `${c}マス`, `選択肢${i + 1}が ${c}マス でない`)
        if (i !== answer) need(c !== n, `選択肢${i + 1}も正しい`)
      })
      break
    }
    case 'drop-files': {
      if (!state) return ['図がない']
      need((state.capturedPieces.sente[fact.piece] ?? 0) > 0, '持ち駒にない')
      const files = new Set(
        appGetDropPositions(state.board, fact.piece, 'sente').map((p: Position) => 9 - p.col),
      )
      fact.files.forEach((f, i) => {
        need(choices[i] === `${ZEN[f]}筋`, `選択肢${i + 1}が ${ZEN[f]}筋 でない`)
        need(files.has(f) === (i === answer), `${ZEN[f]}筋: 打てるかどうかが答えと合わない`)
      })
      break
    }
    case 'can-drop': {
      if (!state) return ['図がない']
      need((state.capturedPieces.sente[fact.piece] ?? 0) > 0, '持ち駒にない')
      const can = appGetDropPositions(state.board, fact.piece, 'sente').some(
        (p: Position) => 9 - p.col === fact.file,
      )
      need(choices[answer].startsWith('打てる') === can, '打てるかどうかが答えと合わない')
      break
    }
    case 'drop-ranks': {
      const empty = appParseSfen('9/9/9/9/9/9/9/9/9 b - 1')
      const ranks = new Set(
        appGetDropPositions(empty.board, fact.piece, 'sente').map((p: Position) => p.row + 1),
      )
      fact.ranks.forEach((r, i) => {
        need(choices[i] === `${KANJI[r]}段目`, `選択肢${i + 1}が ${KANJI[r]}段目 でない`)
        need(!ranks.has(r) === (i === answer), `${KANJI[r]}段目: 打てないかどうかが答えと合わない`)
      })
      break
    }
    case 'check': {
      if (!state) return ['図がない']
      need(appIsCheck(state.board, fact.side) === fact.inCheck, '王手かどうかが図と合わない')
      if (isQuiz) {
        need(
          (choices[answer] === 'されている') === fact.inCheck,
          '「王手されているか」の答えが図と合わない',
        )
      }
      break
    }
    case 'piece-at': {
      if (!state) return ['図がない']
      fact.squares.forEach((sq, i) => {
        need(choices[i] === name(sq), `選択肢${i + 1}が ${name(sq)} でない`)
        const p = state.board[pos(sq).row][pos(sq).col]
        const has = p?.owner === 'sente' && p.type === fact.piece
        need(
          has === (i === answer),
          `${name(sq)}: 自分の${LABEL[fact.piece]}があるかが答えと合わない`,
        )
      })
      break
    }
  }
  return errors
}

// =============================================================================
// テスト
// =============================================================================

describe('コース「駒とルール」（入門 第1章）の自動生成', () => {
  it('同じシードなら同じ結果、違うシードなら違う結果になる', () => {
    expect(JSON.stringify(generate(42).data)).toBe(JSON.stringify(generated(42).data))
    expect(JSON.stringify(generated(42).data)).not.toBe(JSON.stringify(generated(7).data))
  })

  it('コミット済みの出力（seed=42）と、いま生成した結果が一致する', () => {
    const committed = JSON.parse(
      readFileSync(join(__dirname, 'output', 'koma-rules-course.json'), 'utf-8'),
    ) as LessonFullExport
    expect(generated(42).data).toEqual(committed)
  })

  it('コースの形: order 1・draft、9ユニット（練習は新5・新9）、1ユニット4〜6レッスン、1レッスン5〜8ステップ', () => {
    const { data, lessons } = generated(42)
    expect(data.items).toHaveLength(1)
    const course = data.items[0]
    expect(course.title).toBe('駒とルール')
    expect(course.order).toBe(1)
    expect(course.status).toBe('draft')
    expect(course.sections.map((s) => s.title)).toEqual(UNITS.map(([t]) => t))
    for (const section of course.sections) {
      expect(section.lessons.length, section.title).toBeGreaterThanOrEqual(4)
      expect(section.lessons.length, section.title).toBeLessThanOrEqual(6)
      for (const lesson of section.lessons) {
        const label = `${section.title}/${lesson.title}`
        expect(lesson.problems.length, label).toBeGreaterThanOrEqual(5)
        expect(lesson.problems.length, label).toBeLessThanOrEqual(8)
        // order は 1 から連番
        expect(
          lesson.problems.map((p) => p.order),
          label,
        ).toEqual(lesson.problems.map((_, i) => i + 1))
      }
    }
    expect(lessons).toHaveLength(40)
    // 練習ユニットは指す問題だけ。解説ユニットは、どのレッスンにも説明かクイズがある
    for (const l of lessons) {
      const kind = UNITS[unitIndex(l)][1]
      if (kind === 'P') expect(l.lecture, l.lessonTitle).toHaveLength(0)
      else expect(l.lecture.length, l.lessonTitle).toBeGreaterThan(0)
    }
  })

  it('出力の並びが、定義の並び（説明・クイズ・指す問題を混ぜた順）と同じ', () => {
    const { data } = generated(42)
    const exported = data.items[0].sections.flatMap((s) => s.lessons)
    const specs = komaRulesCourse.sections.flatMap((s) => s.lessons)
    for (const [i, spec] of specs.entries()) {
      const types = lessonSteps(spec).map((s) => (isLectureStep(s) ? s.type : 'move'))
      expect(
        exported[i].problems.map((p) => p.type ?? 'move'),
        spec.title,
      ).toEqual(types)
    }
  })

  it('ハート: 指す問題のないレッスンだけハートを使わない（座学だけのレッスンがユニット1・4・8にある）', () => {
    const { data } = generated(42)
    const noHearts: string[] = []
    for (const s of data.items[0].sections) {
      for (const l of s.lessons) {
        const uses = lessonUsesHearts(l.problems)
        expect(uses, l.title).toBe(l.problems.some((p) => (p.type ?? 'move') === 'move'))
        if (!uses) noHearts.push(l.title)
      }
    }
    expect(noHearts).toEqual([
      '将棋ってどんなゲーム？',
      '盤とマスの名前',
      '駒の並べ方',
      '先手と後手',
      '駒の動きのまとめ',
      '反則ってなに？',
      '反則のまとめ',
    ])
  })

  it('難しさ: 各レッスンの指す問題は 易→難 の順', () => {
    for (const l of generated(42).lessons) {
      const ds = l.problems.map((p) => p.difficulty ?? 0)
      expect(
        ds.every((d) => d >= 1 && d <= 3),
        l.lessonTitle,
      ).toBe(true)
      expect([...ds].sort(), l.lessonTitle).toEqual(ds)
    }
  })

  it('まだ習っていない駒を使わない（駒は 玉→歩→香→桂→金→銀→飛車→角 の順。成った駒は「成る・成らない」から）', () => {
    // 生成とは別に、ユニットとレッスンの並びから「その時点で習った駒」を決める
    const learnedAt: Record<string, PieceType> = {
      玉の動き: 'ou',
      歩の動き: 'fu',
      香の動き: 'kyo',
      桂の動き: 'kei',
      前に進む駒のまとめ: 'kei',
      金の動き: 'kin',
      銀の動き: 'gin',
      金と銀のちがい: 'gin',
      金・銀で両取り: 'gin',
      飛車の動き: 'hi',
      角の動き: 'kaku',
      大駒の使い方: 'kaku',
    }
    const promoted: PieceType[] = ['to', 'narikyo', 'narikei', 'narigin', 'uma', 'ryu']
    expect(LEARN_ORDER).toEqual(['ou', 'fu', 'kyo', 'kei', 'kin', 'gin', 'hi', 'kaku'])
    const errors: string[] = []
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons) {
        const u = unitIndex(l)
        const last = learnedAt[l.lessonTitle]
        const allowed = new Set<PieceType>(
          last ? LEARN_ORDER.slice(0, LEARN_ORDER.indexOf(last) + 1) : LEARN_ORDER,
        )
        if (u >= 6) for (const t of promoted) allowed.add(t)
        for (const p of l.problems) {
          for (const s of playerStates(p)) {
            const extra = [...piecesIn(s)].filter((t) => !allowed.has(t))
            if (extra.length > 0) {
              errors.push(`seed=${seed} ${l.lessonTitle} ${p.sfen}: ${extra.join(',')}`)
            }
          }
        }
      }
    }
    expect(errors).toEqual([])
  })

  it('「成る」を習う前（ユニット1〜6）は、どの局面でも成りの選択が出ない', () => {
    for (const seed of [42, 1, 2, 3, 4, 5]) {
      for (const l of generated(seed).lessons) {
        if (unitIndex(l) >= 6) continue
        for (const p of l.problems) {
          for (const s of playerStates(p)) {
            const promotions = allUiMoves(s).filter((m) => m.promote)
            expect(promotions, `${l.lessonTitle} ${p.sfen}`).toHaveLength(0)
          }
        }
      }
    }
  })

  it('打ち歩詰めは第2章で教えるので、このコースには出さない', () => {
    const ids = generated(42).lessons.flatMap((l) => l.problems.map((p) => p.patternId))
    expect(ids.filter((id) => id.startsWith('uchifuzume'))).toEqual([])
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        expect(JSON.stringify(step.content), l.lessonTitle).not.toMatch(/打ち歩詰め/)
      }
    }
  })

  it('指示文・解説は駒猫の口調で、「ねこ」と書かず、指示文に座標を使わない（手ごとの指示文も）', () => {
    for (const seed of [42, 1, 2, 3]) {
      for (const l of generated(seed).lessons) {
        for (const p of l.problems) {
          for (const text of [p.instruction, p.explanation]) {
            expect(text).toMatch(/にゃ/)
            expect(text).not.toMatch(NOT_KOMANEKO)
          }
          expect(p.instruction).not.toMatch(COORD)
          expect(p.playerTurn).toBe('black')
          for (const path of p.moveTree) {
            for (const step of path) {
              if (typeof step === 'string' || !step.instruction) continue
              expect(step.instruction).toMatch(/にゃ/)
              expect(step.instruction).not.toMatch(COORD)
            }
          }
        }
      }
    }
  })

  it('座学のステップ: 中身の検査に通り、選択肢は2〜4個で重ならず、文は駒猫の口調で、「ねこ」と書かない', () => {
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        expect(validateLessonStepContent(step.type, step.content), label).toEqual([])
        const texts =
          step.type === 'slide'
            ? [step.content.body]
            : [step.content.question, step.content.explanation]
        for (const t of texts) {
          expect(t, label).toMatch(/にゃ/)
          expect(t, label).not.toMatch(NOT_KOMANEKO)
        }
        expect(JSON.stringify(step.content), label).not.toMatch(NOT_KOMANEKO)
        if (step.type === 'slide') {
          expect(step.content.body.length, label).toBeLessThanOrEqual(100)
          continue
        }
        const { choices, answerIndex } = step.content
        expect(choices.length, label).toBeGreaterThanOrEqual(2)
        expect(choices.length, label).toBeLessThanOrEqual(4)
        expect(new Set(choices).size, label).toBe(choices.length)
        expect(answerIndex, label).toBeLessThan(choices.length)
        expect(step.content.explanation.length, label).toBeLessThanOrEqual(100)
      }
    }
  })

  it('図のない説明は、見せ方（駒猫が主役・ポイントカード）を選ぶ', () => {
    const used = new Set<string>()
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        if (step.type !== 'slide' || step.content.diagram) continue
        expect(step.content.layout, step.content.title).toBeDefined()
        used.add(step.content.layout as string)
      }
    }
    expect([...used].sort()).toEqual(['character', 'points'])
  })

  it('座学の盤の図: sfen はアプリで読めて、強調・矢印は範囲の中で、矢印は駒のいるマスから引く', () => {
    for (const l of generated(42).lessons) {
      for (const step of l.lecture) {
        const d = step.content.diagram
        if (!d) continue
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        const state = appParseSfen(d.sfen)
        expect(state.turn, label).toBe('sente')
        for (const h of d.highlights ?? []) {
          expect(isSquareInRange(h.square, d.range), label).toBe(true)
        }
        const squares = (d.highlights ?? []).map((h) => h.square)
        expect(new Set(squares).size, `${label}: 同じマスを2回光らせている`).toBe(squares.length)
        for (const a of d.arrows ?? []) {
          const from = pos(a.from)
          expect(state.board[from.row][from.col], `${label}: 矢印の元に駒がない`).not.toBeNull()
          // 矢印は動ける先へ引く
          expect(appReach(state, a.from), `${label}: 矢印の先へ動けない`).toContain(a.to)
        }
      }
    }
  })

  it('座学の「事実」（光ったマス・マスの名前・打てる筋と段・王手・駒の置き場所）がアプリのルールで正しい', () => {
    const errors: string[] = []
    const kinds = new Set<string>()
    let n = 0
    for (const l of generated(42).lessons) {
      for (const step of lectureOf(l)) {
        if (!step.fact) continue
        n++
        kinds.add(step.fact.kind)
        const label = `${l.lessonTitle} ${step.type === 'slide' ? step.content.title : step.content.question}`
        errors.push(...checkFact(step, step.fact).map((e) => `${label}: ${e}`))
      }
    }
    expect(errors).toEqual([])
    expect(n).toBeGreaterThanOrEqual(30)
    expect([...kinds].sort()).toEqual([
      'can-drop',
      'check',
      'drop-files',
      'drop-ranks',
      'piece-at',
      'reach',
      'reach-count',
      'square-name',
      'which-piece',
    ])
  })

  it('事実の確かめ方は、まちがった図やクイズを見落とさない', () => {
    // 光ったマスを1つ減らした図
    const reach = generated(42)
      .lessons.flatMap(lectureOf)
      .find((s) => s.fact?.kind === 'reach' && s.content.diagram)
    if (!reach?.fact || !reach.content.diagram) throw new Error('reach の図がない')
    const broken: FactStep = {
      ...reach,
      content: {
        ...reach.content,
        diagram: {
          ...reach.content.diagram,
          highlights: (reach.content.diagram.highlights ?? []).slice(0, -1),
        },
      },
    } as FactStep
    expect(checkFact(broken, reach.fact)).not.toEqual([])

    // 答えの番号をずらしたクイズ
    for (const kind of ['which-piece', 'drop-files', 'drop-ranks', 'piece-at', 'square-name']) {
      const q = generated(42)
        .lessons.flatMap(lectureOf)
        .find((s) => s.type === 'quiz' && s.fact?.kind === kind)
      if (!q?.fact || q.type !== 'quiz') throw new Error(`${kind} のクイズがない`)
      const wrong = {
        ...q,
        content: {
          ...q.content,
          answerIndex: (q.content.answerIndex + 1) % q.content.choices.length,
        },
      } as FactStep
      expect(checkFact(wrong, q.fact), kind).not.toEqual([])
    }
  })

  it('seed=42: アプリの判定で、指示文どおりの手だけが正解になる（2手の問題は3手目も）', () => {
    expect(checkLessons(42, generated(42).lessons)).toEqual([])
  })

  it('seed 1〜30: 検証・管理画面の読み込み・アプリの判定で壊れた問題が0件', () => {
    const errors: string[] = []
    let problems = 0
    for (let seed = 1; seed <= 30; seed++) {
      const { data, lessons } = generated(seed)
      errors.push(...validateExport(data, komaRulesCourse).map((e) => `seed=${seed}: ${e}`))
      errors.push(...checkLessons(seed, lessons))
      for (const l of lessons) {
        for (const [i, p] of l.problems.entries()) {
          problems++
          const back = serializeMoveTree(deserializeMoveTree(p.moveTree, p.sfen))
          const k = (t: unknown[]) => JSON.stringify(t.map((x) => JSON.stringify(x)).sort())
          if (k(back) !== k(p.moveTree)) {
            errors.push(
              `seed=${seed} ${l.lessonTitle} 問${i + 1}: 管理画面の手順ツリーに読み込むと moveTree が変わる`,
            )
          }
        }
      }
    }
    expect(problems).toBe(30 * 130)
    expect(errors).toEqual([])
  }, 600_000)
})
