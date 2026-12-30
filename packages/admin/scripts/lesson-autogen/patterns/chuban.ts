/**
 * コース「中盤の戦い方」（駒塾 入門 第5章。docs/content-plan/content-plan.md の新25〜26）
 *
 * オーナーの決定（2026-12-30）: 序盤（第4章）→ 中盤 → 終盤（第6章「終盤の勝ち方」）の流れにするため、第4章と第5章の間に新しい章として置く。
 * 具体的な戦法や手筋の前に、中盤の考え方（方針）を盤の問題つきで教える。第4章の「攻めと守りの考え方」と同じやり方
 * （戦法の形は使わず、駒をばらばらに置いた局面で、考え方だけで正解が決まる。patterns/chubanPatterns.ts）。
 *
 * 2ユニット（解説1・練習1）:
 *   - 中盤の考え方（L）: 形勢の見方（4つのものさし）→ 遊び駒を働かせる → 大駒を働かせる → おさらい → 攻めるか守るか → まとめ
 *   - 練習: 中盤の次の一手（P）: 指す問題だけ。この章の型に、第3章・第4章の駒得・数の攻めの型を混ぜる
 * 歩の手筋（叩き・垂れ歩・継ぎ歩）は、講師役の意見（docs/content-plan/teacher-feedback.md「入門には早いもの」）に合わせて中級に残す。
 *
 * 座学の決まり（lectureRules.ts）: 新しいことの説明の直後にクイズを2〜3問。1レッスンは5〜10ステップ。
 * 指す問題のないレッスン（形勢の見方）はハートを使わない（@komaneko/shared の lessonUsesHearts）。
 * 解説ユニットの3レッスン目のあとに、おさらい（復習）のレッスンを1つ入れる（review.ts の withReviewLessons）。
 * クイズの正解の位置は balanceAnswers でコース全体をならす。
 */

import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import * as C from './chubanLecture'
import { activateIdle, openLine, semeka } from './chubanPatterns'
import { addAttacker, addDefender, kazuCapture, pawnBreak, safePromote } from './kangaePatterns'
import { level } from './rule'
import { goodTrade, takeAttacker } from './sonPatterns'

const easy = (p: Pattern) => level(p, 1)
const mid = (p: Pattern) => level(p, 2)
const hard = (p: Pattern) => level(p, 3)

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps })

const mamoru = semeka('mamoru')
const semeru = semeka('semeru')

/** ユニットの種類（sections と同じ順。L = 解説、P = 練習） */
export const CHUBAN_UNITS: UnitKind[] = ['L', 'P']

export const chubanBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第5章なので order 5（第4章「序盤と作戦」の次、第6章「終盤の勝ち方」の前）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に、その order が空いているか確かめること（空いていなければ、取り込む JSON の order を変える）
  courseOrder: 5,
  courseTitle: '中盤の戦い方',
  courseDescription:
    '形勢の見方（駒の損得・玉の堅さ・駒の働き・手番）、遊び駒と大駒を働かせること、相手の狙いを見て攻めるか守るかを決めることを学ぶ、入門の第5章',
  sections: [
    {
      title: '中盤の考え方',
      lessons: [
        lesson('形勢の見方', [...C.chubanIntro, ...C.keiseiMonosashi, ...C.gyokuNoKatasa]),
        lesson('遊び駒を働かせる', [
          ...C.komaNoHataraki,
          ...C.asobiWoNakusu,
          easy(activateIdle),
          mid(activateIdle),
          hard(activateIdle),
        ]),
        lesson('大駒を働かせる', [
          ...C.michiWoTosu,
          ...C.nariWoNerau,
          easy(openLine),
          mid(openLine),
          hard(safePromote),
        ]),
        lesson('攻めるか守るか', [
          ...C.neraiWoMiru,
          ...C.misekake,
          easy(mamoru),
          mid(semeru),
          hard(mamoru),
        ]),
        lesson('中盤の考え方のまとめ', [
          ...C.chubanMatome,
          mid(activateIdle),
          mid(openLine),
          hard(semeru),
          hard(mamoru),
        ]),
      ],
    },
    {
      title: '練習: 中盤の次の一手',
      lessons: [
        lesson('練習: 遊び駒を働かせる', [
          mid(activateIdle),
          mid(activateIdle),
          mid(openLine),
          hard(activateIdle),
          hard(openLine),
        ]),
        lesson('練習: 大駒を働かせる', [
          mid(openLine),
          mid(safePromote),
          hard(openLine),
          hard(safePromote),
          hard(safePromote),
        ]),
        lesson('練習: 攻めるか守るか', [
          mid(mamoru),
          mid(semeru),
          hard(mamoru),
          hard(semeru),
          hard(mamoru),
          hard(semeru),
        ]),
        lesson('練習: 数の攻めと駒得', [
          mid(kazuCapture),
          mid(addAttacker),
          mid(takeAttacker),
          hard(goodTrade),
          hard(pawnBreak),
        ]),
        lesson('練習: 中盤の次の一手のまとめ', [
          mid(activateIdle),
          mid(openLine),
          mid(semeru),
          hard(mamoru),
          hard(safePromote),
          hard(addDefender),
        ]),
      ],
    },
  ],
})

/**
 * ユニットの要点（おさらいの最初のスライド「ここまでのおさらい」に使う）
 * 座学の説明から大事なところを抜き出して、短くまとめたもの。大事な順。lesson はその要点を教えるレッスン（0 始まり）
 */
const CHUBAN_SUMMARIES: Record<number, UnitSummary> = {
  0: {
    headline: '形勢を見て、遊び駒と大駒を働かせる',
    items: [
      { icon: 'check', title: '形勢のものさし', text: '駒の損得・玉の堅さ・働き・手番', lesson: 0 },
      { icon: 'bolt', title: '遊び駒', text: '戦いから遠い駒を、戦いに近づける', lesson: 1 },
      { icon: 'star', title: '大駒の筋', text: 'ふさいでいる駒をどかして筋を通す', lesson: 2 },
      { icon: 'shield', title: '玉の堅さ', text: '玉のまわりの金銀が多いほど堅い', lesson: 0 },
      { icon: 'clock', title: '狙いを見る', text: '本物なら守り、見せかけなら攻める', lesson: 3 },
    ],
  },
}

/** コース「中盤の戦い方」（おさらいのレッスン入り） */
export const chubanCourse: CourseSpec = withReviewLessons(chubanBaseCourse, {
  units: CHUBAN_UNITS,
  titles: { 0: 'ここまでのおさらい' },
  summaries: CHUBAN_SUMMARIES,
})
