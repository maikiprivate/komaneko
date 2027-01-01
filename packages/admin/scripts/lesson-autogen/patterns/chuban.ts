/**
 * コース「中盤の戦い方」（駒塾 入門 第5章。docs/content-plan/content-plan.md の新25〜26）
 *
 * オーナーの決定（2026-12-30）: 序盤（第4章）→ 中盤 → 終盤（第6章「終盤の勝ち方」）の流れにするため、第4章と第5章の間に新しい章として置く。
 * 具体的な戦法や手筋の前に、中盤の考え方（方針）を盤の問題つきで教える。第4章の「攻めと守りの考え方」と同じやり方
 * （戦法の形は使わず、駒をばらばらに置いた局面で、考え方だけで正解が決まる。patterns/chubanPatterns.ts）。
 *
 * 5ユニット（解説3・練習2）:
 *   - 中盤の考え方（L）: 形勢の見方（4つのものさし）→ 遊び駒を働かせる → 大駒を働かせる → おさらい → 攻めるか守るか → まとめ
 *   - 練習: 中盤の次の一手（P）: 指す問題だけ。この章の型に、第3章・第4章の駒得・数の攻めの型を混ぜる
 *   - 駒得の技（L）: 取る順番 → 守りがあっても本物の狙い → 持ち駒で両取り → おさらい → まとめ
 *   - 歩の使い方（L）: と金と垂れ歩 → 叩きの歩 → 突き捨てと歩交換 → おさらい
 *   - 応用練習とまとめテスト（P）: 応用練習3つ（要点スライド1枚＋盤の問題8問）と「第5章のまとめテスト」（盤の問題10問。ハートを使う）
 * 駒得の技・歩の使い方は、レビュー（docs/reviews/kojuku-intro-review.md の5）で足りないと言われたもの（2027-01-01 に足した）。
 *
 * 少し難しく・数を多く（docs/plans/lesson-volume-up.md。第2章と同じやり方）:
 * - 応用・実戦の問題は、両方の玉がある局面をやねうら王で選んだもの（patterns/chubanApplied.ts・chubanBank.json・chubanMine.ts）。
 *   正解はほかのどの手より200点以上よく、正解で負けない。手順は ▲正解 △相手の最善 ▲次の正解 の3手。
 *   指示文は答え（駒・向き・マス）を言わず、ヒントは考え方だけ。解説は手順を棋譜で書き、まぎれの手で相手に何をされるかを書く
 * - 応用・実戦はコースの乱数を進めないので、前からある問題（基本）は変わらない。新しいユニットは練習ユニットのあとに置く
 *   （新しいユニットの基本の型がコースの乱数を進めても、前からあるレッスンの問題が変わらないように）
 * 座学の決まり（lectureRules.ts）: 新しいことの説明の直後にクイズを2〜3問。1レッスンは5〜10ステップ。
 * 指す問題のないレッスン（形勢の見方）はハートを使わない（@komaneko/shared の lessonUsesHearts）。
 * 解説ユニットの3レッスン目のあとに、おさらい（復習）のレッスンを1つ入れる（review.ts の withReviewLessons）。
 * クイズの正解の位置は balanceAnswers でコース全体をならす。
 */

import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import { bankPattern } from './chubanApplied'
import type { Concept } from './chubanBank'
import * as C from './chubanLecture'
import * as L from './chubanLecture2'
import { activateIdle, openLine, semeka } from './chubanPatterns'
import { addAttacker, addDefender, kazuCapture, pawnBreak, safePromote } from './kangaePatterns'
import { type FactStep, points } from './komaRulesDiagram'
import { level } from './rule'
import { goodTrade, takeAttacker } from './sonPatterns'
import { ginForkPattern, keiForkPattern } from './tesuji'
import { overSet, tatakiFu } from './winningPatterns'

const easy = (p: Pattern) => level(p, 1)
const mid = (p: Pattern) => level(p, 2)
const hard = (p: Pattern) => level(p, 3)

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps })

const mamoru = semeka('mamoru')
const semeru = semeka('semeru')

/** ユニットの種類（sections と同じ順。L = 解説、P = 練習） */
export const CHUBAN_UNITS: UnitKind[] = ['L', 'P', 'L', 'L', 'P']

