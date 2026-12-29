/**
 * コース「駒とルール」（駒塾 入門 第1章。docs/content-plan/content-plan.md の新1〜9）
 *
 * 章を1つのコース、ユニットをセクション、レッスンをレッスンにする。
 * 9ユニット（解説7・練習2）。解説ユニットは 説明・クイズ・指す問題を混ぜる（座学は patterns/komaRulesLecture.ts）。
 * 練習ユニット（新5・新9）は指す問題だけ。
 *
 * 指す問題は、最小コース「駒の動かし方」（patterns/minimum.ts）の型を並べ直して使う。
 * 駒は 玉 → 歩 → 香 → 桂 → 金 → 銀 → 飛車 → 角 の順に習う（まだ習っていない駒は盤に出さない）。
 * 成った駒は「成る・成らない」のユニットから。打ち歩詰めは第2章に回すので、ここでは出さない。
 * 座学は「説明1つ → クイズ2〜3問」のまとまり（lectureRules.ts）。指す問題はまとまりの後に置く。
 * 各レッスンの指す問題は 易（★）→ 難（★★★）の順。「どこへ動かしても正解」の問題は、そのレッスンの最初の指す問題だけ。
 *
 * 解説ユニットの3レッスン目のあとに、おさらい（復習）のレッスンを1つずつ入れる（review.ts の withReviewLessons）。
 * 練習ユニットには入れない。おさらいはハートを使わない。
 */

import type { PieceType } from '../../../src/lib/shogi/types'
import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import {
  ikidokoro,
  ikidokoroKyo,
  naruFu,
  naruGinNarazu,
  naruHi,
  naruTo,
  nifuAll,
  nifuTarget,
  outeCapture,
  outeEscape,
  outeGive,
  takeSafe,
  takeToHand,
  takeValue,
  utsuFree,
  utsuFu,
  utsuKei,
} from './basicRules'
import * as L from './komaRulesLecture'
import {
  fuCapture,
  fuFree,
  fuSafe,
  ginBack,
  ginCapture,
  ginFree,
  hiBack,
  hiBlocked,
  hiFree,
  hiSide,
  kakuBack,
  kakuBlocked,
  kakuCapture,
  kakuFree,
  keiCapture,
  keiFree,
  keiJump,
  kinCapture,
  kinFree,
  kinTarget,
  kinVsGin,
  kyoCapture,
  kyoFree,
  kyoWhich,
  ouCapture,
  ouFree,
  ouSafe,
} from './pieceMoves'
import {
  bestCapture,
  chase,
  dropAim,
  dropFork,
  fork,
  freeCapture,
  naruFork,
  ryuDiagonal,
  takeBestSafe,
  whichPiece,
} from './practice'
import { level } from './rule'

/** 駒を習う順（このコースで決めた順。ユニット1で玉、2で歩・香・桂、3で金・銀、4で飛車・角） */
export const LEARN_ORDER: PieceType[] = ['ou', 'fu', 'kyo', 'kei', 'kin', 'gin', 'hi', 'kaku']
const BASE = LEARN_ORDER
const PROMOTED: PieceType[] = ['to', 'narikyo', 'narikei', 'narigin', 'uma', 'ryu']
const upTo = (last: PieceType): PieceType[] => LEARN_ORDER.slice(0, LEARN_ORDER.indexOf(last) + 1)

const easy = (p: Pattern) => level(p, 1)
const mid = (p: Pattern) => level(p, 2)
const hard = (p: Pattern) => level(p, 3)

/** 座学だけ・混ぜたレッスン */
const lesson = (title: string, steps: LessonStepSpec[], pieces?: PieceType[]) => ({
  title,
  steps,
  ...(pieces && { pieces }),
})

/** ユニットの種類（L = 解説、P = 練習。docs/content-plan/content-plan.md の新1〜9） */
export const KOMA_RULES_UNITS: UnitKind[] = ['L', 'L', 'L', 'L', 'P', 'L', 'L', 'L', 'P']

