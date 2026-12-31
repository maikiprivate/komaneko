/**
 * コース「終盤の勝ち方」（駒塾 入門 第6章。docs/content-plan/content-plan.md の新27〜31）
 *
 * 章を1つのコース、ユニットをセクション、レッスンをレッスンにする。
 * 5ユニット（解説2・練習3）:
 *   - 寄せの考え方（L）: 駒得より速さ → 玉は下から攻める → 王手より逃げ道をふさぐ（詰めろ）→ おさらい → 詰めろと必至 → 自玉の安全度
 *   - 練習: 1手詰め③（実戦の形）（P）: 囲い（美濃・舟）の弱点、金銀・大駒・桂香の1手詰め
 *   - 3手詰め入門（L）: 3手詰めとは → 捨て駒 → 逃げた玉を詰ます → おさらい → 見つけ方 → まとめ
 *   - 練習: 3手詰め（P）
 *   - 練習: 終盤の次の一手（P）: 速さ・詰めろ・必至・受け
 *
 * オーナーの方針: 具体的な手筋より先に、寄せの考え方（駒得より速さ・挟み撃ち・逃げ道をふさぐ・詰めろと必至・自玉の安全度）を
 * 盤の問題つきで教える（第4章の「攻めと守りの考え方」と同じやり方）。計画書の「囲いの弱点」は、練習の1手詰め③で扱う。
 * 盤の問題は駒を置いただけの局面（patterns/shubanPatterns.ts）。正解は合法手を全部指して読んで決め、
 * テストでアプリ側のルールで決め直す（appCheck.ts）。詰み・必至・3手詰めは、相手のどの応手も確かめる。
 *
 * 座学の決まり（lectureRules.ts）: 新しいことの説明の直後にクイズを2〜3問。1レッスンは5〜10ステップ。
 * 解説ユニットの3レッスン目のあとに、おさらい（復習）のレッスンを1つずつ入れる（review.ts の withReviewLessons）。
 * クイズの正解の位置は balanceAnswers でコース全体をならす。
 */

import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import {
  mateAtamaKinDrop,
  mateAtamaKinMove,
  mateFromMate3,
  mateGin,
  mateHaraKin,
  mateHi,
  mateKaku,
  mateKei,
  mateKyoDrop,
} from './mateTemplates'
import { level } from './rule'
import * as L from './shubanLecture'
import {
  hayasaHi,
  hayasaJigyoku,
  hayasaKaku,
  hisshi,
  mate3,
  mateCastle,
  shita,
  tsumero,
  tsumeroHisshi,
  uke,
} from './shubanPatterns'
import { mateKinDrop, mateRyu, mateShiriKin, mateUma, withinSet } from './winningPatterns'

// どの問題も、駒1組（飛車2枚・角2枚…）より多い駒を出さない
const easy = (p: Pattern) => level(withinSet(p), 1)
const mid = (p: Pattern) => level(withinSet(p), 2)
const hard = (p: Pattern) => level(withinSet(p), 3)

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps })

const mino = mateCastle('mino')
const fune = mateCastle('fune')
const anyMate3 = mate3('any')
const sute = mate3('sute')
const nige = mate3('nige')
/** 駒の多い3手詰め（難しい） */
const anyMate3Big = mate3('any', { defenders: [2, 3], attackers: [2, 3], hand: [1, 2] })

/** ユニットの種類（sections と同じ順。L = 解説、P = 練習） */
export const SHUBAN_UNITS: UnitKind[] = ['L', 'P', 'L', 'P', 'P']

