/**
 * コース「損をしない」（駒塾 入門 第3章。docs/content-plan/content-plan.md の新15〜19）
 *
 * 章を1つのコース、ユニットをセクション、レッスンをレッスンにする。
 * 5ユニット（解説3・練習2）。解説ユニットは 説明・クイズ・指す問題を混ぜる（座学は patterns/sonWoShinaiLecture.ts）。
 * 練習ユニット（新17・新19）は指す問題だけ。
 *
 * 講師役の意見（docs/content-plan/teacher-feedback.md）から、攻めの手筋（新18）より先に
 * 「駒の損得の数え方（新15）」と「取られない・相手の狙いを見る（新16）」を教える。
 * 指す問題は、駒の損得の浅い読み（material.ts）で正解を決める型を使う:
 *   - 取る: bestCapture・freeCapture・takeBestSafe（第1章の型）、goodTrade（交換で得をする。sonPatterns.ts）
 *   - 守る: defend（逃げる・ひもを付ける・ねらわれた駒を見つける）、takeAttacker（ねらってきた駒を取る）（sonPatterns.ts）
 *   - 手筋: fork・dropFork・naruFork・outeFork（practice.ts）、skewer（winningPatterns.ts）
 *   - 1手詰め②: 飛車・龍・角・馬・桂・香・成って詰ます（mateTemplates.ts・winningPatterns.ts）
 * 各レッスンの指す問題は 易（★）→ 難（★★★）の順。
 * 座学の決まり（lectureRules.ts）: 新しいことの説明の直後にクイズを2〜3問。1レッスンは5〜10ステップ。
 * 解説ユニットの3レッスン目のあとに、おさらい（復習）のレッスンを1つずつ入れる（review.ts の withReviewLessons）。
 * クイズの正解の位置は balanceAnswers でコース全体をならす。
 */

import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import { takeValue } from './basicRules'
import { mateHi, mateKaku, mateKei, mateKyoDrop } from './mateTemplates'
import {
  bestCapture,
  dropFork,
  fork,
  freeCapture,
  naruFork,
  outeFork,
  takeBestSafe,
} from './practice'
import { level } from './rule'
import { defend, goodTrade, takeAttacker } from './sonPatterns'
import * as L from './sonWoShinaiLecture'
import { mateNaru, mateRyu, mateUma, skewer, withinSet } from './winningPatterns'

// どの問題も、駒1組（飛車2枚・角2枚…）より多い駒を出さない
const easy = (p: Pattern) => level(withinSet(p), 1)
const mid = (p: Pattern) => level(withinSet(p), 2)
const hard = (p: Pattern) => level(withinSet(p), 3)

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps })

/** ユニットの種類（sections と同じ順。L = 解説、P = 練習） */
export const SON_WO_SHINAI_UNITS: UnitKind[] = ['L', 'L', 'P', 'L', 'P']

