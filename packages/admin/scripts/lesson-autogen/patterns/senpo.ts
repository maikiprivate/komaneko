/**
 * コース「戦法」（駒塾 入門 第7章。docs/content-plan/content-plan.md の新32〜35）
 *
 * 章を1つのコース、ユニットをセクション、レッスンをレッスンにする。
 * 4ユニット（解説3・練習1）。解説ユニットは座学（戦法の考え方・狙い・手順。patterns/senpoLecture.ts）を中心に、
 * 説明・クイズ・指す問題を混ぜる。練習ユニット（新35）は指す問題だけ。
 *
 * オーナーの方針:
 *   - 戦法は深く追わず、戦い方・方針・狙いが分かることを優先する。指す手は定跡どおりの手順（patterns/senpoPatterns.ts）
 *   - 第4章の「攻めと守りの考え方」（新22）を前提にし、戦法ごとに「どこがうすいか」「どの駒を足して数で勝つか」
 *     「どの歩で突破口を作るか」「玉をどこに囲うか」を新22の言葉で説明して、「数の攻めにゃ」のように一言ずつ振り返る
 *   - 具体的な手順の前に、その戦法の考え方と狙いを、盤の問題つきで教える
 *   - 練習ユニットの「各戦法の開始局面から CPU 対局」は、今のアプリにその機能がないので作らない（問題だけ）
 * 講師役の意見（docs/content-plan/teacher-feedback.md）から:
 *   - 四間飛車: 角道を止めて守り、相手が攻めてきたら大駒をさばく。美濃囲いは片美濃から高美濃まで続けて教える。
 *     美濃の弱点は端と玉の頭。棒銀の受け方（▲７八銀・▲６七銀）とさばきは、入門の次の段の新しいコース「急戦と受け」へ移す
 *     （オーナーの決定 2026-12-31、案B。座学は senpoLecture.ts の shikenUke・shikenSabaki に残してある）
 *   - 中飛車: 先手中飛車（５筋の位を取る）。ゴキゲン中飛車は名前だけ。銀を５筋に出して中央から戦う。角交換の心得。囲いは美濃
 *   - 居飛車で振り飛車と戦う: 舟囲い＋棒銀の急戦（銀の進め方は第4章の棒銀と同じ ▲３八銀 ▲２七銀 ▲２六銀）。居飛車穴熊は紹介だけ。飛車先の２筋から相手の角の頭をねらい、美濃の端も攻める。舟囲いは少ない手数で組めるので早く攻める
 * 各レッスンの指す問題は 易（★）→ 難（★★★）の順。
 * 座学の決まり（lectureRules.ts）: 新しいことの説明の直後にクイズを2〜3問。1レッスンは5〜10ステップ。
 * 指す問題のないレッスンはハートを使わない（@komaneko/shared の lessonUsesHearts。この章では、おさらいだけ）。
 * 解説ユニットの3レッスン目のあとに、おさらい（復習）のレッスンを1つずつ入れる（review.ts の withReviewLessons）。
 * クイズの正解の位置は balanceAnswers でコース全体をならす。
 */

import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import { level } from './rule'
import { type SenpoIdea, ideaOf, senpoApplied } from './senpoApplied'
import type { SenpoBankEntry } from './senpoBank'
import * as L from './senpoLecture'
import * as L2 from './senpoLecture2'
import { type Senpo, senpoStep } from './senpoPatterns'

const easy = (p: Pattern) => level(p, 1)
const mid = (p: Pattern) => level(p, 2)
const hard = (p: Pattern) => level(p, 3)

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps })

/**
 * 応用・実戦の問題（局面集 senpoBank.json から。patterns/senpoApplied.ts）。
 * senpo を省くと3つの戦法のどれでも。ideas を渡すと、その考え方の手の局面をなるべく選ぶ（足りなければ、その戦法のほかの局面）
 */
const bankPattern =
  (level: 'applied' | 'real') =>
  (senpo?: Senpo, ideas?: SenpoIdea[]): Pattern =>
    senpoApplied({
      id: `senpo-${level}-${senpo ?? 'any'}${ideas ? `-${ideas.join('+')}` : ''}`,
      level,
      filter: (e: SenpoBankEntry) => !senpo || e.senpo === senpo,
      ...(ideas && { prefer: (e: SenpoBankEntry) => ideas.includes(ideaOf(e)) }),
    })
