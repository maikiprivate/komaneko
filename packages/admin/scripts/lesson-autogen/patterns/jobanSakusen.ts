/**
 * コース「序盤と作戦」（駒塾 入門 第4章。docs/content-plan/content-plan.md の新20〜24）
 *
 * 章を1つのコース、ユニットをセクション、レッスンをレッスンにする。
 * 7ユニット（解説5・練習2）。解説ユニットは座学（考え方・狙い・駒組みの手順。patterns/jobanLecture.ts・patterns/kangaeLecture.ts）を中心に、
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
 *
 * 少し難しく・数を多く（docs/plans/lesson-volume-up.md の4。第2章・第5章と同じやり方。2027-01-02）:
 * - 指示文は答え（駒・向き・マス）を言わない（jobanPatterns.ts・jobanKangae.ts で書き直した）
 * - 応用・実戦の問題は、両方の玉がある局面をやねうら王で選んだもの（patterns/jobanApplied.ts・jobanBank.json・jobanMine.ts）。
 *   正解はほかのどの手より200点以上よく、正解で負けない。手順は ▲正解 △相手の最善 ▲次の正解 の3手
 * - 新しいユニット「相手の手に応じる」（角交換と打ちこみ・居玉の王手飛車・８筋の受け・棒銀がうまくいかないとき）と
 *   「応用練習とまとめテスト」（応用練習3つ＋第4章のまとめテスト。ハートを使う）を足した
 * - 応用・実戦はコースの乱数を進めないので、足しても基本の問題の局面は変わらない
 */

import type { CourseSpec, LessonStepSpec, Pattern } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import { bankCount, bankPattern } from './jobanApplied'
import type { Concept } from './jobanBank'
import {
  addAttacker4 as addAttacker,
  addDefender4 as addDefender,
  kazuCapture4 as kazuCapture,
  pawnBreak4 as pawnBreak,
  safePromote4 as safePromote,
} from './jobanKangae'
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
import { type FactStep, points } from './komaRulesDiagram'
import { level } from './rule'

const easy = (p: Pattern) => level(p, 1)
const mid = (p: Pattern) => level(p, 2)
const hard = (p: Pattern) => level(p, 3)

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps })

/**
 * 応用・実戦（やねうら王で選んだ、両方の玉がある局面。patterns/jobanApplied.ts）。
 * 局面の数（jobanBank.json）には限りがあり、コースの中で同じ局面は出せないので、
 * 使った数を数え、足りなくなったら代わりの考え方（序盤の局面）か、基本の型の「難」を出す。
 * おさらいのレッスンも同じ型で局面を作り直すので、考え方ごとに RESERVE 個を残す。
 * 代わりになるかは jobanBank.json で決まる（同じ jobanBank.json なら、いつも同じコースになる）
 */
const RESERVE = 2
const used = new Map<string, number>()
function bankOr(
  concepts: Concept[],
  level: 'applied' | 'real',
  mixed: boolean,
  fallback: () => Pattern,
): Pattern {
  for (const c of concepts) {
    const key = `${c}/${level}`
    const n = used.get(key) ?? 0
    if (n < bankCount(c, level) - RESERVE) {
      used.set(key, n + 1)
      return bankPattern(c, level, mixed)
    }
  }
  return fallback()
}

/** 駒を置いた局面の考え方の、基本の型（局面が足りないときの代わり） */
const BASIC: Partial<Record<Concept, () => Pattern>> = {
  kazu: () => hard(kazuCapture),
  tasu: () => hard(addAttacker),
  mamoru: () => hard(addDefender),
  nari: () => hard(safePromote),
  tsuki: () => hard(pawnBreak),
}
/** 序盤の局面の考え方の代わり（近い考え方から順に） */
const OPENING_NEXT: Record<string, Concept[]> = {
  outehisha: ['uchikomi', 'togame'],
  uchikomi: ['outehisha', 'togame'],
  togame: ['uchikomi', 'bogin'],
  uke: ['hachi', 'kakoi', 'bogin'],
  hachi: ['uke', 'kakoi', 'bogin'],
  kakoi: ['uke', 'hachi', 'togame'],
  bogin: ['togame', 'uke'],
}
/** 序盤の局面が足りないときは、棒銀の手順の「難」（棒銀のユニットのあとにだけ出す。順に回す） */
let openingBasic = 0
const OPENING_BASIC = () => hard(bogin([5, 6, 7, 8, 9][openingBasic++ % 5]))

const A = (c: Concept, mixed = false) =>
  bankOr([c], 'applied', mixed, () => bankOr([c], 'real', mixed, BASIC[c] ?? OPENING_BASIC))
