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

import { findKing } from '../../../src/lib/shogi/rules'
import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import { type FactStep, points } from './komaRulesDiagram'
import {
  mateAtamaKinDrop,
  mateAtamaKinMove,
  mateGin,
  mateHaraKin,
  mateHi,
  mateKaku,
  mateKei,
  mateKyoDrop,
} from './mateTemplates'
import { level } from './rule'
import {
  apHayasa,
  apHisshi,
  apMate1,
  apMate1Castle,
  apMate1Piece,
  apShita,
  apTsumero,
  haraGin,
  hashiFu,
  ikkenRyu,
  kinTodome,
  realMate3,
  realMate3Aigoma,
} from './shubanApplied'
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
import { apJigyoku, apUke } from './shubanUkeApplied'
import { mateKinDrop, mateRyu, mateShiriKin, mateUma, withinSet } from './winningPatterns'

/**
 * ヒントのない型（第2章と同じ1手詰めの型 mateTemplates・winningPatterns）には、詰みのヒントを付ける
 * （レビューの指摘: 第6章はヒントが0。答えの駒・マスは言わず、相手の玉だけを光らせる）
 */
const withHint = (p: Pattern): Pattern =>
  p.hint
    ? p
    : {
        ...p,
        hint: (ctx) => {
          const king = findKing(ctx.state.board, 'gote')
          return {
            text: '玉が逃げられるマスを全部数えて、それを全部ふさげる王手をさがすにゃ。',
            ...(king && { squares: [`${9 - king.col}${'abcdefghi'[king.row]}`] }),
          }
        },
      }

// どの問題も、駒1組（飛車2枚・角2枚…）より多い駒を出さない
const easy = (p: Pattern) => level(withinSet(withHint(p)), 1)
const mid = (p: Pattern) => level(withinSet(withHint(p)), 2)
const hard = (p: Pattern) => level(withinSet(withHint(p)), 3)

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps })

const mino = mateCastle('mino')
const fune = mateCastle('fune')
const anyMate3 = mate3('any')
const sute = mate3('sute')
const nige = mate3('nige')
/** 駒の多い3手詰め（難しい） */
const anyMate3Big = mate3('any', { defenders: [2, 3], attackers: [2, 3], hand: [1, 2] })

// ---- 応用・実戦（patterns/shubanApplied.ts・shubanUkeApplied.ts。コースの乱数を進めない） ----
const real3 = realMate3()
const real3Sute = realMate3(['sute'], 'ch6-real-mate3-sute')
const real3Nige = realMate3(['nige'], 'ch6-real-mate3-nige')
const kinTodomeBasic = kinTodome('basic')
const kinTodomeReal = kinTodome('real')
const ikkenBasic = ikkenRyu('basic')
const ikkenAp = ikkenRyu('applied')
const haraBasic = haraGin('basic')
const haraAp = haraGin('applied')
const hashiBasic = hashiFu('basic')
const hashiAp = hashiFu('applied')
const ukeAny = apUke()
const minoAp = apMate1Castle('美濃囲い')
const funeAp = apMate1Castle('舟囲い')
const kinGinAp = apMate1Piece(
  '金・銀',
  ['kin', 'gin'],
  [{ kin: 1 }, { gin: 1 }, { kin: 1, gin: 1 }, { gin: 2 }],
)
const taigomaAp = apMate1Piece(
  '飛車・角・龍・馬',
  ['hi', 'kaku', 'ryu', 'uma'],
  [{ hi: 1 }, { kaku: 1 }, {}, { fu: 1 }],
  ['ryu', 'uma', 'hi', 'kaku', 'to', 'gin', 'kin'],
)
const keiKyoAp = apMate1Piece(
  '桂・香',
  ['kei', 'kyo'],
  [{ kei: 1 }, { kyo: 1 }, { kei: 1, kyo: 1 }, { kei: 1, fu: 1 }],
  ['kei', 'kei', 'kyo', 'to', 'gin', 'kin', 'fu'],
)

/** 応用練習の最初の要点スライド（新しいことは教えないので wrap） */
const appliedIntro = (
  title: string,
  headline: string,
  items: { icon: 'bolt' | 'shield' | 'check' | 'clock' | 'star'; title: string; text: string }[],
): FactStep => ({
  ...points(
    title,
    'ここからは実戦に近い問題にゃ。まぎれの手に気をつけて、相手の応手まで読むにゃ！',
    headline,
    items,
  ),
  role: 'wrap',
})