export const shubanBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第6章なので order 6（第5章「中盤の戦い方」の次）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に、その order が空いているか確かめること（空いていなければ、取り込む JSON の order を変える）
  courseOrder: 6,
  courseTitle: '終盤の勝ち方',
  courseDescription:
    '寄せの考え方（駒得より速さ・玉は下から攻める・王手より逃げ道をふさぐ・詰めろと必至・自玉の安全度）、囲いの弱点と実戦の形の1手詰め、3手詰め（捨て駒・逃げた玉を詰ます）を学ぶ、入門の第6章',
  sections: [
    {
      title: '寄せの考え方',
      lessons: [
        lesson('終盤は速さ', [
          ...L.hayasaIntro,
          ...L.hayasaMate,
          easy(hayasaHi),
          mid(hayasaKaku),
          hard(hayasaHi),
        ]),
        lesson('玉は下から攻める', [
          ...L.shitaIntro,
          easy(shita),
          mid(shita),
          hard(shita),
          ...L.shitaAfter,
        ]),
        lesson('王手より逃げ道をふさぐ', [
          ...L.outeBakari,
          ...L.tsumeroIntro,
          easy(tsumero),
          mid(tsumero),
          hard(tsumero),
        ]),
        lesson('詰めろと必至', [...L.hisshiIntro, ...L.hisshiChoice, mid(hisshi), hard(hisshi)]),
        lesson('自玉の安全度を数える', [
          ...L.anzendoIntro,
          ...L.hayaiHou,
          mid(hayasaJigyoku),
          mid(uke),
          hard(uke),
        ]),
      ],
    },
    {
      title: '練習: 1手詰め③（実戦の形）',
      lessons: [
        lesson('練習: 囲いの弱点', [
          easy(mino),
          easy(fune),
          mid(mino),
          mid(fune),
          hard(mino),
          hard(fune),
        ]),
        lesson('練習: 金と銀', [
          mid(mateAtamaKinMove),
          mid(mateHaraKin),
          mid(mateGin),
          mid(mateShiriKin),
          hard(mateKinDrop),
          hard(mateAtamaKinDrop),
        ]),
        lesson('練習: 大駒', [
          mid(mateHi),
          mid(mateRyu),
          mid(mateKaku),
          mid(mateUma),
          hard(mateRyu),
          hard(mateUma),
        ]),
        lesson('練習: 桂と香', [
          mid(mateKei),
          mid(mateKyoDrop),
          mid(mateKei),
          hard(mateKyoDrop),
          hard(mino),
          hard(fune),
        ]),
        lesson('練習: 実戦の1手詰め', [
          mid(mateFromMate3),
          mid(mino),
          mid(fune),
          hard(mateFromMate3),
          hard(mateFromMate3),
          hard(mateRyu),
        ]),
      ],
    },
    {
      title: '3手詰め入門',
      lessons: [
        lesson('3手詰めとは', [...L.mate3Intro, ...L.outeZenbu, easy(anyMate3), mid(anyMate3)]),
        lesson('捨て駒', [...L.suteIntro, ...L.suteDokasu, mid(sute), mid(sute), hard(sute)]),
        lesson('逃げた玉を詰ます', [...L.nigeIntro, easy(nige), mid(nige), hard(nige)]),
        lesson('3手詰めの見つけ方', [
          ...L.mitsukekata,
          mid(anyMate3),
          mid(sute),
          mid(nige),
          hard(anyMate3),
        ]),
        lesson('3手詰めのまとめ', [
          ...L.nariOute,
          mid(anyMate3),
          hard(sute),
          hard(nige),
          ...L.tsumeshogiE,
        ]),
      ],
    },
    {
      title: '練習: 3手詰め',
      lessons: [
        lesson('練習: 3手詰め①', [easy(anyMate3), easy(nige), mid(anyMate3), mid(sute), mid(nige)]),
        lesson('練習: 3手詰め②', [mid(sute), mid(anyMate3), mid(nige), hard(anyMate3), hard(sute)]),
        lesson('練習: 3手詰め③', [
          mid(nige),
          mid(sute),
          hard(anyMate3),
          hard(nige),
          hard(anyMate3Big),
        ]),
        lesson('練習: 3手詰め④', [
          mid(anyMate3),
          hard(sute),
          hard(nige),
          hard(anyMate3Big),
          hard(anyMate3Big),
        ]),
        lesson('練習: 3手詰め⑤', [
          hard(anyMate3),
          hard(sute),
          hard(nige),
          hard(anyMate3Big),
          hard(sute),
        ]),
      ],
    },
    {
      title: '練習: 終盤の次の一手',
      lessons: [
        lesson('練習: 速さの勝負', [
          mid(hayasaHi),
          mid(shita),
          mid(hayasaKaku),
          hard(shita),
          hard(hayasaKaku),
        ]),
        lesson('練習: 詰めろをかける', [
          mid(tsumero),
          mid(tsumero),
          mid(shita),
          hard(tsumero),
          hard(tsumero),
        ]),
        lesson('練習: 必至をかける', [
          mid(hisshi),
          mid(tsumeroHisshi),
          mid(hisshi),
          hard(tsumeroHisshi),
          hard(hisshi),
        ]),
        lesson('練習: 受けるか攻めるか', [
          mid(uke),
          mid(hayasaJigyoku),
          mid(uke),
          hard(hayasaJigyoku),
          hard(uke),
        ]),
        lesson('練習: 終盤のまとめ', [
          mid(hayasaKaku),
          mid(tsumero),
          mid(uke),
          hard(hisshi),
          hard(anyMate3),
          hard(hayasaJigyoku),
        ]),
      ],
    },
  ],
})

