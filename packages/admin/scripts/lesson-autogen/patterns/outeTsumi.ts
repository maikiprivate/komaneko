/**
 * コース「王手と詰み」（駒塾 入門 第2章。docs/content-plan/content-plan.md の新10〜14）
 *
 * 章を1つのコース、ユニットをセクション、レッスンをレッスンにする。
 * 5ユニット（解説4・練習1）。解説ユニットは 説明・クイズ・指す問題を混ぜる（座学は patterns/outeTsumiLecture.ts）。
 * 練習ユニット（新12）は指す問題だけ（1手詰めの 金・銀・頭金）。
 *
 * 指す問題は「勝ち方の基本」と同じ型（王手のかわし方・1手詰め）と、第1章の型（王手をかける・打ち歩詰め）を使う。
 * 1手詰めの正解は、合法手を全部指して詰む手を全部集めたもの（手で書かない）。合法手には打ち歩詰めの手が入らない。
 * 第1章で、駒の動き・取る・打つ・成る・反則は習った前提。手筋や囲いは使わない。
 * 各レッスンの指す問題は 易（★）→ 難（★★★）の順。
 * 座学の決まり（lectureRules.ts）: 新しいことの説明の直後にクイズを2〜3問。1レッスンは5〜10ステップ。
 * クイズの正解の位置は balanceAnswers でコース全体をならす。
 *
 * 少し難しく・数を多く（docs/plans/lesson-volume-up.md。第2章から）:
 * - 応用・実戦の問題（patterns/outeTsumiApplied.ts。Pattern.level が applied / real）を足す。いままでの問題（基本）は変えない
 *   （応用・実戦はコースの乱数を進めない。generator.ts の generateCourse）
 * - 解説レッスン（まとめを除く。10ステップ未満）の最後の指す問題のあとに、応用を1問
 * - 練習ユニットのレッスンは 6問 → 9問（応用2・実戦1を足す。実戦は囲いの3手詰め）
 * - 新しいユニット「応用練習とまとめテスト」: 応用練習3つ（要点スライド1枚＋盤の問題8問。応用5・実戦3）と、
 *   章末テスト「第2章のまとめテスト」（盤の問題10問。応用6・実戦4。ハートを使う）
 * - おさらい（ハートを使わない）を、解説ユニットに入れる（review.ts の withReviewLessons）。
 *   「勝負の決まり方」はもう6レッスンあるので入れない（1ユニットは4〜6レッスン。lectureRules.ts）
 */

import { type CourseSpec, type LessonStepSpec, type Pattern, isLectureStep } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import {
  outeAigoma,
  outeCapture,
  outeEscape,
  outeGive,
  uchifuzume,
  uchifuzumeMate,
} from './basicRules'
import { type FactStep, points } from './komaRulesDiagram'
import {
  mateAtamaKinDrop,
  mateAtamaKinMove,
  mateFromMate3,
  mateGin,
  mateHaraKin,
} from './mateTemplates'
import {
  apEvadeAigoma,
  apEvadeAny,
  apEvadeCapture,
  apEvadeEscape,
  apMateAtamaKin,
  apMateBoard,
  apMateDiscovered,
  apMateGin,
  apMateHaraKin,
  apMateHi,
  apMateKaku,
  apMateKei,
  apMateKinSide,
  apMateKyo,
  apMateRyu,
  apMateShiriKin,
  apMateTsukiFu,
  apMateUchifu,
  apMateUma,
  doubleCheckEvade,
  kifuDou,
  mate3Intro,
  midEvadeCapture,
  midEvadeEscape,
  moveAigomaEvade,
  realEvade,
  realMate,
} from './outeTsumiApplied'
import * as L from './outeTsumiLecture'
import { kifuMove } from './outeTsumiPatterns'
import { level } from './rule'
import { mateKinDrop, mateShiriKin, outeEscapeOne, withinSet } from './winningPatterns'

