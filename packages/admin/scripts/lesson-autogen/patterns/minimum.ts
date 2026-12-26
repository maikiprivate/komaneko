/**
 * 駒塾の最小コース「駒の動かし方」（ROADMAP Phase 18）
 *
 * 駒8種の動き → ルール（取る・成る・打つ・王手・反則）→ 1手詰め、の順に14レッスン・49問。
 * 盤面も正解もここには書かず、型を並べるだけ。並びと狙いは docs/designs/lesson-autogen.md の一覧を参照。
 */

import type { CourseSpec } from '../generator'
import {
  ikidokoro,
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
  utsuFree,
  utsuFu,
  utsuKei,
} from './basicRules'
import { mate1Pattern } from './mate'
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

export const minimumCourse: CourseSpec = {
  // いちばん最初に学ぶコースなので order 1。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に order 1 が空いていることを確かめ、skip で取り込むこと
  courseOrder: 1,
  courseTitle: '駒の動かし方',
  courseDescription:
    '駒8種の動きと、取る・成る・打つ・王手・反則、そして1手詰めまでを学ぶ入門コース',
  sections: [
    {
      title: '駒の動き',
      lessons: [
        { title: '歩の動き', patterns: [fuFree, fuCapture, fuBlocked] },
        { title: '香の動き', patterns: [kyoFree, kyoCapture, kyoWhich] },
        { title: '桂の動き', patterns: [keiFree, keiJump, keiCapture] },
        { title: '銀の動き', patterns: [ginFree, ginBack, ginCapture] },
        { title: '金の動き', patterns: [kinFree, kinTarget, kinCapture, kinVsGin] },
        { title: '角の動き', patterns: [kakuFree, kakuCapture, kakuBlocked, kakuBack] },
        { title: '飛車の動き', patterns: [hiFree, hiSide, hiBlocked, hiBack] },
        { title: '玉の動き', patterns: [ouFree, ouSafe, ouCapture] },
      ],
    },
    {
      title: '基本のルール',
      lessons: [
        { title: '駒を取る', patterns: [takeToHand, takeValue, takeSafe] },
        { title: '成る', patterns: [naruFu, naruHi, naruGinNarazu, naruTo] },
        { title: '持ち駒を打つ', patterns: [utsuFree, utsuFu, utsuKei] },
        { title: '王手', patterns: [outeGive, outeEscape, outeCapture, outeAigoma] },
        { title: '反則（禁じ手）', patterns: [nifuAll, nifuTarget, uchifuzume, ikidokoro] },
      ],
    },
    {
      title: '詰み',
      lessons: [
        {
          title: '1手詰め',
          patterns: [mate1Pattern, mate1Pattern, mate1Pattern, mate1Pattern],
        },
      ],
    },
  ],
}
