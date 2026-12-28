/**
 * 応用コース「勝ち方の基本」（最小コース「駒の動かし方」の次に学ぶコース）
 *
 * 王手のかわし方 → 1手詰め（金・龍と馬）→ 駒得の手筋（串刺し・王手飛車・叩きの歩）→ 成りの使いどころ、の順に6レッスン・30問。
 * 各レッスンの中は 易（★）→ 難（★★★）の順。最小コースで習った型（outeEscape など）を1問目に復習として置き、
 * そのあとに新しい型（patterns/winningPatterns.ts）を並べる。
 * 盤面も正解もここには書かず、型を並べるだけ。並びと狙いは docs/designs/lesson-autogen.md の一覧を参照。
 */

import type { CourseSpec, Pattern } from '../generator'
import { outeAigoma, outeCapture, outeEscape } from './basicRules'
import { mateAtamaKinDrop, mateFromMate3, mateHaraKin, mateKei } from './mateTemplates'
import { naruFork, outeFork } from './practice'
import { level } from './rule'
import {
  mateKinDrop,
  mateNaru,
  mateRyu,
  mateShiriKin,
  mateUma,
  narazuFork,
  outeEscapeOne,
  skewer,
  tatakiFu,
  withinSet,
} from './winningPatterns'

// どの問題も、駒1組（飛車2枚・角2枚…）より多い駒を出さない
const easy = (p: Pattern) => level(withinSet(p), 1)
const mid = (p: Pattern) => level(withinSet(p), 2)
const hard = (p: Pattern) => level(withinSet(p), 3)

export const winningCourse: CourseSpec = {
  // 最小コース（order 1）の次。取り込みは order で重複判定するので、取り込む前に order 2 の中身を確かめること
  courseOrder: 2,
  courseTitle: '勝ち方の基本',
  courseDescription:
    '王手のかわし方、金や龍・馬での1手詰め、串刺し・王手飛車・叩きの歩で駒得する手筋、成る・成らずの使いどころを学ぶ応用コース',
  sections: [
    {
      title: '王手と詰み',
      lessons: [
        {
          title: '王手のかわし方',
          patterns: [
            easy(outeEscape),
            mid(outeCapture),
            mid(outeAigoma),
            hard(outeEscapeOne),
            hard(outeEscapeOne),
          ],
        },
        {
          title: '金で詰ます（頭金・腹金・尻金）',
          patterns: [
            easy(mateAtamaKinDrop),
            mid(mateHaraKin),
            mid(mateShiriKin),
            hard(mateKinDrop),
            hard(mateKinDrop),
          ],
        },
        {
          title: '龍・馬・桂で詰ます',
          patterns: [mid(mateRyu), mid(mateUma), mid(mateKei), hard(mateRyu), hard(mateFromMate3)],
        },
      ],
    },
    {
      title: '駒得の手筋',
      lessons: [
        {
          title: '串刺しと王手飛車',
          patterns: [
            mid(skewer(false)),
            mid(skewer(false)),
            hard(skewer(true)),
            hard(skewer(true)),
            hard(outeFork('kaku', true)),
          ],
        },
        {
          title: '叩きの歩',
          patterns: [
            mid(tatakiFu(['gin', 'kin'])),
            mid(tatakiFu(['gin', 'kin'])),
            hard(tatakiFu(['kaku', 'hi'])),
            hard(tatakiFu(['kaku', 'hi'])),
          ],
        },
      ],
    },
    {
      title: '成りの使いどころ',
      lessons: [
        {
          title: '成る・成らず',
          patterns: [
            mid(naruFork),
            mid(mateNaru),
            hard(narazuFork('kei')),
            hard(narazuFork('gin')),
            hard(mateNaru),
            hard(narazuFork('kei')),
          ],
        },
      ],
    },
  ],
}
