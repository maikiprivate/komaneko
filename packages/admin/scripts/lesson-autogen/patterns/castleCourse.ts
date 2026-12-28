/**
 * コース「囲いを覚えよう」（応用コース「勝ち方の基本」の次。order 3）
 *
 * 囲いって何？ → 美濃・舟・矢倉・穴熊を組む → 囲いの崩し方 → まとめ、の順に7レッスン・34問。
 * 各レッスンの中は 易（★）→ 難（★★★）の順。組む問題は「あと N 手で完成」の N を増やして難しくする。
 * 盤面も正解もここには書かず、型を並べるだけ（patterns/castleBuild.ts・patterns/castleAttack.ts）。
 */

import type { CourseSpec, Pattern } from '../generator'
import { attackAnaguma, attackFuneAtamaKin, attackMinoDrop, attackYagura } from './castleAttack'
import { ANAGUMA, type BuildOptions, FUNE, MINO, YAGURA, buildPattern } from './castleBuild'
import { level } from './rule'

const easy = (p: Pattern) => level(p, 1)
const mid = (p: Pattern) => level(p, 2)
const hard = (p: Pattern) => level(p, 3)
const build = (opts: BuildOptions) => buildPattern(opts)

/** 「囲いって何？」の書き出し */
const INTRO_KING = '囲いは、玉を金や銀のそばに置いて守る形にゃ。玉を囲いの中に入れるにゃ！'
const INTRO_KIN = '囲いは、金や銀を玉のそばに寄せて守る形にゃ。金を玉に近づけるにゃ！'
/** まとめ: 囲いの名前を出さずに、形から見分ける */
const GUESS = 'この形は、どの囲いになるかにゃ？形を思い出して組むにゃ！'

export const castleCourse: CourseSpec = {
  // 応用コース「勝ち方の基本」（order 2）の次。取り込みは order で重複判定するので、取り込む前に order 3 の中身を確かめること
  courseOrder: 3,
  courseTitle: '囲いを覚えよう',
  courseDescription:
    '玉を守る「囲い」の考え方と、美濃囲い・舟囲い・矢倉囲い・穴熊囲いの組み方、囲いの弱いところの攻め方を学ぶコース',
  sections: [
    {
      title: '囲いの考え方',
      lessons: [
        {
          title: '囲いって何？',
          patterns: [
            easy(
              build({ castle: FUNE, distance: 1, only: ['ou'], lead: INTRO_KING, suffix: '-ou' }),
            ),
            easy(
              build({ castle: MINO, distance: 1, only: ['ou'], lead: INTRO_KING, suffix: '-ou' }),
            ),
            mid(
              build({ castle: FUNE, distance: 1, only: ['kin'], lead: INTRO_KIN, suffix: '-kin' }),
            ),
            mid(
              build({
                castle: YAGURA,
                distance: 1,
                only: ['kin'],
                lead: INTRO_KIN,
                suffix: '-kin',
              }),
            ),
            hard(
              build({ castle: MINO, distance: 2, only: ['ou'], lead: INTRO_KING, suffix: '-ou' }),
            ),
          ],
        },
      ],
    },
    {
      title: '囲いを組む',
      lessons: [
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
        {
          title: '舟囲いを組む',
          patterns: [
            easy(build({ castle: FUNE, distance: 1 })),
            mid(build({ castle: FUNE, distance: 2 })),
            mid(build({ castle: FUNE, distance: 2 })),
            hard(build({ castle: FUNE, distance: 3 })),
          ],
        },
        {
          title: '矢倉囲い（金矢倉）を組む',
          patterns: [
            easy(build({ castle: YAGURA, distance: 1 })),
            easy(build({ castle: YAGURA, distance: 1 })),
            mid(build({ castle: YAGURA, distance: 2 })),
            mid(build({ castle: YAGURA, distance: 2 })),
            hard(build({ castle: YAGURA, distance: 3 })),
          ],
        },
        {
          title: '穴熊囲い（居飛車穴熊）を組む',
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
      title: '囲いを崩す',
      lessons: [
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
      ],
    },
    {
      title: 'まとめ',
      lessons: [
        {
          title: '囲いのまとめ',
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
