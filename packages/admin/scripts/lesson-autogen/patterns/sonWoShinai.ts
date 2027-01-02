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
 *
 * 少し難しく・数を多く（docs/plans/lesson-volume-up.md。第2章と同じやり方）:
 * - 応用・実戦の問題（patterns/sonApplied.ts・sonMate.ts。Pattern.level が applied / real）を足す。いままでの問題（基本）は変えない
 *   （応用・実戦はコースの乱数を進めない。generator.ts の generateCourse）。正解は駒の損得の読みで1つに決め、
 *   やねうら王でも、正解がほかのどの手より150点以上よく、正解で負けにならない局面だけを使う（content-audit/yaneuraou/son.ts）
 * - 解説レッスン（まとめを除く）の最後の指す問題のあとに、応用を1問
 * - 練習ユニットのレッスンは 6問 → 9問（応用2・実戦1を足す。1手詰め②の実戦は囲いの3手詰め）
 * - 新しい解説ユニット「取り合いを読む」（成った駒の点数・取る順番・利きの数・合駒）と
 *   「いろいろな両取りと受け」（割り打ちの銀・十字飛車・王手◯◯・両取りをかけられたら）。座学は sonWoShinaiLecture2.ts。
 *   指す問題は応用・実戦だけ（基本の問題を足すと、コースの乱数がずれて、いままでの問題が変わるため）
 * - 新しいユニット「応用練習とまとめテスト」: 応用練習3つ（要点スライド1枚＋盤の問題8問。応用4・実戦4）と、
 *   章末テスト「第3章のまとめテスト」（盤の問題10問。ハートを使う。詰みは2問まで、受けは3問）
 * - おさらい（ハートを使わない）は、解説ユニットの3レッスン目のあと（review.ts の withReviewLessons）
 * - 指示文は答えを言わない（「いちばん得になる手」「相手のねらいを防ぐ、いちばんよい手」など）
 */

import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import { takeValue } from './basicRules'
import { type FactStep, points } from './komaRulesDiagram'
import { mateHi, mateKaku, mateKei, mateKyoDrop } from './mateTemplates'
import { realMate } from './outeTsumiApplied'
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
import {
  apAigoma,
  apCount,
  apDefend,
  apFork,
  apForkDefense,
  apFree,
  apJuji,
  apOrder,
  apOute,
  apTrade,
  apWariuchi,
} from './sonApplied'
import { apMateDropSon, apMateHiSon, apMateKakuSon, apMateKeiSon } from './sonMate'
import { defend, goodTrade, takeAttacker } from './sonPatterns'
import * as L from './sonWoShinaiLecture'
import * as L2 from './sonWoShinaiLecture2'
import { mateNaru, mateRyu, mateUma, skewer, withinSet } from './winningPatterns'

// どの問題も、駒1組（飛車2枚・角2枚…）より多い駒を出さない
const easy = (p: Pattern) => level(withinSet(p), 1)
const mid = (p: Pattern) => level(withinSet(p), 2)
const hard = (p: Pattern) => level(withinSet(p), 3)

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps })

/**
 * 練習のレッスンでは、解説と同じ型でも、指示文に駒や手筋の名前を書かない（答えを言わない）。
 * 取る・両取り・串刺し・王手飛車は「いちばん得になる手」、守る型は「ねらいを防ぐ手」と聞く
 */
const GAIN_ASK = 'いちばん得になる手を指すにゃ！取ったあとに、取り返されるかも数えるにゃ。'
const DEFEND_ASK = '相手のねらいを防ぐ、いちばんよい手を指すにゃ！'
const ask =
  (text: string) =>
  (p: Pattern): Pattern => ({ ...p, instruction: () => text })
const gainAsk = ask(GAIN_ASK)
const defendAsk = ask(DEFEND_ASK)