export const sonWoShinaiBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第3章なので order 3（第2章「王手と詰み」の次）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に、その order が空いているか確かめること
  courseOrder: 3,
  courseTitle: '損をしない',
  courseDescription:
    '駒の強さの目安（点数）と損得の数え方（交換・ひも・浮き駒）、相手の狙いを見て駒を取られないように守る方法、飛車・角・桂・持ち駒の1手詰め、両取り・串刺し・王手飛車で駒得する手筋を学ぶ、入門の第3章',
  sections: [
    {
      title: '駒の価値と損得の数え方',
      lessons: [
        lesson('駒の強さの目安', [
          ...L.valueIntro,
          ...L.valueBig,
          easy(takeValue),
          mid(bestCapture('gin')),
        ]),
        lesson('駒得と駒損', [...L.tradeIntro, ...L.tradeMany, mid(bestCapture('kaku'))]),
        lesson('交換（取って、取られる）', [
          ...L.exchangeIntro,
          ...L.exchangeCount,
          mid(goodTrade),
          hard(goodTrade),
        ]),
        lesson('ひもと浮き駒', [
          ...L.himoIntro,
          ...L.ukiChance,
          mid(freeCapture('kin')),
          hard(takeBestSafe),
        ]),
        lesson('損得のまとめ', [
          ...L.sonTokuReview,
          mid(freeCapture('hi')),
          mid(goodTrade),
          hard(takeBestSafe),
        ]),
      ],
    },
    {
      title: '取られない・守る',
      lessons: [
        lesson('相手の狙いを見る', [...L.lookIntro, mid(defend('find')), mid(defend('find'))]),
        lesson('逃げる', [
          ...L.nigeIntro,
          ...L.nigeSafe,
          mid(defend('escape')),
          hard(defend('escape')),
        ]),
        lesson('ひもを付けて守る', [
          ...L.himoGuard,
          ...L.himoWeak,
          mid(defend('himo')),
          hard(defend('himo')),
        ]),
        lesson('ねらってきた駒を取る', [
          ...L.toruIntro,
          ...L.toruCheck,
          mid(takeAttacker),
          hard(takeAttacker),
        ]),
        lesson('守りのまとめ', [
          ...L.mamoriReview,
          mid(defend('find')),
          mid(defend('escape')),
          hard(defend('himo')),
          hard(takeAttacker),
        ]),
      ],
    },
    {
      title: '練習: 1手詰め②',
      lessons: [
        lesson('練習: 飛車で詰ます', [
          mid(mateHi),
          mid(mateHi),
          mid(mateRyu),
          hard(mateHi),
          hard(mateRyu),
          hard(mateHi),
        ]),
        lesson('練習: 角で詰ます', [
          mid(mateKaku),
          mid(mateKaku),
          mid(mateUma),
          hard(mateKaku),
          hard(mateUma),
          hard(mateKaku),
        ]),
        lesson('練習: 桂で詰ます', [
          mid(mateKei),
          mid(mateKei),
          mid(mateKei),
          hard(mateKei),
          hard(mateKei),
          hard(mateKei),
        ]),
        lesson('練習: 持ち駒で詰ます', [
          mid(mateKyoDrop),
          mid(mateHi),
          mid(mateKaku),
          hard(mateKei),
          hard(mateKyoDrop),
          hard(mateKaku),
        ]),
        lesson('練習: 1手詰め②のまとめ', [
          mid(mateRyu),
          mid(mateUma),
          mid(mateKei),
          hard(mateNaru),
          hard(mateHi),
          hard(mateNaru),
        ]),
      ],
    },
    {
      title: '両取り・串刺し・王手飛車',
      lessons: [
        lesson('両取り', [...L.forkIntro, mid(fork('gin')), mid(fork('kin')), hard(fork('kei'))]),
        lesson('打って両取り', [
          ...L.dropForkIntro,
          mid(dropFork('kei')),
          mid(dropFork('gin')),
          hard(dropFork('kin')),
        ]),
        lesson('串刺し', [
          ...L.skewerIntro,
          mid(skewer(false)),
          mid(skewer(false)),
          hard(skewer(true)),
        ]),
        lesson('王手飛車', [
          ...L.outeHishaIntro,
          mid(outeFork('kaku', true)),
          hard(outeFork('kei', false)),
          hard(outeFork('kei', true)),
        ]),
        lesson('手筋のまとめ', [
          ...L.tesujiReview,
          mid(dropFork('gin')),
          hard(skewer(true)),
          hard(outeFork('kaku', true)),
        ]),
      ],
    },
    {
      title: '練習: 駒得と受けの次の一手',
      lessons: [
        lesson('練習: 得な取り方', [
          mid(bestCapture('kin')),
          mid(freeCapture('gin')),
          mid(goodTrade),
          hard(takeBestSafe),
          hard(goodTrade),
          hard(freeCapture('hi')),
        ]),
        lesson('練習: 取られないように', [
          mid(defend('escape')),
          mid(defend('find')),
          mid(takeAttacker),
          hard(defend('himo')),
          hard(defend('escape')),
          hard(defend('find')),
        ]),
        lesson('練習: 両取り', [
          mid(fork('gin')),
          mid(dropFork('kei')),
          mid(fork('kin')),
          hard(dropFork('gin')),
          hard(naruFork),
          hard(fork('kei')),
        ]),
        lesson('練習: 串刺しと王手飛車', [
          mid(skewer(false)),
          mid(outeFork('kaku', true)),
          hard(skewer(true)),
          hard(outeFork('kei', true)),
          hard(outeFork('kei', false)),
          hard(skewer(true)),
        ]),
        lesson('練習: 次の一手のまとめ', [
          mid(takeAttacker),
          mid(defend('himo')),
          mid(dropFork('kin')),
          hard(goodTrade),
          hard(defend('find')),
          hard(outeFork('kaku', true)),
        ]),
      ],
    },
  ],
})