// どの問題も、駒1組（飛車2枚・角2枚…）より多い駒を出さない
const easy = (p: Pattern) => level(withinSet(p), 1)
const mid = (p: Pattern) => level(withinSet(p), 2)
const hard = (p: Pattern) => level(withinSet(p), 3)

/**
 * 座学の図の範囲（段・筋）を、玉のほかの駒が全部見えるまで広げる。
 * 遠くの玉（王手をかける問題の自分の玉・かわし方の問題の相手の玉）は見せなくてよいが、
 * 王手している飛車などが範囲の外だと、盤の図に出ない
 */
function fitDiagram(step: LessonStepSpec): LessonStepSpec {
  if (!isLectureStep(step)) return step
  const diagram = step.content.diagram
  if (!diagram?.range) return step
  const r = { ...diagram.range }
  diagram.sfen
    .split(' ')[0]
    .split('/')
    .forEach((row, i) => {
      let file = 9
      for (const ch of row.replace(/\+/g, '')) {
        if (/\d/.test(ch)) {
          file -= Number(ch)
          continue
        }
        if (ch.toLowerCase() !== 'k') {
          r.fileMin = Math.min(r.fileMin, file)
          r.fileMax = Math.max(r.fileMax, file)
          r.rankMin = Math.min(r.rankMin, i + 1)
          r.rankMax = Math.max(r.rankMax, i + 1)
        }
        file--
      }
    })
  return {
    ...step,
    content: { ...step.content, diagram: { ...diagram, range: r } },
  } as LessonStepSpec
}

const lesson = (title: string, steps: LessonStepSpec[]) => ({ title, steps: steps.map(fitDiagram) })

/** 応用練習の最初の要点スライド（新しいことは教えないので wrap） */
const appliedIntro = (
  title: string,
  headline: string,
  items: { icon: 'bolt' | 'shield' | 'check' | 'clock' | 'star'; title: string; text: string }[],
  text = 'ここからは少しむずかしい問題にゃ。まぎれの手に気をつけて、よく読むにゃ！',
): FactStep => ({
  ...points(title, text, headline, items),
  role: 'wrap',
})

/** ユニットの種類（sections と同じ順。L = 解説、P = 練習） */
export const OUTE_TSUMI_UNITS: UnitKind[] = ['L', 'L', 'L', 'P', 'L', 'L', 'L', 'P']