const R = (c: Concept, mixed = false) =>
  BASIC[c]
    ? bankOr([c], 'real', mixed, () => bankOr([c], 'applied', mixed, BASIC[c] ?? OPENING_BASIC))
    : bankOr([c, ...(OPENING_NEXT[c] ?? [])], 'real', mixed, OPENING_BASIC)
/** 練習・まとめテスト用（指示文は「次の一手」だけで、考え方を言わない） */
const AM = (c: Concept) => A(c, true)
const RM = (c: Concept) => R(c, true)
/**
 * 前からあるレッスン（序盤の基本・囲い・練習）に足す実戦の問題。その考え方の局面が残っていれば使い、
 * なければ、そのレッスンの型の「難」にする（まだ教えていない考え方の局面で補わない）
 */
const X = (c: Concept, fallback: () => Pattern, mixed = false) =>
  bankOr([c], 'applied', mixed, () => bankOr([c], 'real', mixed, fallback))
const XM = (c: Concept, fallback: () => Pattern) => X(c, fallback, true)

/** 囲いを最後まで組みきる問題（相手も1手ずつ指す。どの駒が足りないかは言わない） */
const kumikiru = (castle: 'mino' | 'fune') =>
  hard(buildCastle(castle, castle === 'mino' ? 4 : 3, { maxPaths: 12, suffix: '-kumikiru' }))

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

/** ユニットの種類（sections と同じ順。L = 解説、P = 練習） */
export const JOBAN_SAKUSEN_UNITS: UnitKind[] = ['L', 'L', 'L', 'L', 'L', 'P', 'P']

/*
 * ユニットは、応用・実戦の局面を使う順（大事な順）に作る。局面の数に限りがあるので、
 * 考え方（その考え方を教えるレッスン）→ まとめテスト → 相手の手に応じる → 応用練習 → 棒銀 → 序盤の基本 → 囲い → 練習 の順に局面を割りあて、
 * 足りなくなったところは基本の型で補う（bankOr）。コースの並びは sections のとおり
 */
const unitKangae: CourseSpec['sections'][number] = {
  // 具体的な戦法（棒銀・第6章の戦法）の前に、攻めと守りの指針を学ぶ。基本の問題は駒を置いただけの局面で、指針だけで正解が決まる。
  // 応用・実戦は、両方の玉がある局面（やねうら王で選んだもの）
  title: '攻めと守りの考え方',
  lessons: [
    lesson('攻める駒と攻めのゴール', [
      ...K.semeMamoriPieces,
      ...K.semeGoal,
      easy(safePromote),
      A('nari'),
      R('nari'),
    ]),
    lesson('数の攻め', [...K.kazuNoSeme, ...K.onajiKazu, easy(kazuCapture), A('kazu'), R('kazu')]),
    lesson('うすい所に攻めを足す', [
      ...K.usuiTokoro,
      ...K.semeWoTasu,
      easy(addAttacker),
      A('tasu'),
      A('tasu'),
      R('tasu'),
    ]),
    lesson('歩で突破口を作る', [
      ...K.fuDeToppa,
      ...K.fuNoMae,
      easy(pawnBreak),
      mid(pawnBreak),
      A('tsuki'),
    ]),
    lesson('守りの考え方', [
      ...K.mamoriWoTasu,
      ...K.gyokuNoMamori,
      easy(addDefender),
      A('mamoru'),
      R('mamoru'),
    ]),
  ],
}

/** 第4章のまとめテスト（ハートを使う）。いちばん大事なので、応用・実戦の局面をいちばん先に割りあてる */
const testLesson = lesson('第4章のまとめテスト', [
  AM('kazu'),
  AM('tasu'),
  AM('mamoru'),
  AM('uchikomi'),
  AM('uke'),
  RM('nari'),
  RM('outehisha'),
  RM('hachi'),
  RM('bogin'),
  RM('togame'),
])

const unitOuji: CourseSpec['sections'][number] = {
  // レビュー（docs/reviews/kojuku-intro-review.md）で足りないと言われた考え方。盤の問題はどれも、初形から指した実戦に近い局面
  title: '相手の手に応じる',
  lessons: [
    lesson('角交換と打ちこみ', [
      ...L.kakuKoukan,
      ...L.kakuUchikomi,
      A('uchikomi'),
      A('uchikomi'),
      R('uchikomi'),
    ]),
    lesson('居玉と王手飛車', [
      ...L.igyokuOuteHisha,
      A('outehisha'),
      A('outehisha'),
      R('outehisha'),
    ]),
    lesson('８筋を守る', [...L.hachiUke, ...L.hachiFu, A('hachi'), A('hachi'), R('hachi')]),
    lesson('棒銀がうまくいかないとき', [
      ...L.boginHashi,
      A('bogin'),
      A('uke'),
      R('bogin'),
      R('uke'),
    ]),
    lesson('相手の手に応じるまとめ', [
      ...L.responseReview,
      A('togame'),
      A('kakoi'),
      R('togame'),
      R('hachi'),
      R('uke'),
    ]),
  ],
}