/** 応用・実戦（やねうら王で選んだ、両方の玉がある局面。patterns/chubanApplied.ts） */
const A = (c: Concept) => bankPattern(c, 'applied')
const R = (c: Concept) => bankPattern(c, 'real')
/** 練習・まとめテスト用（指示文は「次の一手」だけで、考え方を言わない） */
const AM = (c: Concept) => bankPattern(c, 'applied', true)
const RM = (c: Concept) => bankPattern(c, 'real', true)

/** 応用練習の最初の要点スライド（新しいことは教えないので wrap） */
const appliedIntro = (
  title: string,
  headline: string,
  items: { icon: 'bolt' | 'shield' | 'check' | 'clock' | 'star'; title: string; text: string }[],
): FactStep => ({
  ...points(
    title,
    'ここからは、両方の玉がいる実戦に近い局面にゃ。相手の応手まで読んで、いちばんよい手をさがすにゃ！',
    headline,
    items,
  ),
  role: 'wrap',
})

/** 指示文が答えを言わないようにした、第4章の型（形は同じ。文だけ第5章の決まりに合わせる） */
const safePromote5: Pattern = {
  ...safePromote,
  instruction: () => '大駒を相手の陣地に入れるチャンスにゃ。相手に取られずに成れるマスを選ぶにゃ！',
}
const addDefender5: Pattern = {
  ...addDefender,
  instruction: (ctx, p) =>
    addDefender
      .instruction(ctx, p)
      .replace('逃げずに、ほかの駒で守りの駒を足すにゃ！', '取られないようにする手を指すにゃ！'),
}

// 中級（advanced.ts）の手筋の型を、答え（打つ駒・ねらう駒）を言わない指示文で使う。駒1組より多い局面は使わない
const noOverSet =
  (base: Pattern): Pattern['reject'] =>
  (ctx, p) =>
    overSet(ctx.state) ? `駒1組より多い（${overSet(ctx.state)}）` : base.reject(ctx, p)
const FORK_TEXT =
  '持ち駒をうまく使って、相手の駒2つを一度にねらう手を指すにゃ！相手が逃げたら、残った駒を取るにゃ。'
const keiFork5: Pattern = {
  ...keiForkPattern,
  reject: noOverSet(keiForkPattern),
  instruction: () => FORK_TEXT,
}
const ginFork5: Pattern = {
  ...ginForkPattern,
  reject: noOverSet(ginForkPattern),
  instruction: () => FORK_TEXT,
}
const tatakiFu5 = (targets: Parameters<typeof tatakiFu>[0]): Pattern => {
  const base = tatakiFu(targets)
  return {
    ...base,
    reject: noOverSet(base),
    instruction: () => '相手の駒の形をくずすチャンスにゃ。持ち駒をうまく使って、駒得をねらうにゃ！',
  }
}