/**
 * ユニットの要点（おさらいの最初のスライド「ここまでのおさらい」に使う）
 * 座学の説明から大事なところを抜き出して、短くまとめたもの。大事な順。lesson はその要点を教えるレッスン（0 始まり）
 */
const SHUBAN_SUMMARIES: Record<number, UnitSummary> = {
  0: {
    headline: '駒得より速さ。逃げ道をふさいで、先に詰ます',
    items: [
      {
        icon: 'bolt',
        title: '駒得より速さ',
        text: '詰みがあれば、駒を取るより先に詰ます',
        lesson: 0,
      },
      {
        icon: 'check',
        title: '玉は下から',
        text: '横やうしろから攻めて、挟み撃ちにする',
        lesson: 1,
      },
      { icon: 'star', title: '詰めろ', text: '王手で追わず、逃げ道をふさぐ', lesson: 2 },
      { icon: 'shield', title: '必至', text: 'どう受けても次に詰む形', lesson: 3 },
      { icon: 'clock', title: '自玉の安全度', text: '自分の玉が先に詰まないか数える', lesson: 4 },
    ],
  },
  1: {
    headline: '囲いの弱いところに、駒を打って詰ます',
    items: [
      { icon: 'shield', title: '囲いの弱点', text: '美濃は玉の頭と端、舟は上がうすい', lesson: 0 },
      { icon: 'check', title: '金と銀', text: '頭金・腹金・尻金・銀の形', lesson: 1 },
      { icon: 'bolt', title: '大駒', text: '龍と馬は、成ると強い', lesson: 2 },
      { icon: 'star', title: '桂と香', text: '桂は飛び越え、香はまっすぐ遠くから', lesson: 3 },
    ],
  },
  2: {
    headline: '王手を全部さがして、相手の応手を全部読む',
    items: [
      { icon: 'check', title: '3手詰め', text: '王手 → 応手 → 詰み', lesson: 0 },
      { icon: 'star', title: '捨て駒', text: 'わざと取らせて、詰む形にする', lesson: 1 },
      { icon: 'bolt', title: '逃げた先を読む', text: '玉が逃げるマスを全部考える', lesson: 2 },
      { icon: 'shield', title: '見つけ方', text: '逃げ道をふさぐ王手をえらぶ', lesson: 3 },
    ],
  },
}

/** コース「終盤の勝ち方」（おさらいのレッスン入り） */
export const shubanCourse: CourseSpec = withReviewLessons(shubanBaseCourse, {
  units: SHUBAN_UNITS,
  titles: {
    0: 'ここまでのおさらい',
    2: 'おさらい: 1手詰めと3手詰め',
  },
  summaries: SHUBAN_SUMMARIES,
})