const unitOuyou: CourseSpec['sections'][number] = {
  title: '応用練習とまとめテスト',
  lessons: [
    lesson('練習（応用）: 攻めと守り', [
      appliedIntro('攻めと守り', '利いている駒を数えて、相手の応手まで読む', [
        { icon: 'check', title: '数の攻め', text: '攻めが多い所は、安い駒から取る' },
        { icon: 'bolt', title: '攻めを足す', text: '同じ数なら、取る前に駒を足す' },
        { icon: 'shield', title: '守りを足す', text: '取られても取り返せる形にする' },
      ]),
      AM('kazu'),
      AM('tasu'),
      AM('mamoru'),
      AM('nari'),
      RM('kazu'),
      RM('tasu'),
      RM('mamoru'),
      RM('tsuki'),
      AM('kazu'),
    ]),
    lesson('練習（応用）: 序盤のすき', [
      appliedIntro('序盤のすき', '相手の手のすきを見のがさない', [
        { icon: 'bolt', title: '角の打ちこみ', text: '2つの駒に利くマスをさがす' },
        { icon: 'star', title: '王手飛車', text: '居玉と飛車の並びをねらう' },
        { icon: 'check', title: 'とがめる', text: 'ただで取れる駒・両取りを見のがさない' },
      ]),
      AM('togame'),
      AM('uchikomi'),
      AM('outehisha'),
      AM('bogin'),
      RM('togame'),
      RM('uchikomi'),
      RM('outehisha'),
      RM('bogin'),
      AM('togame'),
    ]),
    lesson('練習（応用）: 受けと棒銀', [
      appliedIntro('受けと棒銀', '攻める前に、相手のねらいを先に見る', [
        { icon: 'shield', title: '８筋の受け', text: '飛車の利きをふさいで受ける' },
        { icon: 'check', title: '囲いの途中', text: 'ねらわれたら、囲いより受けが先' },
        { icon: 'bolt', title: '棒銀', text: '相手の手に合わせて手順を変える' },
      ]),
      AM('uke'),
      AM('hachi'),
      AM('kakoi'),
      AM('bogin'),
      RM('uke'),
      RM('hachi'),
      RM('kakoi'),
      RM('bogin'),
      AM('hachi'),
    ]),
    testLesson,
  ],
}

const unitBogin: CourseSpec['sections'][number] = {
  title: '棒銀',
  lessons: [
    lesson('棒銀ってなに？', [
      ...L.boginIntro,
      ...L.boginPawn,
      easy(bogin(0)),
      mid(bogin(1)),
      A('bogin'),
    ]),
    lesson('銀を前に出す', [
      ...L.boginSilver,
      easy(bogin(2)),
      mid(bogin(3)),
      mid(bogin(4)),
      R('bogin'),
    ]),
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
      R('bogin'),
    ]),
  ],
}

const unitKihon: CourseSpec['sections'][number] = {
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
      X('outehisha', () => hard(ouAwayIbisha)),
    ]),
    lesson('玉と飛車は離す', [
      ...L.ouHishaIbisha,
      ...L.ouHishaFuribisha,
      mid(ouAwayIbisha),
      hard(ouAwayFuribisha),
      X('outehisha', () => hard(ouAwayFuribisha)),
    ]),
    lesson('序盤の基本のまとめ', [
      ...L.jobanReview,
      mid(kakumichi),
      mid(hishasaki('second')),
      hard(ouAwayIbisha),
      hard(ouAwayFuribisha),
      X('togame', () => hard(kakumichi)),
    ]),
  ],
}

const unitKakoi: CourseSpec['sections'][number] = {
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
      kumikiru('mino'),
      X('kakoi', () => hard(buildCastle('mino', 3))),
    ]),
    lesson('舟囲いの形', [
      ...L.funeShape,
      ...L.funeGood,
      easy(buildCastle('fune', 1)),
      mid(buildCastle('fune', 2)),
      kumikiru('fune'),
    ]),
    lesson('美濃と舟をくらべる', [
      ...L.castleCompare,
      mid(buildCastle('fune', 2)),
      mid(buildCastle('mino', 2)),
      hard(buildCastle('fune', 3)),
      X('kakoi', () => hard(buildCastle('mino', 3))),
      X('uke', () => hard(buildCastle('fune', 3))),
    ]),
    lesson('矢倉と穴熊（紹介）', [...L.yaguraIntro, ...L.anagumaIntro, ...L.castleFarewell]),
  ],
}

