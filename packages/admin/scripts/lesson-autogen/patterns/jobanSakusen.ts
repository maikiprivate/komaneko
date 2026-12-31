/**
 * コース「序盤と作戦」（駒塾 入門 第4章。docs/content-plan/content-plan.md の新20〜24）
 *
 * 章を1つのコース、ユニットをセクション、レッスンをレッスンにする。
 * 5ユニット（解説4・練習1）。解説ユニットは座学（考え方・狙い・駒組みの手順。patterns/jobanLecture.ts・patterns/kangaeLecture.ts）を中心に、
 * 説明・クイズ・指す問題を混ぜる。練習ユニット（新24）は指す問題だけ。
 * 攻めと守りの考え方（新22）は、具体的な戦法（棒銀・第6章）の前に置く（オーナーの指示）。指す問題は駒を置いただけの局面で、
 * 指針だけで正解が決まる（patterns/kangaePatterns.ts）。棒銀では、その指針を「数の攻めにゃ」のように一言ずつ振り返る。
 *
 * 講師役の意見（docs/content-plan/teacher-feedback.md）から:
 *   - 玉を囲う理由（居玉が怖いこと、玉飛接近すべからず）を、囲いより先に教える
 *   - 囲いは美濃と舟の2つに絞る。矢倉・穴熊は紹介だけ（指す問題を出さない）
 *   - 棒銀は序盤の基本と囲いのすぐ後。銀を３八→２七→２六と進め、１五銀から２筋を破り、銀を捨てても飛車を成りこむ
 *   - 囲いを組む練習は、序盤の次の一手に混ぜる
 * 指す問題の局面は、初期配置から合法手を指して作る（patterns/joban.ts）。手順は定跡どおり（patterns/jobanPatterns.ts）。
 * 各レッスンの指す問題は 易（★）→ 難（★★★）の順。
 * 座学の決まり（lectureRules.ts）: 新しいことの説明の直後にクイズを2〜3問。1レッスンは5〜10ステップ。
 * 指す問題のないレッスン（矢倉と穴熊の紹介）はハートを使わない（@komaneko/shared の lessonUsesHearts）。
 * 解説ユニットの3レッスン目のあとに、おさらい（復習）のレッスンを1つずつ入れる（review.ts の withReviewLessons）。
 * クイズの正解の位置は balanceAnswers でコース全体をならす。
 */

import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import * as L from './jobanLecture'
import {
  bogin,
  buildCastle,
  hishasaki,
  kakumichi,
  ouAwayFuribisha,
  ouAwayIbisha,
} from './jobanPatterns'
import * as K from './kangaeLecture'
import { addAttacker, addDefender, kazuCapture, pawnBreak, safePromote } from './kangaePatterns'
import { level } from './rule'

const easy = (p: Pattern) => level(p, 1)
const mid = (p: Pattern) => level(p, 2)
const hard = (p: Pattern) => level(p, 3)

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps })

/** ユニットの種類（sections と同じ順。L = 解説、P = 練習） */
export const JOBAN_SAKUSEN_UNITS: UnitKind[] = ['L', 'L', 'L', 'L', 'P']

