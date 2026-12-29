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
 * 各レッスンの指す問題は 易（★）→ 難（★★★）の順。「どこへ動かしても正解」の問題は、そのレッスンの最初の指す問題だけ。
 */

import type { PieceType } from '../../../src/lib/shogi/types'
import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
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

export const komaRulesCourse: CourseSpec = {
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
          [...L.fuLecture, easy(fuFree), mid(fuCapture), L.fuQuiz, mid(fuSafe(2)), hard(fuSafe(3))],
          upTo('fu'),
        ),
        lesson(
          '香の動き',
          [
            ...L.kyoLecture,
            easy(kyoFree),
            mid(kyoCapture),
            L.kyoQuiz,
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
            L.keiQuiz,
            mid(keiCapture),
            mid(whichPiece('kei')),
            hard(freeCapture('kei')),
          ],
          upTo('kei'),
        ),
        lesson(
          '前に進む駒のまとめ',
          [...L.forwardSummary, hard(chase('kyo')), L.forwardSummaryQuiz, hard(fork('kei'))],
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
            L.kinQuiz,
            mid(kinCapture),
            mid(bestCapture('kin')),
          ],
          upTo('kin'),
        ),
        lesson(
          '銀の動き',
          [
            ...L.ginLecture,
            easy(ginFree),
            mid(ginBack),
            L.ginQuiz,
            mid(ginCapture),
            mid(bestCapture('gin')),
          ],
          upTo('gin'),
        ),
        lesson(
          '金と銀のちがい',
          [
            ...L.kinGinLecture,
            mid(kinVsGin),
            mid(whichPiece('gin')),
            L.kinGinQuiz,
            hard(freeCapture('gin')),
          ],
          upTo('gin'),
        ),
        lesson(
          '金・銀で両取り',
          [
            ...L.forkLecture,
            mid(freeCapture('kin')),
            hard(fork('kin')),
            L.forkQuiz,
            hard(fork('gin')),
          ],
          upTo('gin'),
        ),
      ],
    },
    {
      title: '飛車・角',
      lessons: [
        lesson(
          '飛車の動き',
          [...L.hiLecture, easy(hiFree), mid(hiSide), L.hiQuiz, mid(hiBlocked), mid(hiBack)],
          upTo('hi'),
        ),
        lesson(
          '角の動き',
          [
            ...L.kakuLecture,
            easy(kakuFree),
            mid(kakuCapture),
            L.kakuQuiz,
            mid(kakuBlocked),
            mid(kakuBack),
          ],
          upTo('kaku'),
        ),
        lesson(
          '大駒の使い方',
          [
            ...L.bigPiecesLecture,
            mid(freeCapture('hi')),
            hard(chase('kaku')),
            L.bigPiecesQuiz,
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
          [
            ...L.takeLecture,
            easy(takeToHand),
            L.takeQuiz,
            mid(takeValue),
            ...L.takeAfter,
            mid(takeSafe),
          ],
          BASE,
        ),
        lesson(
          '持ち駒を打つ',
          [...L.dropLecture, easy(utsuFree), L.dropQuiz, ...L.dropAfter, mid(utsuFu), mid(utsuKei)],
          BASE,
        ),
        lesson(
          '打って攻める',
          [
            ...L.dropAttackLecture,
            mid(dropAim('gin')),
            mid(dropAim('kin')),
            L.dropAttackQuiz,
            hard(dropFork('gin')),
            hard(dropFork('kei')),
          ],
          BASE,
        ),
        lesson(
          'タダの駒を取る',
          [
            ...L.freePieceLecture,
            mid(bestCapture('hi')),
            L.freePieceQuiz,
            hard(takeBestSafe),
            hard(chase('hi')),
          ],
          BASE,
        ),
      ],
    },
    {
      title: '成る・成らない',
      lessons: [
        lesson(
          '成るとは',
          [...L.naruLecture, easy(naruFu), L.naruQuiz, mid(naruHi)],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '成った駒の動き',
          [...L.promotedLecture, mid(naruTo), L.promotedQuiz, ...L.ryuUmaLecture, mid(ryuDiagonal)],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '成らないこともできる',
          [...L.narazuLecture, mid(naruGinNarazu), L.narazuQuiz, ...L.narazuAfter, L.narazuQuiz2],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '成って攻める',
          [...L.naruAttackLecture, mid(naruHi), mid(ryuDiagonal), L.naruAttackQuiz, hard(naruFork)],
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
          [
            ...L.nifuLecture,
            easy(nifuAll),
            L.nifuQuiz,
            mid(nifuTarget),
            ...L.nifuAfter,
            L.nifuToQuiz,
          ],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '行き所のない駒',
          [
            ...L.ikidokoroLecture,
            mid(ikidokoro),
            L.ikidokoroQuiz,
            ...L.ikidokoroAfter,
            mid(ikidokoroKyo),
          ],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '王手と王手放置',
          [
            ...L.outeLecture,
            easy(outeGive),
            ...L.outeHouchiLecture,
            mid(outeEscape),
            L.outeHouchiQuiz,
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
}