export const outeTsumiBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第2章なので order 2（第1章「駒とルール」の次）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に、その order が空いているか確かめること
  courseOrder: 2,
  courseTitle: '王手と詰み',
  courseDescription:
    '王手と3つのかわし方（逃げる・取る・合駒）、詰みとは何か、頭金・腹金・尻金・銀の1手詰め、打ち歩詰め・千日手・投了などの勝負の決まり方、棋譜の読み方と対局の流れを学ぶ、入門の第2章',
  sections: [
    {
      title: '王手と3つのかわし方',
      lessons: [
        lesson('王手をかける', [...L.outeIntro, easy(outeGive), ...L.outeThreeWays, mid(outeGive)]),
        lesson('逃げる', [
          ...L.nigeIntro,
          easy(outeEscape),
          mid(outeEscape),
          ...L.nigeCheck,
          hard(outeEscapeOne),
          apEvadeEscape,
        ]),
        lesson('取る', [
          ...L.toruIntro,
          mid(outeCapture),
          mid(outeCapture),
          ...L.toruCheck,
          apEvadeCapture,
        ]),
        lesson('合駒', [
          ...L.aigomaIntro,
          easy(outeAigoma),
          ...L.aigomaKei,
          mid(outeAigoma),
          apEvadeAigoma,
        ]),
      ],
    },
    {
      title: 'いろいろな王手とかわし方',
      lessons: [
        lesson('かわし方のまとめ', [
          ...L.outeReview,
          mid(outeCapture),
          mid(outeAigoma),
          hard(outeEscapeOne),
        ]),
        lesson('両王手・開き王手・移動合', [
          ...L.iroiroOute,
          doubleCheckEvade,
          doubleCheckEvade,
          doubleCheckEvade,
          apMateDiscovered,
          apMateDiscovered,
        ]),
        lesson('練習（中くらい）: かわし方を選ぶ', [
          appliedIntro(
            'かわし方を選ぶ',
            '取る・合駒・逃げるを全部くらべる',
            [
              { icon: 'star', title: '取れる？', text: '取ったあと、取り返されないか見る' },
              { icon: 'shield', title: '合駒できる？', text: '盤の駒を動かす合駒もある' },
              { icon: 'bolt', title: '逃げられる？', text: '逃げた先で駒を取られないか見る' },
            ],
            'まずは駒の少ない形で、かわし方を選ぶ練習にゃ。',
          ),
          midEvadeEscape,
          moveAigomaEvade,
          midEvadeCapture,
          midEvadeEscape,
          moveAigomaEvade,
          midEvadeCapture,
          midEvadeEscape,
        ]),
      ],
    },
    {
      title: '詰みとは・1手詰め',
      lessons: [
        lesson('詰みとは', [
          ...L.tsumiIntro,
          ...L.tsumiExample,
          ...L.tsumiHowTo,
          easy(mateAtamaKinDrop),
        ]),
        lesson('頭金', [
          ...L.atamaKinIntro,
          easy(mateAtamaKinDrop),
          mid(mateAtamaKinDrop),
          ...L.atamaKinSupport,
          mid(mateAtamaKinMove),
          apMateAtamaKin,
        ]),
        lesson('腹金・尻金', [
          ...L.haraKinIntro,
          mid(mateHaraKin),
          ...L.shiriKinIntro,
          mid(mateShiriKin),
          hard(mateKinDrop),
          apMateKinSide,
        ]),
        lesson('銀で詰ます', [
          ...L.ginIntro,
          mid(mateGin),
          ...L.ginSide,
          mid(mateGin),
          hard(mateGin),
          apMateGin,
        ]),
        lesson('詰みを見つけるコツ', [
          ...L.tsumiTips,
          mid(mateAtamaKinMove),
          mid(mateHaraKin),
          hard(mateKinDrop),
          apMateBoard,
          ...L.tsumiTipsAfter,
        ]),
      ],
    },
    {
      title: '練習: 1手詰め①',
      lessons: [
        lesson('練習: 頭金', [
          easy(mateAtamaKinDrop),
          easy(mateAtamaKinDrop),
          mid(mateAtamaKinMove),
          mid(mateAtamaKinMove),
          hard(mateKinDrop),
          hard(mateKinDrop),
          apMateAtamaKin,
          apMateKinSide,
          realMate,
        ]),
        lesson('練習: 腹金・尻金', [
          mid(mateHaraKin),
          mid(mateHaraKin),
          mid(mateShiriKin),
          mid(mateShiriKin),
          hard(mateKinDrop),
          hard(mateKinDrop),
          apMateKinSide,
          apMateKinSide,
          realMate,
        ]),
        lesson('練習: 銀', [
          mid(mateGin),
          mid(mateGin),
          mid(mateGin),
          hard(mateGin),
          hard(mateGin),
          hard(mateGin),
          apMateGin,
          apMateGin,
          realMate,
        ]),
        lesson('練習: 金と銀', [
          mid(mateAtamaKinDrop),
          mid(mateHaraKin),
          mid(mateGin),
          mid(mateShiriKin),
          hard(mateGin),
          hard(mateKinDrop),
          apMateKinSide,
          apMateGin,
          realMate,
        ]),
        lesson('練習: 1手詰めのまとめ', [
          mid(mateAtamaKinMove),
          mid(mateHaraKin),
          mid(mateGin),
          hard(mateShiriKin),
          hard(mateKinDrop),
          hard(mateFromMate3),
          apMateBoard,
          apMateAtamaKin,
          realMate,
        ]),
      ],
    },
    {
      title: '練習: 1手詰め②と3手詰め',
      lessons: [
        lesson('練習: 腹金と尻金', [
          appliedIntro(
            '腹金と尻金',
            '頭金が使えないときは、横かうしろから',
            [
              { icon: 'bolt', title: '腹金', text: '玉の真横に金を置く' },
              { icon: 'star', title: '尻金', text: '玉のすぐうしろに金を置く' },
              { icon: 'check', title: 'ささえを見る', text: '玉で取られない金か確かめる' },
            ],
            '腹金と尻金を、しっかり練習するにゃ。',
          ),
          apMateHaraKin,
          apMateHaraKin,
          apMateHaraKin,
          apMateShiriKin,
          apMateShiriKin,
          apMateShiriKin,
          realMate,
          realMate,
        ]),
        lesson('練習: 飛・角・桂で詰ます', [
          appliedIntro(
            '飛・角・桂で詰ます',
            '遠くから利く駒、跳ぶ駒でも詰ませられる',
            [
              { icon: 'bolt', title: '飛車', text: 'たて・横に遠くまで利く' },
              { icon: 'star', title: '角', text: 'ななめに遠くまで利く' },
              { icon: 'shield', title: '桂', text: '駒を跳びこえて王手する' },
            ],
            '金・銀のほかの駒でも、詰ませる練習にゃ。',
          ),
          apMateHi,
          apMateHi,
          apMateHi,
          apMateKaku,
          apMateKaku,
          apMateKaku,
          apMateKei,
          apMateKei,
          apMateKei,
        ]),
        lesson('練習: 香・龍・馬で詰ます', [
          appliedIntro(
            '香・龍・馬で詰ます',
            '成った大駒は、とくに強い',
            [
              { icon: 'bolt', title: '香', text: 'まっすぐ前に遠くまで利く' },
              { icon: 'star', title: '龍', text: '飛車の動き＋ななめに1マス' },
              { icon: 'shield', title: '馬', text: '角の動き＋たて・横に1マス' },
            ],
            '香・龍・馬でも、詰ませる練習にゃ。',
          ),
          apMateKyo,
          apMateKyo,
          apMateKyo,
          apMateRyu,
          apMateRyu,
          apMateRyu,
          apMateUma,
          apMateUma,
          apMateUma,
        ]),
        lesson('3手詰めの入り口', [...L.mate3Start, mate3Intro, mate3Intro, mate3Intro]),
        lesson('練習: 3手詰め', [
          appliedIntro(
            '3手詰め',
            '王手 → 相手の応手 → 詰み',
            [
              { icon: 'bolt', title: '追いこむ', text: '王手で玉を逃げ道の少ない所へ' },
              { icon: 'star', title: '捨てる', text: 'わざと取らせて、玉を呼びこむ' },
              { icon: 'check', title: '全部読む', text: '相手のどの応手にも詰むか' },
            ],
            '3手詰めを、たくさん解くにゃ。',
          ),
          mate3Intro,
          mate3Intro,
          mate3Intro,
          mate3Intro,
          realMate,
          realMate,
          realMate,
          realMate,
          realMate,
        ]),
      ],
    },
    {
      title: '勝負の決まり方',
      lessons: [
        lesson('打ち歩詰め', [...L.uchifuIntro, ...L.uchifuCheckOk, mid(uchifuzume), apMateUchifu]),
        lesson('突いた歩の詰み', [
          ...L.tsukiFuIntro,
          mid(uchifuzumeMate),
          mid(uchifuzume),
          apMateTsukiFu,
          apMateTsukiFu,
          apMateTsukiFu,
        ]),
        lesson('千日手', L.sennichite),
        lesson('入玉と持将棋', L.jishogi),
        lesson('投了と「負けました」', L.touryo),
        lesson('勝負の決まり方のまとめ', [
          ...L.rulesReview,
          mid(uchifuzume),
          mid(uchifuzumeMate),
          ...L.rulesReviewAfter,
        ]),
      ],
    },
    {
      title: 'はじめての一局',
      lessons: [
        lesson('対局の流れ', L.flow),
        lesson('棋譜の読み方', [...L.kifuIntro, ...L.kifuRead, ...L.kifuMarks]),
        lesson('棋譜どおりに指す', [
          ...L.kifuPlayLecture,
          easy(kifuMove),
          mid(kifuMove),
          L.kifuPlayQuiz,
          mid(kifuMove),
          hard(kifuMove),
          kifuDou,
        ]),
        lesson('対局の心得', L.manners),
        lesson('駒猫と対局してみよう', L.firstGame),
      ],
    },
    {
      title: '応用練習とまとめテスト',
      lessons: [
        lesson('練習（応用）: かわし方を選ぶ', [
          appliedIntro('かわし方を選ぶ', '取る・合駒・逃げるを全部くらべる', [
            {
              icon: 'star',
              title: '取る手は取り返されない？',
              text: '取ったあとに、相手の駒が取り返せないか見る',
            },
            {
              icon: 'shield',
              title: '合駒は守られている？',
              text: '打った駒が、すぐ取り返せる所か見る',
            },
            { icon: 'bolt', title: '逃げた先は安全？', text: '逃げたあとに、駒を取られないか見る' },
          ]),
          apEvadeEscape,
          realEvade,
          apEvadeCapture,
          realEvade,
          apEvadeAigoma,
          realEvade,
          apEvadeAny,
          apEvadeAny,
        ]),
        lesson('練習（応用）: 頭金が使えないとき', [
          appliedIntro('頭金が使えないとき', 'いちばん先に思いつく王手を、まず疑う', [
            {
              icon: 'check',
              title: '頭金は取られない？',
              text: '守りの駒が、玉の頭に利いていないか見る',
            },
            { icon: 'bolt', title: '横・ななめから', text: '腹金・尻金・ななめの銀もさがす' },
            {
              icon: 'star',
              title: '王手を全部ならべる',
              text: '取られない・逃げられない王手を選ぶ',
            },
          ]),
          apMateKinSide,
          realMate,
          apMateGin,
          realMate,
          apMateKinSide,
          realMate,
          apMateGin,
          apMateBoard,
        ]),
        lesson('練習（応用）: 詰みのまとめ', [
          appliedIntro('詰みのまとめ', '王手を全部ならべて、1つずつ確かめる', [
            {
              icon: 'check',
              title: '取られない？逃げられない？',
              text: '王手した駒を取られないか、玉の逃げ道が全部ふさがっているか',
            },
            { icon: 'shield', title: '反則でない？', text: '打ち歩詰めにならないか' },
            {
              icon: 'bolt',
              title: '1手で詰まないときは',
              text: '駒を捨てる・逃げ道を先に消す王手で、3手で詰ませる',
            },
          ]),
          apMateAtamaKin,
          realMate,
          apMateUchifu,
          realMate,
          apMateBoard,
          realMate,
          apMateTsukiFu,
          apMateGin,
        ]),
        lesson('第2章のまとめテスト', [
          apEvadeAny,
          apEvadeAigoma,
          realEvade,
          apMateKinSide,
          apMateGin,
          realMate,
          realMate,
          realMate,
          apMateUchifu,
          kifuDou,
        ]),
      ],
    },
  ],
})

