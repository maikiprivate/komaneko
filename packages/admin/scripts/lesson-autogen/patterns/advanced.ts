/**
 * 「手筋と囲い（試作）」コースの定義
 *
 * 金の動き（patterns/kin.ts）より難しい内容。盤面も正解もここには書かず、型を並べるだけ。
 */

import type { CourseSpec } from '../generator'
import { funePatterns, minoPatterns } from './castle'
import { ginForkPattern, kakuOuteHishaPattern, keiForkPattern } from './tesuji'

export const advancedCourse: CourseSpec = {
  // 金の動き（900）と重ならない order にする（取り込みは order で重複判定するため）
  courseOrder: 901,
  courseTitle: '手筋と囲い（試作）',
  courseDescription: '型から自動生成した、手筋（両取り）と囲いのレッスンの試作です',
  sections: [
    {
      title: '手筋',
      lessons: [
        { title: 'ふんどしの桂', patterns: [keiForkPattern, keiForkPattern, keiForkPattern] },
        { title: '割り打ちの銀', patterns: [ginForkPattern, ginForkPattern, ginForkPattern] },
        {
          title: '王手飛車',
          patterns: [kakuOuteHishaPattern, kakuOuteHishaPattern, kakuOuteHishaPattern],
        },
      ],
    },
    {
      title: '囲い',
      lessons: [
        { title: '美濃囲い', patterns: minoPatterns },
        { title: '舟囲い', patterns: funePatterns },
      ],
    },
  ],
}