const ap = bankPattern('applied')
const rl = bankPattern('real')

const shiken = (step: number) => senpoStep('shiken', step)
const naka = (step: number) => senpoStep('naka', step)
const kyusen = (step: number) => senpoStep('kyusen', step)

/** ユニットの種類（sections と同じ順。L = 解説、P = 練習） */
export const SENPO_UNITS: UnitKind[] = ['L', 'L', 'L', 'P', 'L', 'P']

export const senpoBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第7章なので order 7（第6章「終盤の勝ち方」の次）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に、その order が空いているか確かめること（空いていなければ、取り込む JSON の order を変える）
  courseOrder: 7,
  courseTitle: '戦法',
  courseDescription:
    '四間飛車（角道を止めて美濃囲い、来たらさばく）、中飛車（５筋の位を取って、まん中から戦う）、居飛車で振り飛車と戦う方法（舟囲い＋棒銀の急戦）の狙いと手順を学ぶ、入門の第7章',
  sections: [
    {
      title: '四間飛車',
      lessons: [
        lesson('四間飛車ってなに？', [
          ...L.shikenIntro,
          ...L.shikenKakudome,
          easy(shiken(1)),
          mid(shiken(2)),
        ]),
        lesson('８筋を守って玉を囲う', [
          ...L.shikenKaku,
          ...L.shikenGyoku,
          mid(shiken(3)),
          mid(shiken(4)),
          mid(shiken(5)),
        ]),
        lesson('片美濃から本美濃へ', [
          ...L.shikenKataMino,
          ...L.shikenHonMino,
          mid(shiken(6)),
          mid(shiken(7)),
          hard(shiken(8)),
        ]),
        lesson('高美濃と美濃の弱点', [
          ...L.shikenTakaMino,
          ...L.minoWeak,
          mid(shiken(9)),
          hard(shiken(10)),
        ]),
        // 「棒銀を受けて、さばく」（L.shikenUke・L.shikenSabaki）は、入門の次の段の新しいコースへ移す（案B）
        lesson('四間飛車のまとめ', [
          ...L.shikenMatome,
          ...L.shikenReview,
          mid(shiken(2)),
          hard(shiken(3)),
          hard(shiken(8)),
          hard(shiken(10)),
          ap('shiken'),
          rl('shiken'),
        ]),
      ],
    },
    {
      title: '中飛車',
      lessons: [
        lesson('中飛車ってなに？', [...L.nakaIntro, ...L.nakaFu, easy(naka(1)), mid(naka(2))]),
        lesson('５筋の位を取る', [
          ...L.nakaKurai,
          ...L.nakaKuraiMamoru,
          mid(naka(3)),
          mid(naka(4)),
          hard(naka(4)),
        ]),
        lesson('中飛車の美濃囲い', [
          ...L.nakaGyoku,
          ...L.nakaKataMino,
          mid(naka(5)),
          mid(naka(7)),
          hard(naka(8)),
        ]),
        lesson('銀を５筋に出す', [
          ...L.nakaGin,
          ...L.nakaSeme,
          mid(naka(9)),
          mid(naka(10)),
          hard(naka(10)),
        ]),
        lesson('角交換と中飛車のまとめ', [
          ...L.kakuKokan,
          ...L.nakaReview,
          mid(naka(3)),
          mid(naka(6)),
          hard(naka(4)),
          hard(naka(9)),
          ap('naka'),
          rl('naka'),
        ]),
      ],
    },
    {
      title: '居飛車で振り飛車と戦う',
      lessons: [
        lesson('振り飛車と戦う方針', [
          ...L.kyusenIntro,
          ...L.kyusenFu,
          easy(kyusen(1)),
          mid(kyusen(2)),
        ]),
        lesson('舟囲いを組む', [
          ...L.kyusenGyoku,
          ...L.kyusenFune,
          mid(kyusen(3)),
          mid(kyusen(4)),
          hard(kyusen(6)),
        ]),
        lesson('棒銀で角の頭をねらう', [
          ...L.kyusenNijo,
          ...L.kyusenBogin,
          mid(kyusen(7)),
          mid(kyusen(8)),
          hard(kyusen(9)),
        ]),
        lesson('美濃囲いのうすい所', [
          ...L.kyusenMino,
          ...L.kyusenHashi,
          mid(kyusen(3)),
          hard(kyusen(6)),
          hard(kyusen(7)),
          ap('kyusen'),
        ]),
        lesson('振り飛車と戦うまとめ', [
          ...L.kyusenKazu,
          ...L.anagumaIntro,
          ...L.kyusenReview,
          ...L.senpoFarewell,
          mid(kyusen(8)),
          hard(kyusen(9)),
        ]),
      ],
    },
    {
      title: '練習: 戦法の狙い',
      lessons: [
        lesson('練習: 四間飛車', [
          mid(shiken(1)),
          mid(shiken(2)),
          mid(shiken(3)),
          hard(shiken(5)),
          hard(shiken(7)),
          hard(shiken(9)),
          ap('shiken'),
          rl('shiken'),
          rl('shiken'),
        ]),
        lesson('練習: 中飛車', [
          mid(naka(1)),
          mid(naka(3)),
          mid(naka(4)),
          hard(naka(6)),
          hard(naka(8)),
          hard(naka(10)),
          ap('naka'),
          rl('naka'),
          rl('naka'),
        ]),
        lesson('練習: 居飛車の急戦', [
          mid(kyusen(1)),
          mid(kyusen(2)),
          mid(kyusen(5)),
          hard(kyusen(7)),
          hard(kyusen(8)),
          hard(kyusen(9)),
          ap('kyusen'),
          rl('kyusen'),
          rl('kyusen'),
        ]),
        lesson('練習: 戦法の囲い', [
          mid(shiken(4)),
          mid(shiken(6)),
          mid(naka(7)),
          hard(shiken(8)),
          hard(kyusen(6)),
          hard(shiken(10)),
          ap('shiken'),
          ap('naka'),
          rl('kyusen'),
        ]),
        lesson('練習: 戦法のまとめ', [
          mid(shiken(2)),
          mid(naka(3)),
          mid(kyusen(7)),
          hard(naka(9)),
          hard(shiken(10)),
          hard(kyusen(5)),
          ap('naka'),
          rl('shiken'),
          rl('kyusen'),
        ]),
      ],
    },
    {
      // レビューで足りないと言われた、仕掛け・さばき・相手が違う手を指したとき（patterns/senpoLecture2.ts）
      title: '仕掛けと相手への応じ方',
      lessons: [
        lesson('四間飛車のさばき', [
          ...L2.shikakeSabaki,
          ap('shiken', ['sabaki']),
          rl('shiken', ['sabaki']),
        ]),
        lesson('中飛車の５筋の歩交換', [
          ...L2.shikakeGoFu,
          ap('naka', ['fu-koukan', 'shikake']),
          rl('naka', ['fu-koukan', 'shikake']),
        ]),
        lesson('棒銀の仕掛け', [
          ...L2.shikakeBogin,
          ap('kyusen', ['fu-koukan', 'shikake']),
          ap('kyusen'),
          rl('kyusen'),
        ]),
        lesson('相手が違う手を指したら', [
          ...L2.shikakeOuji,
          ap('shiken', ['toru', 'other']),
          ap('naka', ['toru', 'other']),
          rl(undefined, ['toru', 'other']),
        ]),
        lesson('仕掛けのまとめ', [
          ...L2.shikakeMatome,
          ap('shiken'),
          ap('naka'),
          rl('kyusen'),
          rl(),
        ]),
      ],
    },
    {
      title: '応用練習とまとめテスト',
      lessons: [
        lesson('練習（応用）: 四間飛車', [
          ...L2.appliedShikenPoint,
          ...[ap, rl, ap, rl, ap, rl, ap, rl].map((f) => f('shiken')),
        ]),
        lesson('練習（応用）: 中飛車', [
          ...L2.appliedNakaPoint,
          ...[ap, rl, ap, rl, ap, rl, ap, rl].map((f) => f('naka')),
        ]),
        lesson('練習（応用）: 居飛車の急戦', [
          ...L2.appliedKyusenPoint,
          ...[ap, rl, ap, rl, ap, rl, ap, rl].map((f) => f('kyusen')),
        ]),
        // 章末テスト（ハートを使う）。応用6・実戦に近い4。戦法の順に出す
        lesson('第7章のまとめテスト', [
          ap('shiken'),
          ap('shiken'),
          rl('shiken'),
          ap('naka'),
          ap('naka'),
          rl('naka'),
          ap('kyusen'),
          ap('kyusen'),
          rl('kyusen'),
          rl(),
        ]),
      ],
    },
  ],
})