/** ユニットの要点（おさらいの最初のスライドに使う。lesson はその要点を教えるレッスン。0 始まり） */
const OUTE_TSUMI_SUMMARIES: Record<number, UnitSummary> = {
  0: {
    headline: '王手されたら、取る・合駒・逃げるの3つ',
    items: [
      { icon: 'bolt', title: '王手', text: '次に玉を取るぞ、とねらう手', lesson: 0 },
      { icon: 'check', title: '逃げる', text: '相手の駒が利いていないマスへ', lesson: 1 },
      { icon: 'star', title: '取る', text: '王手している駒を取ってしまう', lesson: 2 },
      { icon: 'shield', title: '合駒', text: '遠くからの王手は、間に駒を打つ', lesson: 3 },
    ],
  },
  1: {
    headline: '王手の形をよく見て、かわし方を全部ならべる',
    items: [
      { icon: 'check', title: 'かわし方', text: '取る・合駒・逃げるを全部ならべる', lesson: 0 },
      { icon: 'bolt', title: '両王手', text: '2つの駒の王手は、逃げるしかない', lesson: 1 },
      { icon: 'star', title: '開き王手', text: '間の駒が動くと、うしろの駒が王手', lesson: 1 },
      { icon: 'shield', title: '移動合', text: '盤の駒を動かす合駒もある', lesson: 2 },
    ],
  },
  2: {
    headline: '詰みは、どうやっても王手を防げない形',
    items: [
      {
        icon: 'check',
        title: '詰み',
        text: '王手を、取る・合駒・逃げるのどれでも防げない',
        lesson: 0,
      },
      { icon: 'bolt', title: '頭金', text: '玉のすぐ前に、ささえのある金を打つ', lesson: 1 },
      { icon: 'star', title: '腹金・尻金', text: '玉の横や上の段から金を打つ', lesson: 2 },
      { icon: 'shield', title: '銀', text: 'ななめの利きで逃げ道をふさぐ', lesson: 3 },
    ],
  },
  3: {
    headline: '王手を全部ならべて、詰む手をさがす',
    items: [
      { icon: 'bolt', title: '頭金', text: 'ささえのある金を玉の頭に', lesson: 0 },
      { icon: 'star', title: '腹金・尻金', text: '頭がふさがっていたら横か上から', lesson: 1 },
      { icon: 'shield', title: '銀', text: 'ななめ後ろの利きを使う', lesson: 2 },
    ],
  },
  4: {
    headline: 'いろいろな駒で詰ます。1手で詰まなければ3手で',
    items: [
      { icon: 'bolt', title: '腹金・尻金', text: '玉の真横・すぐうしろに金', lesson: 0 },
      { icon: 'star', title: '飛・角・桂・香', text: '遠くから・跳んで王手する', lesson: 1 },
      { icon: 'shield', title: '龍・馬', text: '成った大駒はとくに強い', lesson: 2 },
      { icon: 'check', title: '3手詰め', text: '王手 → 応手 → 詰み', lesson: 3 },
    ],
  },
  5: {
    headline: '勝ち負けは、詰み・投了・反則で決まる',
    items: [
      {
        icon: 'shield',
        title: '打ち歩詰め',
        text: '持ち駒の歩を打って詰ませるのは反則',
        lesson: 0,
      },
      {
        icon: 'check',
        title: '突いた歩はよい',
        text: '盤の歩を突いて詰ませるのは反則でない',
        lesson: 1,
      },
      { icon: 'clock', title: '千日手', text: '同じ局面が4回で指し直し', lesson: 2 },
      { icon: 'star', title: '投了', text: '「負けました」と言って終わる', lesson: 4 },
    ],
  },
  6: {
    headline: '棋譜は「筋・段・駒」の順に読む',
    items: [
      { icon: 'check', title: '対局の流れ', text: 'あいさつ・先手と後手・交互に指す', lesson: 0 },
      { icon: 'star', title: '棋譜の読み方', text: '数字が筋、漢数字が段、最後が駒', lesson: 1 },
      {
        icon: 'bolt',
        title: '同・打',
        text: '同じマスで取るときは「同」、打つときは「打」',
        lesson: 1,
      },
    ],
  },
}

/**
 * コース「王手と詰み」（おさらいつき）。おさらいは解説ユニットの3レッスン目のあと。
 * 「勝負の決まり方」は6レッスンあるので入れない（1ユニット6レッスンまで）
 */
export const outeTsumiCourse: CourseSpec = withReviewLessons(outeTsumiBaseCourse, {
  units: OUTE_TSUMI_UNITS,
  skip: [4, 5],
  titles: {
    0: 'おさらい: かわし方',
    1: 'おさらい: いろいろな王手',
    2: 'おさらい: 詰みと1手詰め',
    6: 'おさらい: 勝負の決まり方と棋譜',
  },
  summaries: OUTE_TSUMI_SUMMARIES,
})