/** ユニットの種類（sections と同じ順。L = 解説、P = 練習） */
export const SHUBAN_UNITS: UnitKind[] = ['L', 'P', 'L', 'P', 'L', 'P', 'P']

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
          apHayasa,
        ]),
        lesson('玉は下から攻める', [
          ...L.shitaIntro,
          easy(shita),
          mid(shita),
          hard(shita),
          apShita,
          ...L.shitaAfter,
        ]),
        lesson('王手より逃げ道をふさぐ', [
          ...L.outeBakari,
          ...L.tsumeroIntro,
          easy(tsumero),
          mid(tsumero),
          hard(tsumero),
          apTsumero,
        ]),
        lesson('詰めろと必至', [
          ...L.hisshiIntro,
          ...L.hisshiChoice,
          mid(hisshi),
          hard(hisshi),
          apHisshi,
        ]),
        lesson('自玉の安全度を数える', [
          ...L.anzendoIntro,
          ...L.hayaiHou,
          mid(hayasaJigyoku),
          mid(uke),
          hard(uke),
          ukeAny,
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
          minoAp,
          funeAp,
          apMate1,
        ]),
        lesson('練習: 金と銀', [
          mid(mateAtamaKinMove),
          mid(mateHaraKin),
          mid(mateGin),
          mid(mateShiriKin),
          hard(mateKinDrop),
          hard(mateAtamaKinDrop),
          kinGinAp,
          kinGinAp,
          kinGinAp,
        ]),
        lesson('練習: 大駒', [
          mid(mateHi),
          mid(mateRyu),
          mid(mateKaku),
          mid(mateUma),
          hard(mateRyu),
          hard(mateUma),
          taigomaAp,
          taigomaAp,
          taigomaAp,
        ]),
        // レビューの指摘: 「桂と香」なのに美濃・舟の問題（飛車・金で詰む）が入っていた → 桂・香の問題にそろえる
        lesson('練習: 桂と香', [
          mid(mateKei),
          mid(mateKyoDrop),
          mid(mateKei),
          hard(mateKyoDrop),
          hard(mateKei),
          hard(mateKyoDrop),
          keiKyoAp,
          keiKyoAp,
          keiKyoAp,
        ]),
        // レビューの指摘: 「実戦の1手詰め」なのに駒2〜4枚の形が入っていた → 囲いの形と、両方の玉がある実戦の形にそろえる
        lesson('練習: 実戦の1手詰め', [
          mid(mino),
          mid(fune),
          hard(mino),
          hard(fune),
          apMate1,
          apShita,
          apHayasa,
          apMate1,
          minoAp,
        ]),
      ],
    },
    {
      title: '3手詰め入門',
      lessons: [
        lesson('3手詰めとは', [
          ...L.mate3Intro,
          ...L.outeZenbu,
          easy(anyMate3),
          mid(anyMate3),
          real3,
        ]),
        lesson('捨て駒', [
          ...L.suteIntro,
          ...L.suteDokasu,
          mid(sute),
          mid(sute),
          hard(sute),
          real3Sute,
        ]),
        lesson('逃げた玉を詰ます', [...L.nigeIntro, easy(nige), mid(nige), hard(nige), real3Nige]),
        lesson('3手詰めの見つけ方', [
          ...L.mitsukekata,
          mid(anyMate3),
          mid(sute),
          mid(nige),
          hard(anyMate3),
          real3,
        ]),
        lesson('3手詰めのまとめ', [
          ...L.nariOute,
          mid(anyMate3),
          hard(sute),
          hard(nige),
          realMate3Aigoma,
          ...L.tsumeshogiE,
        ]),
      ],
    },
    {
      title: '練習: 3手詰め',
      lessons: [
        lesson('練習: 3手詰め①', [
          easy(anyMate3),
          easy(nige),
          mid(anyMate3),
          mid(sute),
          mid(nige),
          mid(kinTodomeBasic),
          real3,
          real3Nige,
          real3Sute,
        ]),
        lesson('練習: 3手詰め②', [
          mid(sute),
          mid(anyMate3),
          mid(nige),
          mid(kinTodomeBasic),
          hard(anyMate3),
          hard(sute),
          real3Sute,
          realMate3Aigoma,
          real3,
        ]),
        lesson('練習: 3手詰め③', [
          mid(nige),
          mid(sute),
          hard(anyMate3),
          hard(nige),
          hard(anyMate3Big),
          real3Nige,
          kinTodomeReal,
          realMate3Aigoma,
          real3,
        ]),
        lesson('練習: 3手詰め④', [
          mid(anyMate3),
          hard(sute),
          hard(nige),
          hard(anyMate3Big),
          hard(anyMate3Big),
          real3,
          real3Sute,
          kinTodomeReal,
          realMate3Aigoma,
        ]),
        lesson('練習: 3手詰め⑤', [
          hard(anyMate3),
          hard(sute),
          hard(nige),
          hard(anyMate3Big),
          hard(sute),
          real3Nige,
          real3,
          realMate3Aigoma,
          kinTodomeReal,
        ]),
      ],
    },
    {
      // レビューの「足りない概念」: 何手すきの数え方・寄せの手筋（一間竜・腹銀・端玉には端歩）・受けの手筋
      title: '寄せの手筋',
      lessons: [
        lesson('何手すき', [...L.nanteSuki, mid(hayasaJigyoku), mid(uke), apJigyoku]),
        lesson('一間竜', [...L.ikkenRyuIntro, easy(ikkenBasic), mid(ikkenBasic), ikkenAp]),
        lesson('腹銀', [...L.haraGinIntro, easy(haraBasic), mid(haraBasic), haraAp]),
        lesson('端玉には端歩', [...L.hashiFuIntro, easy(hashiBasic), mid(hashiBasic), hashiAp]),
        lesson('受けの手筋', [...L.ukeTesuji, mid(uke), hard(uke), ukeAny]),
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
          apHayasa,
          apShita,
          apJigyoku,
          apHayasa,
        ]),
        // レビューの指摘: 「詰めろをかける」に1手詰め（玉は下から）が入っていた → 詰めろの問題にそろえる
        lesson('練習: 詰めろをかける', [
          mid(tsumero),
          mid(tsumero),
          mid(haraBasic),
          hard(tsumero),
          hard(tsumero),
          apTsumero,
          haraAp,
          hashiAp,
          apTsumero,
        ]),
        lesson('練習: 必至をかける', [
          mid(hisshi),
          mid(tsumeroHisshi),
          mid(hisshi),
          hard(tsumeroHisshi),
          hard(hisshi),
          apHisshi,
          apHisshi,
          apHisshi,
          apHisshi,
        ]),
        lesson('練習: 受けるか攻めるか', [
          mid(uke),
          mid(hayasaJigyoku),
          mid(uke),
          hard(hayasaJigyoku),
          hard(uke),
          ukeAny,
          apJigyoku,
          ukeAny,
          apJigyoku,
        ]),
        lesson('練習: 終盤のまとめ', [
          mid(hayasaKaku),
          mid(tsumero),
          mid(uke),
          hard(hisshi),
          hard(anyMate3),
          hard(hayasaJigyoku),
          apTsumero,
          ukeAny,
          real3,
        ]),
      ],
    },
    {
      title: '応用練習とまとめテスト',
      lessons: [
        lesson('練習（応用）: 寄せの手筋', [
          appliedIntro('寄せの手筋', '王手で追わず、形で寄せる', [
            { icon: 'star', title: '一間竜', text: '龍を玉から1マスあけて置く' },
            { icon: 'check', title: '腹銀・端歩', text: '王手をせずに逃げ道をふさぐ' },
            { icon: 'bolt', title: '金はとどめに', text: '金は最後の詰みに残す' },
          ]),
          ikkenAp,
          haraAp,
          kinTodomeReal,
          hashiAp,
          apTsumero,
          ikkenAp,
          apHisshi,
          real3,
        ]),
        lesson('練習（応用）: 受けと攻めの速さ', [
          appliedIntro('受けと攻めの速さ', 'どちらの玉が先に詰むかを数える', [
            { icon: 'clock', title: '何手すき', text: '自分の玉と相手の玉をくらべる' },
            { icon: 'shield', title: '受けの手筋', text: '早逃げ・取る・打って守る' },
            { icon: 'bolt', title: '速ければ攻める', text: '詰みがあれば受けずに詰ます' },
          ]),
          ukeAny,
          apJigyoku,
          apHayasa,
          ukeAny,
          apTsumero,
          apJigyoku,
          apShita,
          real3Sute,
        ]),
        lesson('第6章のまとめテスト', [
          apHayasa,
          apShita,
          apTsumero,
          apHisshi,
          ukeAny,
          minoAp,
          real3Sute,
          real3Nige,
          realMate3Aigoma,
          kinTodomeReal,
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
  3: {
    headline: '3手詰めは、相手のどの応手にも詰むかを読む',
    items: [
      { icon: 'check', title: '捨て駒', text: '取らせて、玉を呼びこむ', lesson: 0 },
      { icon: 'bolt', title: '追いこみ', text: '逃げた先で詰ませる', lesson: 0 },
      { icon: 'shield', title: '合駒', text: '間に駒を打たれても詰むか', lesson: 1 },
      { icon: 'star', title: '金はとどめに', text: '金は最後の詰みに残す', lesson: 1 },
    ],
  },
  4: {
    headline: '何手すきを数えて、形で寄せる',
    items: [
      { icon: 'clock', title: '何手すき', text: 'あと何手で詰むかを数える', lesson: 0 },
      { icon: 'star', title: '一間竜', text: '龍を玉から1マスあけて置く', lesson: 1 },
      { icon: 'check', title: '腹銀', text: '玉の真横に銀を置いて詰めろ', lesson: 2 },
      { icon: 'bolt', title: '端玉には端歩', text: '端の歩で玉の頭をおさえる', lesson: 3 },
      { icon: 'shield', title: '受けの手筋', text: '早逃げ・取る・打って守る', lesson: 4 },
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
    4: 'おさらい: 寄せの手筋',
  },
  summaries: SHUBAN_SUMMARIES,
})