/**
 * ユニットの要点（おさらいの最初のスライド「ここまでのおさらい」に使う）
 * 座学の説明から大事なところを抜き出して、短くまとめたもの。大事な順。lesson はその要点を教えるレッスン（0 始まり）
 */
const SENPO_SUMMARIES: Record<number, UnitSummary> = {
  0: {
    headline: '角道を止めて守り、玉は右の美濃囲い',
    items: [
      { icon: 'bolt', title: '四間飛車', text: '６六歩で角道を止め、飛車を６筋へ', lesson: 0 },
      { icon: 'shield', title: '守りを足す', text: '８筋をねらわれたら７七角で守る', lesson: 1 },
      { icon: 'check', title: '美濃囲い', text: '片美濃 → 本美濃 → 高美濃と固める', lesson: 2 },
      {
        icon: 'star',
        title: 'さばく',
        text: '相手が攻めてきたら、大駒を働かせて反撃する',
        lesson: 4,
      },
    ],
  },
  1: {
    headline: '５筋の位を取って、まん中から戦う',
    items: [
      { icon: 'bolt', title: '中飛車', text: '飛車をまん中の５筋へ振る', lesson: 0 },
      { icon: 'star', title: '５筋の位', text: '５五歩で位を取り、飛車と角で守る', lesson: 1 },
      {
        icon: 'shield',
        title: '片美濃囲い',
        text: '玉は右へ。飛車が５八なので片美濃が多い',
        lesson: 2,
      },
      { icon: 'check', title: '数の攻め', text: '銀を５筋に出して、攻めの数を足す', lesson: 3 },
    ],
  },
  2: {
    headline: '相手の角の頭を、舟囲いで早く攻める',
    items: [
      { icon: 'check', title: 'うすい所', text: '飛車先の２筋から角の頭をねらう', lesson: 0 },
      { icon: 'shield', title: '舟囲い', text: '玉７八・金６九・金５八。早く組める', lesson: 1 },
      { icon: 'bolt', title: '棒銀', text: '銀を２七・２六と出して、角の頭をねらう', lesson: 2 },
      { icon: 'clock', title: '美濃の弱点', text: '端と玉の頭がうすい', lesson: 3 },
    ],
  },
  3: {
    headline: '戦法の狙いを、手順の中で思い出す',
    items: [
      { icon: 'check', title: '四間飛車', text: '角道を止め、美濃囲いに組む', lesson: 0 },
      { icon: 'star', title: '中飛車', text: '５筋の位を取って、銀を５筋へ', lesson: 1 },
      { icon: 'bolt', title: '急戦', text: '舟囲いを組んで、棒銀で攻める', lesson: 2 },
    ],
  },
  4: {
    headline: '組んだら、仕掛けて大駒を働かせる',
    items: [
      { icon: 'bolt', title: 'さばき', text: '６五歩で角道を開けて、角を働かせる', lesson: 0 },
      { icon: 'star', title: '歩の交換', text: '５四歩とぶつけて、飛車で取り返す', lesson: 1 },
      { icon: 'check', title: '棒銀の仕掛け', text: '２四歩・３五歩・１五歩で攻める', lesson: 2 },
      { icon: 'shield', title: '違う手には', text: '相手のねらいと、すきを確かめる', lesson: 3 },
    ],
  },
}

/** コース「戦法」（おさらいのレッスン入り） */
export const senpoCourse: CourseSpec = withReviewLessons(senpoBaseCourse, {
  units: SENPO_UNITS,
  titles: {
    0: 'ここまでのおさらい',
    1: 'おさらい: 四間飛車と中飛車',
    2: 'おさらい: 中飛車と急戦',
    4: 'おさらい: 仕掛け',
  },
  summaries: SENPO_SUMMARIES,
})
