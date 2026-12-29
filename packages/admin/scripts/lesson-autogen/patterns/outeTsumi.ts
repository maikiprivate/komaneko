/**
 * コース「王手と詰み」（駒塾 入門 第2章。docs/content-plan/content-plan.md の新10〜14）
 *
 * 章を1つのコース、ユニットをセクション、レッスンをレッスンにする。
 * 5ユニット（解説4・練習1）。解説ユニットは 説明・クイズ・指す問題を混ぜる（座学は patterns/outeTsumiLecture.ts）。
 * 練習ユニット（新12）は指す問題だけ（1手詰めの 金・銀・頭金）。
 *
 * 指す問題は「勝ち方の基本」と同じ型（王手のかわし方・1手詰め）と、第1章の型（王手をかける・打ち歩詰め）を使う。
 * 1手詰めの正解は、合法手を全部指して詰む手を全部集めたもの（手で書かない）。合法手には打ち歩詰めの手が入らない。
 * 第1章で、駒の動き・取る・打つ・成る・反則は習った前提。手筋や囲いは使わない。
 * 各レッスンの指す問題は 易（★）→ 難（★★★）の順。
 */

import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import {
  outeAigoma,
  outeCapture,
  outeEscape,
  outeGive,
  uchifuzume,
  uchifuzumeMate,
} from './basicRules'
import {
  mateAtamaKinDrop,
  mateAtamaKinMove,
  mateFromMate3,
  mateGin,
  mateHaraKin,
} from './mateTemplates'
import * as L from './outeTsumiLecture'
import { kifuMove } from './outeTsumiPatterns'
import { level } from './rule'
import { mateKinDrop, mateShiriKin, outeEscapeOne, withinSet } from './winningPatterns'

// どの問題も、駒1組（飛車2枚・角2枚…）より多い駒を出さない
const easy = (p: Pattern) => level(withinSet(p), 1)
const mid = (p: Pattern) => level(withinSet(p), 2)
const hard = (p: Pattern) => level(withinSet(p), 3)

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps })

export const outeTsumiCourse: CourseSpec = {
  // 入門の第2章なので order 2（第1章「駒とルール」の次）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に、その order が空いているか確かめること
  courseOrder: 2,
  courseTitle: '王手と詰み',
  courseDescription:
    '王手と3つのかわし方（逃げる・取る・合駒）、詰みとは何か、頭金・腹金・尻金・銀の1手詰め、打ち歩詰め・千日手・投了などの勝負の決まり方、棋譜の読み方と対局の流れを学ぶ、入門の第2章',
  sections: [
    {
      title: '王手と3つのかわし方',
      lessons: [
        lesson('王手をかける', [
          ...L.outeLecture,
          easy(outeGive),
          ...L.outeAfter,
          mid(outeGive),
          ...L.outeThreeWays,
        ]),
        lesson('逃げる', [
          ...L.nigeLecture,
          easy(outeEscape),
          L.nigeQuiz,
          mid(outeEscape),
          ...L.nigeAfter,
          hard(outeEscapeOne),
        ]),
        lesson('取る', [
          ...L.toruLecture,
          mid(outeCapture),
          L.toruQuiz,
          mid(outeCapture),
          ...L.toruAfter,
        ]),
        lesson('合駒', [
          ...L.aigomaLecture,
          easy(outeAigoma),
          L.aigomaQuiz,
          ...L.aigomaKei,
          mid(outeAigoma),
          L.aigomaKindsQuiz,
        ]),
        lesson('かわし方のまとめ', [
          ...L.outeReview,
          mid(outeCapture),
          L.outeReviewQuiz,
          mid(outeAigoma),
          hard(outeEscapeOne),
        ]),
      ],
    },
    {
      title: '詰みとは・1手詰め',
      lessons: [
        lesson('詰みとは', [...L.tsumiLecture, easy(mateAtamaKinDrop), ...L.tsumiAfter]),
        lesson('頭金', [
          ...L.atamaKinLecture,
          easy(mateAtamaKinDrop),
          L.atamaKinQuiz,
          mid(mateAtamaKinDrop),
          ...L.atamaKinAfter,
          mid(mateAtamaKinMove),
        ]),
        lesson('腹金・尻金', [
          ...L.haraKinLecture,
          mid(mateHaraKin),
          ...L.shiriKinLecture,
          mid(mateShiriKin),
          L.kinShapeQuiz,
          hard(mateKinDrop),
        ]),
        lesson('銀で詰ます', [
          ...L.ginLecture,
          mid(mateGin),
          L.ginQuiz,
          mid(mateGin),
          ...L.ginAfter,
          hard(mateGin),
        ]),
        lesson('詰みを見つけるコツ', [
          ...L.tsumiTips,
          mid(mateAtamaKinMove),
          mid(mateHaraKin),
          hard(mateKinDrop),
          ...L.tsumiTipsAfter,
        ]),
      ],
    },
    {
      title: '練習: 1手詰め①',
      lessons: [
        lesson('練習: 頭金', [
          easy(mateAtamaKinDrop),
          easy(mateAtamaKinDrop),
          mid(mateAtamaKinMove),
          mid(mateAtamaKinMove),
          hard(mateKinDrop),
          hard(mateKinDrop),
        ]),
        lesson('練習: 腹金・尻金', [
          mid(mateHaraKin),
          mid(mateHaraKin),
          mid(mateShiriKin),
          mid(mateShiriKin),
          hard(mateKinDrop),
          hard(mateKinDrop),
        ]),
        lesson('練習: 銀', [
          mid(mateGin),
          mid(mateGin),
          mid(mateGin),
          hard(mateGin),
          hard(mateGin),
          hard(mateGin),
        ]),
        lesson('練習: 金と銀', [
          mid(mateAtamaKinDrop),
          mid(mateHaraKin),
          mid(mateGin),
          mid(mateShiriKin),
          hard(mateGin),
          hard(mateKinDrop),
        ]),
        lesson('練習: 1手詰めのまとめ', [
          mid(mateAtamaKinMove),
          mid(mateHaraKin),
          mid(mateGin),
          hard(mateShiriKin),
          hard(mateKinDrop),
          hard(mateFromMate3),
        ]),
      ],
    },
    {
      title: '勝負の決まり方',
      lessons: [
        lesson('打ち歩詰め', [
          ...L.uchifuLecture,
          mid(uchifuzume),
          ...L.tsukiFuLecture,
          mid(uchifuzumeMate),
        ]),
        lesson('千日手', L.sennichite),
        lesson('入玉と持将棋', L.jishogi),
        lesson('投了と「負けました」', L.touryo),
        lesson('勝負の決まり方のまとめ', [
          ...L.rulesReview,
          mid(uchifuzume),
          mid(uchifuzumeMate),
          ...L.rulesReviewAfter,
        ]),
      ],
    },
    {
      title: 'はじめての一局',
      lessons: [
        lesson('対局の流れ', L.flow),
        lesson('棋譜の読み方', L.kifuLecture),
        lesson('棋譜どおりに指す', [
          ...L.kifuPlayLecture,
          easy(kifuMove),
          mid(kifuMove),
          L.kifuPlayQuiz,
          mid(kifuMove),
          hard(kifuMove),
        ]),
        lesson('対局の心得', L.manners),
        lesson('駒猫と対局してみよう', L.firstGame),
      ],
    },
  ],
}
