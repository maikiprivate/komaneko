/**
 * 駒塾の最小コース「駒の動かし方」（ROADMAP Phase 18）
 *
 * 駒8種の動き → ルール（取る・成る・打つ・王手・反則）→ 1手詰め（易・難）、の順に15レッスン・88問。
 * 各レッスンの中は 易（★）→ 難（★★★）の順。1問目だけ「どこへ動かしても正解」の問題があり、
 * 最後の1〜2問は2手の問題（2回続けて指す／相手の応手のあとに指す）か、実戦に近い形。
 * 盤面も正解もここには書かず、型を並べるだけ。並びと狙いは docs/designs/lesson-autogen.md の一覧を参照。
 */

import type { CourseSpec, Pattern } from '../generator'
import {
  ikidokoro,
  ikidokoroKyo,
  naruFu,
  naruGinNarazu,
  naruHi,
  naruTo,
  nifuAll,
  nifuTarget,
  outeAigoma,
  outeCapture,
  outeEscape,
  outeGive,
  takeSafe,
  takeToHand,
  takeValue,
  uchifuzume,
  uchifuzumeMate,
  utsuFree,
  utsuFu,
  utsuKei,
} from './basicRules'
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
import {
  fuBlocked,
  fuCapture,
  fuFree,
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
  dropAim,
  dropFork,
  fork,
  freeCapture,
  naruTwo,
  outeFork,
  ryuDiagonal,
  takeBestSafe,
  takeTwo,
  whichPiece,
} from './practice'
import { level } from './rule'

const easy = (p: Pattern) => level(p, 1)
const mid = (p: Pattern) => level(p, 2)
const hard = (p: Pattern) => level(p, 3)

export const minimumCourse: CourseSpec = {
  // いちばん最初に学ぶコースなので order 1。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に order 1 の中身を確かめること
  courseOrder: 1,
  courseTitle: '駒の動かし方',
  courseDescription:
    '駒8種の動きと、取る・成る・打つ・王手・反則、そして1手詰めまでを学ぶ入門コース',
  sections: [
    {
      title: '駒の動き',
      lessons: [
        {
          title: '歩の動き',
          patterns: [
            easy(fuFree),
            mid(fuCapture),
            mid(fuBlocked),
            mid(bestCapture('fu')),
            hard(freeCapture('fu')),
            hard(takeTwo('fu')),
          ],
        },
        {
          title: '香の動き',
          patterns: [
            easy(kyoFree),
            mid(kyoCapture),
            mid(kyoWhich),
            mid(bestCapture('kyo')),
            hard(freeCapture('kyo')),
            hard(takeTwo('kyo')),
          ],
        },
        {
          title: '桂の動き',
          patterns: [
            easy(keiFree),
            mid(keiJump),
            mid(keiCapture),
            mid(whichPiece('kei')),
            hard(freeCapture('kei')),
            hard(fork('kei')),
          ],
        },
        {
          title: '銀の動き',
          patterns: [
            easy(ginFree),
            mid(ginBack),
            mid(ginCapture),
            mid(whichPiece('gin')),
            hard(freeCapture('gin')),
            hard(fork('gin')),
          ],
        },
        {
          title: '金の動き',
          patterns: [
            easy(kinFree),
            mid(kinTarget),
            mid(kinCapture),
            mid(kinVsGin),
            hard(freeCapture('kin')),
            hard(fork('kin')),
          ],
        },
        {
          title: '角の動き',
          patterns: [
            easy(kakuFree),
            mid(kakuCapture),
            mid(kakuBlocked),
            mid(kakuBack),
            hard(takeTwo('kaku')),
            hard(fork('kaku')),
          ],
        },
        {
          title: '飛車の動き',
          patterns: [
            easy(hiFree),
            mid(hiSide),
            mid(hiBlocked),
            mid(hiBack),
            hard(freeCapture('hi')),
            hard(fork('hi')),
          ],
        },
        {
          title: '玉の動き',
          patterns: [
            easy(ouFree),
            mid(ouSafe),
            mid(ouCapture),
            mid(bestCapture('ou')),
            hard(takeTwo('ou')),
            hard(fork('ou')),
          ],
        },
      ],
    },
    {
      title: '基本のルール',
      lessons: [
        {
          title: '駒を取る',
          patterns: [
            easy(takeToHand),
            mid(takeValue),
            mid(takeSafe),
            mid(bestCapture('hi')),
            hard(takeBestSafe),
            hard(takeTwo('kin')),
          ],
        },
        {
          title: '成る',
          patterns: [
            easy(naruFu),
            mid(naruHi),
            mid(naruGinNarazu),
            mid(naruTo),
            mid(ryuDiagonal),
            hard(naruTwo),
          ],
        },
        {
          title: '持ち駒を打つ',
          patterns: [
            easy(utsuFree),
            mid(utsuFu),
            mid(utsuKei),
            mid(dropAim('gin')),
            hard(dropFork('gin')),
            hard(dropFork('kei')),
          ],
        },
        {
          title: '王手',
          patterns: [
            easy(outeGive),
            mid(outeEscape),
            mid(outeCapture),
            mid(outeAigoma),
            hard(outeFork('kei', false)),
            hard(outeFork('kaku', true)),
          ],
        },
        {
          title: '反則（禁じ手）',
          patterns: [
            easy(nifuAll),
            mid(nifuTarget),
            mid(ikidokoro),
            mid(ikidokoroKyo),
            hard(uchifuzume),
            hard(uchifuzumeMate),
          ],
        },
      ],
    },
    {
      title: '詰み',
      lessons: [
        {
          title: '1手詰め（やさしい）',
          patterns: [
            easy(mateAtamaKinDrop),
            easy(mateAtamaKinMove),
            mid(mateHaraKin),
            mid(mateKyoDrop),
            mid(mateHi),
          ],
        },
        {
          title: '1手詰め（むずかしい）',
          patterns: [
            mid(mateGin),
            mid(mateKei),
            hard(mateKaku),
            hard(mateFromMate3),
            hard(mateFromMate3),
          ],
        },
      ],
    },
  ],
}