export const jobanSakusenBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第4章なので order 4（第3章「損をしない」の次）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に、その order が空いているか確かめること（空いていなければ、取り込む JSON の order を変える）
  courseOrder: 4,
  courseTitle: '序盤と作戦',
  courseDescription:
    '序盤ですること（角道・飛車先・玉を囲う理由・玉と飛車を離す）、美濃囲いと舟囲いの形と組み方（矢倉・穴熊は紹介）、棒銀で２筋を破って飛車を成りこむ手順を学ぶ、入門の第4章',
  sections: [
    {
      title: '序盤の基本と玉を囲う理由',
      lessons: [
        lesson('序盤ですること', [
          ...L.jobanIntro,
          ...L.kakumichiIntro,
          easy(kakumichi),
          mid(kakumichi),
        ]),
        lesson('飛車先の歩と戦型', [
          ...L.hishasakiIntro,
          ...L.senkeiIntro,
          easy(hishasaki('first')),
          mid(hishasaki('second')),
        ]),
        lesson('居玉は危ない', [
          ...L.igyokuIntro,
          ...L.kakouIntro,
          mid(ouAwayIbisha),
          mid(ouAwayIbisha),
        ]),
        lesson('玉と飛車は離す', [
          ...L.ouHishaIbisha,
          ...L.ouHishaFuribisha,
          mid(ouAwayIbisha),
          hard(ouAwayFuribisha),
        ]),
        lesson('序盤の基本のまとめ', [
          ...L.jobanReview,
          mid(kakumichi),
          mid(hishasaki('second')),
          hard(ouAwayIbisha),
          hard(ouAwayFuribisha),
        ]),
      ],
    },
    {
      title: '美濃囲いと舟囲い',
      lessons: [
        lesson('美濃囲いの形', [
          ...L.minoShape,
          ...L.minoGood,
          easy(buildCastle('mino', 1)),
          mid(buildCastle('mino', 1)),
        ]),
        lesson('美濃囲いを組む', [
          ...L.minoSide,
          mid(buildCastle('mino', 2)),
          mid(buildCastle('mino', 2)),
          hard(buildCastle('mino', 3)),
        ]),
        lesson('舟囲いの形', [
          ...L.funeShape,
          ...L.funeGood,
          easy(buildCastle('fune', 1)),
          mid(buildCastle('fune', 2)),
        ]),
        lesson('美濃と舟をくらべる', [
          ...L.castleCompare,
          mid(buildCastle('fune', 2)),
          mid(buildCastle('mino', 2)),
          hard(buildCastle('fune', 3)),
        ]),
        lesson('矢倉と穴熊（紹介）', [...L.yaguraIntro, ...L.anagumaIntro, ...L.castleFarewell]),
      ],
    },
    {
      // 具体的な戦法（棒銀・第6章の戦法）の前に、攻めと守りの指針を学ぶ。指す問題は駒を置いただけの局面で、指針だけで正解が決まる
      title: '攻めと守りの考え方',
      lessons: [
        lesson('攻める駒と攻めのゴール', [
          ...K.semeMamoriPieces,
          ...K.semeGoal,
          easy(safePromote),
          mid(safePromote),
          hard(safePromote),
        ]),
        lesson('数の攻め', [
          ...K.kazuNoSeme,
          ...K.onajiKazu,
          easy(kazuCapture),
          mid(kazuCapture),
          hard(kazuCapture),
        ]),
        lesson('うすい所に攻めを足す', [
          ...K.usuiTokoro,
          ...K.semeWoTasu,
          easy(addAttacker),
          mid(addAttacker),
          hard(addAttacker),
        ]),
        lesson('歩で突破口を作る', [
          ...K.fuDeToppa,
          ...K.fuNoMae,
          easy(pawnBreak),
          mid(pawnBreak),
          hard(pawnBreak),
        ]),
        lesson('守りの考え方', [
          ...K.mamoriWoTasu,
          ...K.gyokuNoMamori,
          easy(addDefender),
          mid(addDefender),
          hard(addDefender),
        ]),
      ],
    },
    {
      title: '棒銀',
      lessons: [
        lesson('棒銀ってなに？', [...L.boginIntro, ...L.boginPawn, easy(bogin(0)), mid(bogin(1))]),
        lesson('銀を前に出す', [...L.boginSilver, easy(bogin(2)), mid(bogin(3)), mid(bogin(4))]),
        lesson('攻めの数と２四歩', [
          ...L.boginCount,
          ...L.boginBreak,
          mid(bogin(5)),
          mid(bogin(6)),
          hard(bogin(7)),
        ]),
        lesson('銀を捨てて龍を作る', [
          ...L.boginSacrifice,
          ...L.boginRyu,
          mid(bogin(8)),
          hard(bogin(9)),
        ]),
        lesson('棒銀のまとめ', [
          ...L.boginMistakes,
          mid(bogin(3)),
          mid(bogin(5)),
          hard(bogin(8)),
          hard(bogin(9)),
        ]),
      ],
    },
    {
      title: '練習: 序盤の次の一手',
      lessons: [
        lesson('練習: 序盤の基本', [
          mid(kakumichi),
          mid(hishasaki('first')),
          mid(ouAwayIbisha),
          mid(ouAwayFuribisha),
          hard(ouAwayIbisha),
          hard(ouAwayFuribisha),
        ]),
        lesson('練習: 玉を囲う', [
          mid(buildCastle('mino', 1)),
          mid(buildCastle('fune', 1)),
          mid(buildCastle('mino', 2)),
          hard(buildCastle('fune', 2)),
          hard(buildCastle('mino', 3)),
        ]),
        lesson('練習: 棒銀の手順', [
          mid(bogin(2)),
          mid(bogin(3)),
          mid(bogin(4)),
          hard(bogin(5)),
          hard(bogin(6)),
          hard(bogin(7)),
        ]),
        lesson('練習: 囲いと棒銀', [
          mid(buildCastle('fune', 2)),
          mid(bogin(1)),
          mid(buildCastle('mino', 2)),
          hard(bogin(8)),
          hard(buildCastle('fune', 3)),
          hard(bogin(9)),
        ]),
        lesson('練習: 攻めと守り', [
          mid(kazuCapture),
          mid(addAttacker),
          mid(pawnBreak),
          mid(addDefender),
          hard(safePromote),
          hard(kazuCapture),
        ]),
        lesson('練習: 次の一手のまとめ', [
          mid(kakumichi),
          mid(ouAwayFuribisha),
          mid(bogin(6)),
          hard(buildCastle('mino', 2)),
          hard(bogin(7)),
          hard(buildCastle('fune', 2)),
        ]),
      ],
    },
  ],
})