// 応用・実戦の問題（型は1回だけ作る。同じ型の問題は、コースの中で局面が重ならない）
const A = {
  free: apFree('applied'),
  trade: apTrade('applied'),
  order: apOrder('applied'),
  count: apCount('applied'),
  defend: apDefend('applied'),
  aigoma: apAigoma('applied'),
  fork: apFork('applied'),
  wariuchi: apWariuchi('applied'),
  juji: apJuji('applied'),
  oute: apOute('applied'),
  forkDefense: apForkDefense('applied'),
}
const R = {
  free: apFree('real'),
  trade: apTrade('real'),
  order: apOrder('real'),
  count: apCount('real'),
  defend: apDefend('real'),
  aigoma: apAigoma('real'),
  fork: apFork('real'),
  wariuchi: apWariuchi('real'),
  juji: apJuji('real'),
  oute: apOute('real'),
  forkDefense: apForkDefense('real'),
}

/** 応用練習の最初の要点スライド（新しいことは教えないので wrap） */
const appliedIntro = (
  title: string,
  headline: string,
  items: { icon: 'bolt' | 'shield' | 'check' | 'clock' | 'star'; title: string; text: string }[],
): FactStep => ({
  ...points(
    title,
    'ここからは少しむずかしい問題にゃ。玉のある盤で、まぎれの手に気をつけて、よく読むにゃ！',
    headline,
    items,
  ),
  role: 'wrap',
})

/** ユニットの種類（sections と同じ順。L = 解説、P = 練習） */
export const SON_WO_SHINAI_UNITS: UnitKind[] = ['L', 'L', 'P', 'L', 'L', 'L', 'P', 'P']