/**
 * ユニットの要点（おさらいの最初のスライド「ここまでのおさらい」に使う）
 * 座学の説明から大事なところを抜き出して、短くまとめたもの。大事な順。lesson はその要点を教えるレッスン（0 始まり）
 */
const SON_WO_SHINAI_SUMMARIES: Record<number, UnitSummary> = {
  0: {
    headline: '取る前に、取られたあとまで数える',
    items: [
      {
        icon: 'star',
        title: '点数の目安',
        text: '目安は飛車10・角8・金6・銀5・桂4・香3・歩1',
        lesson: 0,
      },
      {
        icon: 'check',
        title: '全部たしてくらべる',
        text: '取った駒と取られた駒の点数をくらべる',
        lesson: 1,
      },
      { icon: 'bolt', title: '安い駒で高い駒を', text: '取り返されても、得が残る', lesson: 2 },
      {
        icon: 'shield',
        title: '浮き駒をねらう',
        text: '守られていない駒は、タダで取れる',
        lesson: 3,
      },
    ],
  },
  1: {
    headline: '指す前に、相手の番を考える',
    items: [
      { icon: 'check', title: 'ねらいを見る', text: '相手が次に取りたい駒はどれ？', lesson: 0 },
      { icon: 'bolt', title: '逃げる', text: '逃げる先も、ねらわれていないか見る', lesson: 1 },
      {
        icon: 'shield',
        title: 'ひもを付ける',
        text: '高い駒にねらわれたら、味方で守る',
        lesson: 2,
      },
      { icon: 'star', title: 'ねらってきた駒を取る', text: '浮き駒なら、取って駒得', lesson: 3 },
    ],
  },
  2: {
    headline: '大駒と桂は、遠くや飛びこえて詰ませる',
    items: [
      { icon: 'bolt', title: '飛車と龍', text: 'たて横の長い利きで逃げ道をふさぐ', lesson: 0 },
      { icon: 'star', title: '角と馬', text: '斜めの長い利きで玉をしばる', lesson: 1 },
      { icon: 'shield', title: '桂の王手', text: '駒を飛びこえるので、合駒できない', lesson: 2 },
    ],
  },
  3: {
    headline: '1手で2つの駒をねらう',
    items: [
      { icon: 'bolt', title: '両取り', text: '1つの駒で、2つの駒を同時にねらう', lesson: 0 },
      { icon: 'star', title: '打って両取り', text: '持ち駒なら、好きなマスに打てる', lesson: 1 },
      { icon: 'check', title: '串刺し', text: 'まっすぐ並んだ駒を、前からねらう', lesson: 2 },
      { icon: 'shield', title: '王手飛車', text: '王手をしながら、飛車をねらう', lesson: 3 },
    ],
  },
}

/** コース「損をしない」（おさらいのレッスン入り） */
export const sonWoShinaiCourse: CourseSpec = withReviewLessons(sonWoShinaiBaseCourse, {
  units: SON_WO_SHINAI_UNITS,
  titles: {
    0: 'ここまでのおさらい',
    1: 'おさらい: 駒の損得',
    3: 'おさらい: 守りと1手詰め',
  },
  summaries: SON_WO_SHINAI_SUMMARIES,
})
