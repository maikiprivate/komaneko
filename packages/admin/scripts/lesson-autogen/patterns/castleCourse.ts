/**
 * コース「囲いを覚えよう」（応用コース「勝ち方の基本」の次。order 3）
 *
 * 6セクション・13レッスン。座学（説明・クイズ。patterns/castleLecture.ts）と、指す問題（組む・崩す）を混ぜる。
 * 囲いを知る（座学2） → 美濃・舟・矢倉・穴熊（それぞれ「形と特徴」の座学 →「組む」問題） → くらべて選ぶ（座学・崩し方・まとめ）。
 * 座学だけのレッスンはハートを使わない（docs/designs/lesson-lecture-steps.md）。
 * 指す問題の各レッスンの中は 易（★）→ 難（★★★）の順。組む問題は「あと N 手で完成」の N を増やして難しくする。
 * 盤面も正解もここには書かず、型を並べるだけ（patterns/castleBuild.ts・patterns/castleAttack.ts）。
 */

import type { CourseSpec, Pattern } from '../generator'
import { attackAnaguma, attackFuneAtamaKin, attackMinoDrop, attackYagura } from './castleAttack'
import { ANAGUMA, type BuildOptions, FUNE, MINO, YAGURA, buildPattern } from './castleBuild'
import {
  anagumaLecture,
  compareCastles,
  funeLecture,
  guessCastle,
  kindsOfCastle,
  minoLecture,
  whatIsCastle,
  yaguraLecture,
} from './castleLecture'
import { level } from './rule'

const easy = (p: Pattern) => level(p, 1)
const mid = (p: Pattern) => level(p, 2)
const hard = (p: Pattern) => level(p, 3)
const build = (opts: BuildOptions) => buildPattern(opts)

/** まとめ: 囲いの名前を出さずに、形から見分ける */
const GUESS = 'この形は、どの囲いになるかにゃ？形を思い出して組むにゃ！'

export const castleCourse: CourseSpec = {
  // 応用コース「勝ち方の基本」（order 2）の次。取り込みは order で重複判定するので、取り込む前に order 3 の中身を確かめること
  courseOrder: 3,
  courseTitle: '囲いを覚えよう',
  courseDescription:
    '玉を守る「囲い」の考え方と、美濃囲い・舟囲い・矢倉囲い・穴熊囲いの形と特徴・組み方、囲いの弱いところの攻め方を学ぶコース',
  sections: [
    {
      title: '囲いを知る',
      lessons: [
        { title: '囲いって何？', lecture: whatIsCastle, patterns: [] },
        { title: 'いろいろな囲い', lecture: kindsOfCastle, patterns: [] },
      ],
    },
    {
      title: '美濃囲い',
      lessons: [
        { title: '美濃囲いの形と特徴', lecture: minoLecture, patterns: [] },
        {
          title: '美濃囲いを組む',
          patterns: [
            easy(build({ castle: MINO, distance: 1 })),
            easy(build({ castle: MINO, distance: 1 })),
            mid(build({ castle: MINO, distance: 2 })),
            mid(build({ castle: MINO, distance: 2 })),
            hard(build({ castle: MINO, distance: 3 })),
          ],
        },
      ],
    },
    {
      title: '舟囲い',
      lessons: [
        { title: '舟囲いの形と特徴', lecture: funeLecture, patterns: [] },
        {
          title: '舟囲いを組む',
          patterns: [
            easy(build({ castle: FUNE, distance: 1 })),
            mid(build({ castle: FUNE, distance: 2 })),
            mid(build({ castle: FUNE, distance: 2 })),
            hard(build({ castle: FUNE, distance: 3 })),
          ],
        },
      ],
    },
    {
      title: '矢倉',
      lessons: [
        { title: '矢倉の形と特徴', lecture: yaguraLecture, patterns: [] },
        {
          title: '金矢倉を組む',
          patterns: [
            easy(build({ castle: YAGURA, distance: 1 })),
            easy(build({ castle: YAGURA, distance: 1 })),
            mid(build({ castle: YAGURA, distance: 2 })),
            mid(build({ castle: YAGURA, distance: 2 })),
            hard(build({ castle: YAGURA, distance: 3 })),
          ],
        },
      ],
    },
    {
      title: '穴熊',
      lessons: [
        { title: '穴熊の形と特徴', lecture: anagumaLecture, patterns: [] },
        {
          title: '居飛車穴熊を組む',
          patterns: [
            easy(build({ castle: ANAGUMA, distance: 1 })),
            easy(build({ castle: ANAGUMA, distance: 1 })),
            mid(build({ castle: ANAGUMA, distance: 2 })),
            mid(build({ castle: ANAGUMA, distance: 2 })),
            hard(build({ castle: ANAGUMA, distance: 3 })),
          ],
        },
      ],
    },
    {
      title: 'くらべて選ぶ',
      lessons: [
        { title: '囲いをくらべよう', lecture: compareCastles, patterns: [] },
        {
          title: '囲いの崩し方',
          patterns: [
            easy(attackFuneAtamaKin),
            mid(attackMinoDrop),
            mid(attackYagura),
            hard(attackAnaguma),
            hard(attackYagura),
          ],
        },
        {
          title: 'まとめ',
          lecture: guessCastle,
          patterns: [
            mid(build({ castle: FUNE, distance: 2, lead: GUESS, hideName: true })),
            mid(build({ castle: MINO, distance: 2, lead: GUESS, hideName: true })),
            hard(build({ castle: YAGURA, distance: 3, lead: GUESS, hideName: true })),
            hard(build({ castle: ANAGUMA, distance: 3, lead: GUESS, hideName: true })),
            hard(attackMinoDrop),
          ],
        },
      ],
    },
  ],
}