export const sonWoShinaiBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第3章なので order 3（第2章「王手と詰み」の次）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に、その order が空いているか確かめること
  courseOrder: 3,
  courseTitle: '損をしない',
  courseDescription:
    '駒の強さの目安（点数）と損得の数え方（交換・ひも・浮き駒・成った駒）、相手の狙いを見て駒を取られないように守る方法（逃げる・ひも・取る・合駒）、飛車・角・桂・持ち駒の1手詰め、取る順番と利きの数、両取り・串刺し・王手飛車・割り打ちの銀・十字飛車で駒得する手筋と両取りの受け方を学ぶ、入門の第3章',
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
        lesson('駒得と駒損', [...L.tradeIntro, ...L.tradeMany, mid(bestCapture('kaku')), A.free]),
        lesson('交換（取って、取られる）', [
          ...L.exchangeIntro,
          ...L.exchangeCount,
          mid(goodTrade),
          hard(goodTrade),
          A.trade,
        ]),
        lesson('ひもと浮き駒', [
          ...L.himoIntro,
          ...L.ukiChance,
          mid(freeCapture('kin')),
          hard(takeBestSafe),
          R.free,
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
        lesson('相手の狙いを見る', [
          ...L.lookIntro,
          mid(defend('find')),
          mid(defend('find')),
          A.defend,
        ]),
        lesson('逃げる', [
          ...L.nigeIntro,
          ...L.nigeSafe,
          mid(defend('escape')),
          hard(defend('escape')),
          A.defend,
        ]),
        lesson('ひもを付けて守る', [
          ...L.himoGuard,
          ...L.himoWeak,
          mid(defend('himo')),
          hard(defend('himo')),
          A.defend,
        ]),
        lesson('ねらってきた駒を取る', [
          ...L.toruIntro,
          ...L.toruCheck,
          mid(takeAttacker),
          hard(takeAttacker),
          R.defend,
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
          apMateHiSon,
          apMateHiSon,
          realMate,
        ]),
        lesson('練習: 角で詰ます', [
          mid(mateKaku),
          mid(mateKaku),
          mid(mateUma),
          hard(mateKaku),
          hard(mateUma),
          hard(mateKaku),
          apMateKakuSon,
          apMateKakuSon,
          realMate,
        ]),
        lesson('練習: 桂で詰ます', [
          mid(mateKei),
          mid(mateKei),
          mid(mateKei),
          hard(mateKei),
          hard(mateKei),
          hard(mateKei),
          apMateKeiSon,
          apMateKeiSon,
          realMate,
        ]),
        lesson('練習: 持ち駒も使って詰ます', [
          mid(mateKyoDrop),
          mid(mateHi),
          mid(mateKaku),
          hard(mateKei),
          hard(mateKyoDrop),
          hard(mateKaku),
          apMateDropSon,
          apMateDropSon,
          realMate,
        ]),
        lesson('練習: 1手詰め②のまとめ', [
          mid(mateRyu),
          mid(mateUma),
          mid(mateKei),
          hard(mateNaru),
          hard(mateHi),
          hard(mateNaru),
          apMateHiSon,
          apMateKakuSon,
          realMate,
        ]),
      ],
    },
    {
      title: '取り合いを読む',
      lessons: [
        lesson('成った駒の数え方', [...L2.nariValue, A.trade, R.trade]),
        lesson('取る順番', [...L2.toruJunban, A.order, R.order]),
        lesson('利きの数をくらべる', [...L2.kikiKazu, A.count, R.count]),
        lesson('合駒で受ける', [...L2.aigomaUke, A.aigoma, R.aigoma]),
        lesson('取り合いのまとめ', [...L2.toriaiReview, A.order, A.count, R.aigoma]),
      ],
    },
    {
      title: '両取り・串刺し・王手飛車',
      lessons: [
        lesson('両取り', [
          ...L.forkIntro,
          mid(fork('gin')),
          mid(fork('kin')),
          hard(fork('kei')),
          A.fork,
        ]),
        lesson('打って両取り', [
          ...L.dropForkIntro,
          mid(dropFork('kei')),
          mid(dropFork('gin')),
          hard(dropFork('kin')),
          R.fork,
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
          A.oute,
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
      title: 'いろいろな両取りと受け',
      lessons: [
        lesson('割り打ちの銀', [...L2.wariuchi, A.wariuchi, R.wariuchi]),
        lesson('十字飛車', [...L2.jujiHisha, A.juji, R.juji]),
        lesson('王手をしながらねらう', [...L2.outeNaninani, A.oute, R.oute]),
        lesson('両取りをかけられたら', [...L2.ryotoriUke, A.forkDefense, R.forkDefense]),
        lesson('両取りのまとめ', [...L2.ryotoriReview, A.wariuchi, A.juji, R.forkDefense]),
      ],
    },
    {
      title: '練習: 駒得と受けの次の一手',
      lessons: [
        lesson('練習: 得な取り方', [
          gainAsk(mid(bestCapture('kin'))),
          gainAsk(mid(freeCapture('gin'))),
          gainAsk(mid(goodTrade)),
          gainAsk(hard(takeBestSafe)),
          gainAsk(hard(goodTrade)),
          gainAsk(hard(freeCapture('hi'))),
          A.free,
          A.trade,
          R.trade,
        ]),
        lesson('練習: 取られないように', [
          defendAsk(mid(defend('escape'))),
          defendAsk(mid(defend('find'))),
          defendAsk(mid(takeAttacker)),
          defendAsk(hard(defend('himo'))),
          defendAsk(hard(defend('escape'))),
          defendAsk(hard(defend('find'))),
          A.defend,
          A.aigoma,
          R.defend,
        ]),
        lesson('練習: 両取り', [
          gainAsk(mid(fork('gin'))),
          gainAsk(mid(dropFork('kei'))),
          gainAsk(mid(fork('kin'))),
          gainAsk(hard(dropFork('gin'))),
          gainAsk(hard(naruFork)),
          gainAsk(hard(fork('kei'))),
          A.fork,
          A.wariuchi,
          R.fork,
        ]),
        lesson('練習: 串刺しと王手飛車', [
          gainAsk(mid(skewer(false))),
          gainAsk(mid(outeFork('kaku', true))),
          gainAsk(hard(skewer(true))),
          gainAsk(hard(outeFork('kei', true))),
          gainAsk(hard(outeFork('kei', false))),
          gainAsk(hard(skewer(true))),
          A.oute,
          A.juji,
          R.oute,
        ]),
        lesson('練習: 次の一手のまとめ', [
          defendAsk(mid(takeAttacker)),
          defendAsk(mid(defend('himo'))),
          gainAsk(mid(dropFork('kin'))),
          gainAsk(hard(goodTrade)),
          defendAsk(hard(defend('find'))),
          gainAsk(hard(outeFork('kaku', true))),
          A.order,
          A.count,
          R.count,
        ]),
      ],
    },
    {
      title: '応用練習とまとめテスト',
      lessons: [
        lesson('練習（応用）: 損得を読む', [
          appliedIntro('損得を読む', '取る前に、取り合いを最後まで数える', [
            { icon: 'star', title: 'タダの駒をさがす', text: 'ひもの付いていない駒はないか' },
            { icon: 'check', title: '安い駒で取る', text: '取り返されても、得が残るか数える' },
            { icon: 'bolt', title: '利きの数', text: '自分の利きが多ければ、最後に取れる' },
          ]),
          A.free,
          R.free,
          A.trade,
          R.trade,
          A.order,
          R.order,
          A.count,
          R.count,
        ]),
        lesson('練習（応用）: 受けを選ぶ', [
          appliedIntro('受けを選ぶ', '逃げる・ひも・取る・合駒を全部くらべる', [
            { icon: 'check', title: '相手のねらい', text: '相手の番なら、何を取られる？' },
            { icon: 'shield', title: '守り方は4つ', text: '逃げる・ひもを付ける・取る・合駒' },
            {
              icon: 'bolt',
              title: '両取りされたら',
              text: 'かけてきた駒を取る。だめなら高い方を助ける',
            },
          ]),
          A.defend,
          R.defend,
          A.aigoma,
          R.aigoma,
          A.forkDefense,
          R.forkDefense,
          A.defend,
          R.defend,
        ]),
        lesson('練習（応用）: 手筋を見つける', [
          appliedIntro('手筋を見つける', '1手で2つねらえるマスをさがす', [
            { icon: 'bolt', title: '両取り', text: '取られないマスから、2つの駒をねらう' },
            { icon: 'star', title: '割り打ち・十字飛車', text: '銀の斜めうしろ、飛車のたて横' },
            { icon: 'check', title: '王手◯◯', text: '王手をしながら、ほかの駒もねらう' },
          ]),
          A.fork,
          R.fork,
          A.wariuchi,
          R.wariuchi,
          A.juji,
          R.juji,
          A.oute,
          R.oute,
        ]),
        lesson('第3章のまとめテスト', [
          A.trade,
          R.order,
          A.count,
          R.defend,
          A.aigoma,
          R.forkDefense,
          A.fork,
          R.juji,
          apMateDropSon,
          realMate,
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
    headline: '取り合いは、最後まで数える',
    items: [
      { icon: 'star', title: '成った駒', text: '取られたら、元の駒の点数で数える', lesson: 0 },
      { icon: 'check', title: '安い駒から取る', text: '先に取った駒は取り返される', lesson: 1 },
      { icon: 'bolt', title: '利きの数', text: '自分の利きが多ければ、最後に取れる', lesson: 2 },
      { icon: 'shield', title: '合駒', text: '遠くからの利きは、間に駒を入れて止める', lesson: 3 },
    ],
  },
  4: {
    headline: '1手で2つの駒をねらう',
    items: [
      { icon: 'bolt', title: '両取り', text: '1つの駒で、2つの駒を同時にねらう', lesson: 0 },
      { icon: 'star', title: '打って両取り', text: '持ち駒なら、好きなマスに打てる', lesson: 1 },
      { icon: 'check', title: '串刺し', text: 'まっすぐ並んだ駒を、前からねらう', lesson: 2 },
      { icon: 'shield', title: '王手飛車', text: '王手をしながら、飛車をねらう', lesson: 3 },
    ],
  },
  5: {
    headline: '駒の利きを全部使って、両取りをかける・受ける',
    items: [
      {
        icon: 'bolt',
        title: '割り打ちの銀',
        text: '斜めうしろの利きで、並んだ駒をねらう',
        lesson: 0,
      },
      { icon: 'star', title: '十字飛車', text: 'たてと横の利きで、2つの駒をねらう', lesson: 1 },
      { icon: 'check', title: '王手◯◯', text: '王手をしながら、ほかの駒もねらう', lesson: 2 },
      {
        icon: 'shield',
        title: '両取りを受ける',
        text: 'かけてきた駒を取る。だめなら高い方を逃がす',
        lesson: 3,
      },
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
    4: 'おさらい: 取り合いと合駒',
    5: 'おさらい: 両取り・串刺し・王手飛車',
  },
  summaries: SON_WO_SHINAI_SUMMARIES,
})