/** おさらいのレッスンを入れる前のコース */
export const komaRulesBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第1章なので order 1（いまの「駒の動かし方」と入れ替える想定）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に order 1 の中身を確かめること
  courseOrder: 1,
  courseTitle: '駒とルール',
  courseDescription:
    '将棋の目的・盤と並べ方・先手と後手から、8種類の駒の動き、取る・打つ・成る、反則（二歩・行き所のない駒・王手放置）までを学ぶ、入門の第1章',
  sections: [
    {
      title: '将棋ってどんなゲーム？',
      lessons: [
        lesson('将棋ってどんなゲーム？', L.whatIsShogi),
        lesson('盤とマスの名前', L.boardAndSquares),
        lesson('駒の並べ方', L.setup),
        lesson('先手と後手', L.senteGote),
        lesson('玉の動き', [...L.ouMoves, easy(ouFree), ...L.ouMovesAfter], upTo('ou')),
      ],
    },
    {
      title: '歩・香・桂',
      lessons: [
        lesson(
          '歩の動き',
          [...L.fuLecture, easy(fuFree), mid(fuCapture), mid(fuSafe(2)), hard(fuSafe(3))],
          upTo('fu'),
        ),
        lesson(
          '香の動き',
          [
            ...L.kyoLecture,
            easy(kyoFree),
            mid(kyoCapture),
            mid(kyoWhich),
            mid(bestCapture('kyo')),
            hard(freeCapture('kyo')),
          ],
          upTo('kyo'),
        ),
        lesson(
          '桂の動き',
          [
            ...L.keiLecture,
            easy(keiFree),
            mid(keiJump),
            mid(keiCapture),
            mid(whichPiece('kei')),
            hard(freeCapture('kei')),
          ],
          upTo('kei'),
        ),
        lesson(
          '前に進む駒のまとめ',
          [...L.forwardSummary, hard(chase('kyo')), hard(fork('kei'))],
          upTo('kei'),
        ),
      ],
    },
    {
      title: '金・銀',
      lessons: [
        lesson(
          '金の動き',
          [
            ...L.kinLecture,
            easy(kinFree),
            mid(kinTarget),
            mid(kinCapture),
            mid(bestCapture('kin')),
          ],
          upTo('kin'),
        ),
        lesson(
          '銀の動き',
          [...L.ginLecture, easy(ginFree), mid(ginBack), mid(ginCapture), mid(bestCapture('gin'))],
          upTo('gin'),
        ),
        lesson(
          '金と銀のちがい',
          [...L.kinGinLecture, mid(kinVsGin), mid(whichPiece('gin')), hard(freeCapture('gin'))],
          upTo('gin'),
        ),
        lesson(
          '金・銀で両取り',
          [...L.forkLecture, mid(freeCapture('kin')), hard(fork('kin')), hard(fork('gin'))],
          upTo('gin'),
        ),
      ],
    },
    {
      title: '飛車・角',
      lessons: [
        lesson(
          '飛車の動き',
          [...L.hiLecture, easy(hiFree), mid(hiSide), mid(hiBlocked), mid(hiBack)],
          upTo('hi'),
        ),
        lesson(
          '角の動き',
          [...L.kakuLecture, easy(kakuFree), mid(kakuCapture), mid(kakuBlocked), mid(kakuBack)],
          upTo('kaku'),
        ),
        lesson(
          '大駒の使い方',
          [
            ...L.bigPiecesLecture,
            mid(freeCapture('hi')),
            hard(chase('kaku')),
            hard(fork('hi')),
            hard(fork('kaku')),
          ],
          upTo('kaku'),
        ),
        lesson('駒の動きのまとめ', L.piecesReview),
      ],
    },
    {
      title: '練習: 駒の動き',
      lessons: [
        lesson(
          '練習: 歩・香・桂',
          [
            mid(bestCapture('kyo')),
            mid(whichPiece('kei')),
            mid(freeCapture('kyo')),
            hard(freeCapture('kei')),
            hard(chase('kyo')),
            hard(fork('kei')),
          ],
          BASE,
        ),
        lesson(
          '練習: 金・銀',
          [
            mid(whichPiece('gin')),
            mid(bestCapture('gin')),
            mid(kinVsGin),
            hard(freeCapture('gin')),
            hard(fork('gin')),
            hard(fork('kin')),
          ],
          BASE,
        ),
        lesson(
          '練習: 飛車・角',
          [
            mid(bestCapture('hi')),
            mid(bestCapture('kaku')),
            mid(freeCapture('kaku')),
            hard(chase('hi')),
            hard(fork('hi')),
            hard(fork('kaku')),
          ],
          BASE,
        ),
        lesson(
          '練習: 玉',
          [
            mid(ouSafe),
            mid(ouCapture),
            mid(bestCapture('ou')),
            hard(chase('ou')),
            hard(fork('ou')),
          ],
          BASE,
        ),
        lesson(
          '練習: 全部の駒',
          [
            mid(whichPiece('kin')),
            mid(bestCapture('kin')),
            mid(freeCapture('hi')),
            hard(chase('kaku')),
            hard(fork('gin')),
            hard(fork('kei')),
          ],
          BASE,
        ),
      ],
    },
    {
      title: '取る・打つ（持ち駒）',
      lessons: [
        lesson(
          '駒を取る',
          [...L.takeLecture, easy(takeToHand), mid(takeValue), ...L.takeAfter, mid(takeSafe)],
          BASE,
        ),
        lesson(
          '持ち駒を打つ',
          [...L.dropLecture, easy(utsuFree), ...L.dropAfter, mid(utsuFu), mid(utsuKei)],
          BASE,
        ),
        lesson(
          '打って攻める',
          [
            ...L.dropAttackLecture,
            mid(dropAim('gin')),
            mid(dropAim('kin')),
            hard(dropFork('gin')),
            hard(dropFork('kei')),
          ],
          BASE,
        ),
        lesson(
          'タダの駒を取る',
          [...L.freePieceLecture, mid(bestCapture('hi')), hard(takeBestSafe), hard(chase('hi'))],
          BASE,
        ),
      ],
    },
    {
      title: '成る・成らない',
      lessons: [
        lesson(
          '成るとは',
          [...L.naruLecture, ...L.naruPoints, easy(naruFu), mid(naruHi)],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '成った駒の動き',
          [...L.promotedLecture, mid(naruTo), mid(naruFu)],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '龍と馬',
          [...L.ryuLecture, ...L.umaLecture, mid(ryuDiagonal)],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '成らないこともできる',
          [...L.narazuLecture, mid(naruGinNarazu), ...L.narazuAfter],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '成って攻める',
          [...L.naruAttackLecture, mid(naruHi), mid(ryuDiagonal), hard(naruFork)],
          [...BASE, ...PROMOTED],
        ),
      ],
    },
    {
      title: '反則',
      lessons: [
        lesson('反則ってなに？', L.fouls),
        lesson(
          '二歩',
          [...L.nifuLecture, easy(nifuAll), mid(nifuTarget), ...L.nifuAfter],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '行き所のない駒',
          [...L.ikidokoroLecture, mid(ikidokoro), ...L.ikidokoroAfter, mid(ikidokoroKyo)],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '王手と王手放置',
          [
            ...L.outeLecture,
            easy(outeGive),
            ...L.outeHouchiLecture,
            mid(outeEscape),
            mid(outeCapture),
          ],
          [...BASE, ...PROMOTED],
        ),
        lesson('反則のまとめ', L.foulsReview),
      ],
    },
    {
      title: '練習: ルール',
      lessons: [
        lesson(
          '練習: 取る',
          [
            mid(takeValue),
            mid(takeSafe),
            mid(bestCapture('hi')),
            hard(takeBestSafe),
            hard(chase('hi')),
            hard(chase('kaku')),
          ],
          BASE,
        ),
        lesson(
          '練習: 打つ',
          [
            mid(utsuFu),
            mid(utsuKei),
            mid(dropAim('gin')),
            mid(dropAim('kin')),
            hard(dropFork('gin')),
            hard(dropFork('kin')),
          ],
          BASE,
        ),
        lesson(
          '練習: 成る',
          [
            mid(naruFu),
            mid(naruHi),
            mid(naruGinNarazu),
            mid(naruTo),
            mid(ryuDiagonal),
            hard(naruFork),
          ],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '練習: 反則に気をつける',
          [
            easy(nifuAll),
            mid(nifuTarget),
            mid(ikidokoro),
            mid(ikidokoroKyo),
            mid(outeEscape),
            mid(outeCapture),
          ],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '練習: ルールのまとめ',
          [
            mid(outeGive),
            mid(utsuKei),
            mid(naruHi),
            hard(takeBestSafe),
            hard(dropFork('kei')),
            hard(naruFork),
          ],
          [...BASE, ...PROMOTED],
        ),
      ],
    },
  ],
})