/**
 * ユニットの要点（おさらいの最初のスライド「ここまでのおさらい」に使う）
 * 座学の説明から大事なところを抜き出して、短くまとめたもの。大事な順。lesson はその要点を教えるレッスン（0 始まり）
 */
const JOBAN_SAKUSEN_SUMMARIES: Record<number, UnitSummary> = {
  0: {
    headline: '大駒の道を開けて、玉は飛車と反対に囲う',
    items: [
      {
        icon: 'bolt',
        title: '角道と飛車先',
        text: '７六歩で角道、２六歩で飛車先を伸ばす',
        lesson: 0,
      },
      {
        icon: 'check',
        title: '居飛車と振り飛車',
        text: '飛車が２筋のままなら居飛車、振れば振り飛車',
        lesson: 1,
      },
      { icon: 'shield', title: '居玉は危ない', text: '玉を動かして、金銀で囲う', lesson: 2 },
      { icon: 'star', title: '玉と飛車は離す', text: '居飛車は左、振り飛車は右に囲う', lesson: 3 },
    ],
  },
  1: {
    headline: '振り飛車は美濃、居飛車は舟',
    items: [
      {
        icon: 'shield',
        title: '美濃囲い',
        text: '玉２八・銀３八・金４九と５八。端と玉の頭が弱点',
        lesson: 0,
      },
      { icon: 'check', title: '美濃の弱点', text: '端と玉の頭（真上）', lesson: 0 },
      {
        icon: 'bolt',
        title: '舟囲い',
        text: '玉７八・金６九と５八。早く組めて、上が薄い',
        lesson: 2,
      },
      { icon: 'star', title: '矢倉と穴熊', text: '固いが、組むのに手数がかかる', lesson: 4 },
    ],
  },
  2: {
    headline: '数で勝つ所を攻め、攻められた所は守りを足す',
    items: [
      {
        icon: 'bolt',
        title: '数の攻め',
        text: '利いている駒を数え、攻めが多ければ突破できる',
        lesson: 1,
      },
      {
        icon: 'check',
        title: 'うすい所をねらう',
        text: '守りが少ない所に、攻めの駒を足す',
        lesson: 2,
      },
      { icon: 'star', title: '攻めのゴール', text: '大駒を成りこむか、駒得をする', lesson: 0 },
      { icon: 'shield', title: '守りの駒を足す', text: '取られても取り返せる形にする', lesson: 4 },
      { icon: 'clock', title: '歩で突破口', text: '取り返せる所で、歩をぶつける', lesson: 3 },
    ],
  },
  3: {
    headline: '銀と飛車で２筋を破り、龍を作る',
    items: [
      { icon: 'bolt', title: '銀の通り道', text: '３八→２七→２六→１五と進める', lesson: 1 },
      { icon: 'check', title: '攻めの数', text: '守りより多い駒で、２四をねらう', lesson: 2 },
      { icon: 'star', title: '銀を捨てて突破', text: '金と取りかえて、飛車が龍に成る', lesson: 3 },
    ],
  },
}

/** コース「序盤と作戦」（おさらいのレッスン入り） */
export const jobanSakusenCourse: CourseSpec = withReviewLessons(jobanSakusenBaseCourse, {
  units: JOBAN_SAKUSEN_UNITS,
  titles: {
    0: 'ここまでのおさらい',
    1: 'おさらい: 序盤と囲い',
    2: 'おさらい: 囲いと考え方',
    3: 'おさらい: 考え方と棒銀',
  },
  summaries: JOBAN_SAKUSEN_SUMMARIES,
})
