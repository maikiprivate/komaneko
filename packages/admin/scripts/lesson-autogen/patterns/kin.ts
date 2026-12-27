/**
 * 「金の動き」レッスンの型の定義
 *
 * 盤面も正解手もここには書かない。書くのは「何を教えるか」と「文章」だけ。
 */

import type { LessonSpec } from '../generator'
import { captureWithBlockerPattern, edgePattern, freeMovePattern, targetPattern } from './stepPiece'

const KIN = { type: 'kin', name: '金' } as const

/** 中央寄り（3〜7段目、3〜7筋） */
const CENTER = { rows: [2, 6], cols: [2, 6] } as const satisfies {
  rows: [number, number]
  cols: [number, number]
}

export const kinLesson: LessonSpec = {
  // 既存コースと order が重ならないよう大きめの値にする
  // （取り込みは order で重複判定するため。overwrite で取り込むと同じ order のコースが消える）
  courseOrder: 900,
  courseTitle: '駒の動かし方（試作）',
  courseDescription: '型から自動生成したレッスンの試作です',
  sectionTitle: '金',
  lessonTitle: '金の動き',
  patterns: [
    freeMovePattern({
      piece: KIN,
      area: { rows: [...CENTER.rows], cols: [...CENTER.cols] },
      instruction: '金を好きなマスに1つ動かしてみるにゃ！',
      explanation:
        '金は前・斜め前・横・真後ろの6方向に1マスずつ動けるにゃ。斜め後ろには行けないから気をつけるにゃ！',
    }),
    edgePattern({
      piece: KIN,
      minReduction: 2,
      instruction: ({ square }) =>
        `${square}の金は盤の端っこにいるにゃ。動ける所に動かしてみるにゃ！`,
      explanation: ({ count, full }) =>
        `盤の外には出られないから、端っこの金が動けるのは${count}マスだけにゃ。真ん中なら${full}マス動けるにゃ。`,
    }),
    targetPattern({
      piece: KIN,
      area: { rows: [3, 6], cols: [1, 7] },
      directions: [
        { dr: 1, dc: 0, label: '真後ろ' },
        { dr: 0, dc: -1, label: '横' },
        { dr: 0, dc: 1, label: '横' },
      ],
      instruction: ({ target }) => `金を${target}に動かすにゃ！`,
      explanation: ({ direction }) =>
        direction.label === '真後ろ'
          ? '金は真後ろに1マス下がれるにゃ。でも斜め後ろには下がれないにゃ。'
          : '金は横にも1マス動けるにゃ。前だけじゃなく横にも動けるのが金のいい所にゃ。',
    }),
    captureWithBlockerPattern({
      piece: KIN,
      area: { rows: [3, 6], cols: [1, 7] },
      instruction: () => '相手の歩を金で取るにゃ！',
      explanation: ({ enemy, blocker }) =>
        `${enemy}の歩を取れたにゃ！金は動ける所にいる相手の駒を取れるにゃ。${blocker}には味方の歩がいるから、金はそこには動けないにゃ。`,
    }),
  ],
}