export const chubanBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第5章なので order 5（第4章「序盤と作戦」の次、第6章「終盤の勝ち方」の前）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に、その order が空いているか確かめること（空いていなければ、取り込む JSON の order を変える）
  courseOrder: 5,
  courseTitle: '中盤の戦い方',
  courseDescription:
    '形勢の見方（駒の損得・玉の堅さ・駒の働き・手番）、遊び駒と大駒を働かせること、相手の狙いを見て攻めるか守るかを決めること、取る順番・持ち駒の両取りなどの駒得の技、と金・叩きの歩・垂れ歩・突き捨ての歩の使い方を学ぶ、入門の第5章',
  sections: [
    {
      title: '中盤の考え方',
      lessons: [
        lesson('形勢の見方', [...C.chubanIntro, ...C.keiseiMonosashi, ...C.gyokuNoKatasa]),
        lesson('遊び駒を働かせる', [
          ...C.komaNoHataraki,
          ...C.asobiWoNakusu,
          easy(activateIdle),
          mid(activateIdle),
          hard(activateIdle),
        ]),
        lesson('大駒を働かせる', [
          ...C.michiWoTosu,
          ...C.nariWoNerau,
          easy(openLine),
          mid(openLine),
          hard(safePromote5),
        ]),
        lesson('攻めるか守るか', [
          ...C.neraiWoMiru,
          ...C.misekake,
          easy(mamoru),
          mid(semeru),
          hard(mamoru),
        ]),
        lesson('中盤の考え方のまとめ', [
          ...C.chubanMatome,
          mid(activateIdle),
          mid(openLine),
          hard(semeru),
          hard(mamoru),
          RM('mise'),
          RM('honmono'),
        ]),
      ],
    },
    {
      title: '練習: 中盤の次の一手',
      lessons: [
        lesson('練習: 遊び駒を働かせる', [
          mid(activateIdle),
          mid(activateIdle),
          mid(openLine),
          hard(activateIdle),
          hard(openLine),
        ]),
        lesson('練習: 大駒を働かせる', [
          mid(openLine),
          mid(safePromote5),
          hard(openLine),
          hard(safePromote5),
          hard(safePromote5),
          A('nari'),
          R('nari'),
        ]),
        lesson('練習: 攻めるか守るか', [
          mid(mamoru),
          mid(semeru),
          hard(mamoru),
          hard(semeru),
          hard(mamoru),
          hard(semeru),
          A('honmono'),
          A('mise'),
          R('honmono'),
        ]),
        lesson('練習: 数の攻めと駒得', [
          mid(kazuCapture),
          mid(addAttacker),
          mid(takeAttacker),
          hard(goodTrade),
          hard(pawnBreak),
          A('junban'),
          A('ryoutori'),
          R('junban'),
        ]),
        lesson('練習: 中盤の次の一手のまとめ', [
          mid(activateIdle),
          mid(openLine),
          mid(semeru),
          hard(mamoru),
          hard(safePromote5),
          hard(addDefender5),
          RM('honmono'),
          RM('junban'),
          RM('mise'),
        ]),
      ],
    },
    {
      title: '駒得の技',
      lessons: [
        lesson('取る順番', [...L.junbanLecture, A('junban'), A('junban'), R('junban')]),
        lesson('守りがあっても本物の狙い', [
          ...L.honmonoLecture,
          mid(mamoru),
          A('honmono'),
          A('honmono'),
          R('honmono'),
        ]),
        lesson('持ち駒で両取り', [
          ...L.uchiForkLecture,
          mid(keiFork5),
          mid(ginFork5),
          A('uchiFork'),
          R('uchiFork'),
        ]),
        lesson('駒得の技のまとめ', [
          appliedIntro('駒得の技のまとめ', '取る前に、取り返しまで数える', [
            { icon: 'check', title: '取る順番', text: '取り合いは安い駒から取る' },
            { icon: 'shield', title: '本物の狙い', text: '安い駒に高い駒をねらわれたら逃げる' },
            { icon: 'bolt', title: '両取り', text: '1つの駒で相手の駒2つをねらう' },
          ]),
          AM('ryoutori'),
          AM('mise'),
          RM('uchiFork'),
          RM('junban'),
          RM('honmono'),
          RM('mise'),
        ]),
      ],
    },
    {
      title: '歩の使い方',
      lessons: [
        // 垂れ歩は、ねらいの「と金」と同じレッスンで教える（垂れ歩が正解でほかの手より200点以上よい局面は、やねうら王でほとんど見つからない）
        lesson('と金と垂れ歩', [
          ...L.tokinLecture,
          A('tokin'),
          A('tokin'),
          ...L.tareLecture,
          R('tokin'),
          R('tokin'),
        ]),
        lesson('叩きの歩', [
          ...L.tatakiLecture,
          mid(tatakiFu5(['gin', 'kin'])),
          hard(tatakiFu5(['gin', 'kin'])),
          A('tataki'),
          R('tataki'),
        ]),
        lesson('突き捨てと歩交換', [...L.tsukisuteLecture, A('tsukisute'), R('tsukisute')]),
      ],
    },
    {
      title: '応用練習とまとめテスト',
      lessons: [
        lesson('練習（応用）: 駒得の技', [
          appliedIntro('駒得の技', '取り返しまで読んで、得を数える', [
            { icon: 'check', title: '取る順番', text: '安い駒から取ると、取り返されても得' },
            {
              icon: 'shield',
              title: 'ねらわれた駒',
              text: 'ねらう駒が安ければ、守りがあっても逃げる',
            },
            { icon: 'bolt', title: '両取り', text: '盤の駒でも持ち駒でも、2つに利く所' },
          ]),
          AM('junban'),
          RM('honmono'),
          AM('uchiFork'),
          RM('mise'),
          AM('mise'),
          RM('junban'),
          AM('honmono'),
          RM('uchiFork'),
        ]),
        lesson('練習（応用）: 歩の使い方', [
          appliedIntro('歩の使い方', '歩1枚で、相手の形をくずす', [
            { icon: 'star', title: 'と金', text: '取られても歩1枚。金と同じ動き' },
            { icon: 'bolt', title: '叩き・垂れ歩', text: '頭に打つ・一歩手前に打ってと金をねらう' },
            { icon: 'check', title: '突き捨て', text: '歩を取らせて、大駒で取り返す' },
          ]),
          AM('tokin'),
          RM('tokin'),
          AM('tataki'),
          RM('tsukisute'),
          AM('tokin'),
          RM('tokin'),
          AM('tsukisute'),
          RM('tokin'),
        ]),
        lesson('練習（応用）: 大駒と攻めの判断', [
          appliedIntro('大駒と攻めの判断', '相手の狙いを見てから、大駒を働かせる', [
            { icon: 'shield', title: '狙いを見る', text: '取られて損なら守り、損しないなら攻める' },
            {
              icon: 'star',
              title: '成りこみ',
              text: '成るマスが取られないか、成ったあと何をねらうか',
            },
            { icon: 'bolt', title: '大駒の道', text: '歩を突き捨てて、大駒を前に出す' },
          ]),
          AM('nari'),
          RM('mise'),
          AM('honmono'),
          RM('ryoutori'),
          AM('mise'),
          RM('honmono'),
          AM('junban'),
          RM('nari'),
        ]),
        lesson('第5章のまとめテスト', [
          AM('junban'),
          AM('honmono'),
          AM('uchiFork'),
          AM('tokin'),
          AM('mise'),
          AM('nari'),
          RM('mise'),
          RM('tokin'),
          RM('uchiFork'),
          RM('junban'),
        ]),
      ],
    },
  ],
})