/**
 * ユニットの要点（おさらいの最初のスライド「ここまでのおさらい」に使う）
 * 座学の説明から大事なところを抜き出して、短くまとめたもの。大事な順。lesson はその要点を教えるレッスン（0 始まり）
 */
const KOMA_RULES_SUMMARIES: Record<number, UnitSummary> = {
  0: {
    headline: '相手の玉を捕まえたら勝ち',
    items: [
      {
        icon: 'shield',
        title: '玉は8方向に1マス',
        text: 'まわりの8マスに1つずつ動ける',
        lesson: 5,
      },
      { icon: 'clock', title: '交互に1手ずつ', text: '先手▲から、2人で交互に指す', lesson: 4 },
      { icon: 'clock', title: '交互に指すゲーム', text: '2人で交互に駒を動かして戦う', lesson: 0 },
      { icon: 'check', title: 'マスの名前', text: '筋の数字と段の漢数字で「７六」', lesson: 1 },
      { icon: 'check', title: 'はじめの並べ方', text: '玉はまん中、歩は前に9枚並べる', lesson: 2 },
    ],
  },
  1: {
    headline: '歩・香・桂は前にだけ進む',
    items: [
      { icon: 'check', title: '歩と香はまっすぐ前', text: '歩は1マス、香は何マスでも', lesson: 1 },
      { icon: 'bolt', title: '桂は2つ前の左右へ', text: '間の駒を飛びこえて跳べる', lesson: 2 },
      { icon: 'shield', title: '後ろには下がれない', text: '3つとも、前にしか進めない', lesson: 4 },
    ],
  },
  2: {
    headline: '金と銀は、似ているけどちがう',
    items: [
      { icon: 'shield', title: '金は6方向', text: '斜め後ろには行けない', lesson: 0 },
      { icon: 'shield', title: '銀は5方向', text: '横と真後ろには行けない', lesson: 1 },
      { icon: 'bolt', title: '両取り', text: '1つの駒で、2つの駒をねらう', lesson: 4 },
    ],
  },
  3: {
    headline: '大駒は遠くまで行ける',
    items: [
      { icon: 'bolt', title: '飛車は縦横、角は斜め', text: 'どちらも何マスでも進める', lesson: 1 },
      {
        icon: 'shield',
        title: '間に駒があると止まる',
        text: '相手の駒なら、そこで取れる',
        lesson: 2,
      },
      { icon: 'star', title: '8種類の駒', text: 'これで全部の動きがそろった', lesson: 4 },
    ],
  },
  4: {
    headline: '動ける駒を見つけて取る',
    items: [
      { icon: 'check', title: '取れる駒を探す', text: 'どの駒で取れるか、よく見る', lesson: 0 },
      { icon: 'star', title: '強い方を取る', text: '2つ取れるなら、得な方を選ぶ', lesson: 0 },
      { icon: 'shield', title: '取り返されない？', text: '取る前に、相手の利きを見る', lesson: 0 },
    ],
  },
  5: {
    headline: '取った駒は、自分の持ち駒になる',
    items: [
      { icon: 'bolt', title: '持ち駒を打つ', text: '空いているマスに、表の向きで置く', lesson: 1 },
      {
        icon: 'shield',
        title: '取り返しに注意',
        text: '取る前に、取り返されないか見る',
        lesson: 0,
      },
      { icon: 'star', title: 'タダの駒', text: '取り返されない駒は、取るチャンス', lesson: 4 },
    ],
  },
  6: {
    headline: '敵陣で成ると、駒が強くなる',
    items: [
      { icon: 'star', title: '敵陣で成れる', text: '相手側の3段で、駒を裏返す', lesson: 0 },
      { icon: 'shield', title: 'と金は金の動き', text: '成香・成桂・成銀も金と同じ', lesson: 1 },
      { icon: 'bolt', title: '龍と馬', text: '大駒の動きに、1マスが加わる', lesson: 2 },
      {
        icon: 'check',
        title: '成らなくてもいい',
        text: '不成もできる。成ったら戻れない',
        lesson: 4,
      },
    ],
  },
  7: {
    headline: '反則をすると、その場で負け',
    items: [
      { icon: 'shield', title: '二歩', text: '歩のいる筋に、歩は打てない', lesson: 1 },
      {
        icon: 'shield',
        title: '行き所のない駒',
        text: '動けなくなるところへは、必ず成る',
        lesson: 2,
      },
      { icon: 'shield', title: '王手放置', text: '王手されたら、必ず玉を守る', lesson: 4 },
    ],
  },
}

/** コース「駒とルール」（おさらいのレッスン入り） */
export const komaRulesCourse: CourseSpec = withReviewLessons(komaRulesBaseCourse, {
  units: KOMA_RULES_UNITS,
  titles: {
    0: 'ここまでのおさらい',
    1: 'おさらい: 将棋の基本と玉',
    2: 'おさらい: 歩・香・桂',
    3: 'おさらい: 金・銀',
    5: 'おさらい: 駒の動き',
    6: 'おさらい: 取る・打つ',
    7: 'おさらい: 成る・成らない',
  },
  summaries: KOMA_RULES_SUMMARIES,
})