const unitRenshu: CourseSpec['sections'][number] = {
  title: '練習: 序盤の次の一手',
  lessons: [
    lesson('練習: 序盤の基本', [
      mid(kakumichi),
      mid(hishasaki('first')),
      mid(ouAwayIbisha),
      hard(ouAwayFuribisha),
      XM('togame', () => hard(kakumichi)),
      XM('outehisha', () => hard(ouAwayIbisha)),
      XM('uke', () => hard(ouAwayFuribisha)),
      XM('togame', () => hard(hishasaki('second'))),
      XM('outehisha', () => hard(ouAwayIbisha)),
      XM('uchikomi', () => hard(kakumichi)),
    ]),
    lesson('練習: 玉を囲う', [
      mid(buildCastle('mino', 1)),
      mid(buildCastle('fune', 2)),
      kumikiru('fune'),
      kumikiru('mino'),
      XM('kakoi', () => kumikiru('mino')),
      XM('uke', () => hard(buildCastle('fune', 3))),
      XM('kakoi', () => hard(buildCastle('mino', 3))),
      XM('hachi', () => hard(buildCastle('fune', 3))),
      XM('uke', () => hard(buildCastle('mino', 2))),
      XM('kakoi', () => hard(buildCastle('fune', 3))),
    ]),
    lesson('練習: 棒銀の手順', [
      mid(bogin(3)),
      hard(bogin(5)),
      hard(bogin(7)),
      hard(bogin(9)),
      XM('bogin', () => hard(bogin(8))),
      XM('bogin', () => hard(bogin(6))),
      XM('hachi', () => hard(bogin(7))),
      XM('bogin', () => hard(bogin(4))),
      XM('togame', () => hard(bogin(9))),
      XM('uke', () => hard(bogin(8))),
    ]),
    lesson('練習: 囲いと棒銀', [
      mid(buildCastle('fune', 2)),
      mid(bogin(1)),
      hard(bogin(8)),
      hard(buildCastle('mino', 3)),
      XM('kakoi', () => hard(buildCastle('mino', 3))),
      XM('bogin', () => hard(bogin(6))),
      XM('uchikomi', () => hard(bogin(5))),
      XM('uke', () => hard(buildCastle('fune', 3))),
      XM('outehisha', () => hard(bogin(9))),
      XM('hachi', () => hard(bogin(7))),
    ]),
    lesson('練習: 攻めと守り', [
      mid(kazuCapture),
      mid(addAttacker),
      mid(pawnBreak),
      mid(addDefender),
      XM('kazu', () => hard(kazuCapture)),
      XM('tasu', () => hard(addAttacker)),
      XM('mamoru', () => hard(addDefender)),
      XM('nari', () => hard(safePromote)),
      XM('tsuki', () => hard(pawnBreak)),
      XM('kazu', () => hard(kazuCapture)),
    ]),
    lesson('練習: 次の一手のまとめ', [
      mid(kakumichi),
      mid(bogin(6)),
      hard(buildCastle('mino', 2)),
      hard(buildCastle('fune', 2)),
      XM('togame', () => hard(ouAwayIbisha)),
      XM('hachi', () => hard(bogin(7))),
      XM('outehisha', () => hard(ouAwayFuribisha)),
      XM('uchikomi', () => hard(bogin(8))),
      XM('kazu', () => hard(kazuCapture)),
      XM('tasu', () => hard(addAttacker)),
    ]),
  ],
}

export const jobanSakusenBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第4章なので order 4（第3章「損をしない」の次）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に、その order が空いているか確かめること（空いていなければ、取り込む JSON の order を変える）
  courseOrder: 4,
  courseTitle: '序盤と作戦',
  courseDescription:
    '序盤ですること（角道・飛車先・玉を囲う理由・玉と飛車を離す）、美濃囲いと舟囲いの形と組み方（矢倉・穴熊は紹介）、棒銀で２筋を破って飛車を成りこむ手順、角交換・王手飛車・８筋の受けなど相手の手に応じる指し方を学ぶ、入門の第4章',
  sections: [unitKihon, unitKakoi, unitKangae, unitBogin, unitOuji, unitRenshu, unitOuyou],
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
  4: {
    headline: '指す前に、相手のねらいを先に読む',
    items: [
      { icon: 'bolt', title: '角交換', text: '角を打ちこまれるすきを作らない', lesson: 0 },
      { icon: 'shield', title: '居玉の王手飛車', text: '先に玉を囲って、飛車から離す', lesson: 1 },
      { icon: 'check', title: '８筋の受け', text: '７七角・７八金・８七歩で受ける', lesson: 2 },
      { icon: 'star', title: '端の歩', text: '１四歩を突かれたら、１五銀は出られない', lesson: 3 },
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
    4: 'おさらい: 棒銀と相手の手',
  },
  summaries: JOBAN_SAKUSEN_SUMMARIES,
})