/**
 * ユニットの要点（おさらいの最初のスライド「ここまでのおさらい」に使う）
 * 座学の説明から大事なところを抜き出して、短くまとめたもの。大事な順。lesson はその要点を教えるレッスン（0 始まり）
 */
const CHUBAN_SUMMARIES: Record<number, UnitSummary> = {
  0: {
    headline: '形勢を見て、遊び駒と大駒を働かせる',
    items: [
      { icon: 'check', title: '形勢のものさし', text: '駒の損得・玉の堅さ・働き・手番', lesson: 0 },
      { icon: 'bolt', title: '遊び駒', text: '戦いから遠い駒を、戦いに近づける', lesson: 1 },
      { icon: 'star', title: '大駒の筋', text: 'ふさいでいる駒をどかして筋を通す', lesson: 2 },
      { icon: 'shield', title: '玉の堅さ', text: '玉のまわりの金銀が多いほど堅い', lesson: 0 },
      {
        icon: 'clock',
        title: '狙いを見る',
        text: '取られて損なら守り、損しないなら攻める',
        lesson: 3,
      },
    ],
  },
  1: {
    headline: '次の一手は、相手の応手まで読む',
    items: [
      {
        icon: 'star',
        title: '大駒を成る',
        text: '成る前に、そのマスが取られないかを見る',
        lesson: 0,
      },
      {
        icon: 'shield',
        title: '攻めるか守るか',
        text: '取られて損なら守り、損しないなら攻める',
        lesson: 1,
      },
      { icon: 'check', title: '数の攻め', text: '利いている駒の数をくらべる', lesson: 2 },
    ],
  },
  2: {
    headline: '取る前に、取り返しまで数える',
    items: [
      { icon: 'check', title: '取る順番', text: '取り合いは安い駒から取る', lesson: 0 },
      {
        icon: 'shield',
        title: '本物の狙い',
        text: '安い駒に高い駒をねらわれたら逃げる',
        lesson: 1,
      },
      { icon: 'bolt', title: '持ち駒で両取り', text: '相手の駒2つに利くマスに打つ', lesson: 2 },
    ],
  },
  3: {
    headline: '歩1枚で、相手の形をくずす',
    items: [
      { icon: 'star', title: 'と金', text: '金と同じ動きで、取られても歩1枚', lesson: 0 },
      { icon: 'bolt', title: '叩きの歩', text: '相手の駒の頭に歩を打つ', lesson: 1 },
      { icon: 'check', title: '突き捨て', text: '歩を取らせて、大駒で取り返す', lesson: 2 },
      { icon: 'clock', title: '垂れ歩', text: '一歩手前に打って、と金をねらう', lesson: 0 },
    ],
  },
}

/** コース「中盤の戦い方」（おさらいのレッスン入り） */
export const chubanCourse: CourseSpec = withReviewLessons(chubanBaseCourse, {
  units: CHUBAN_UNITS,
  titles: { 0: 'ここまでのおさらい', 2: 'おさらい: 駒得の技', 3: 'おさらい: 歩の使い方' },
  summaries: CHUBAN_SUMMARIES,
})
