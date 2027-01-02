/**
 * コース「駒とルール」（駒塾 入門 第1章。docs/content-plan/content-plan.md の新1〜9）
 *
 * 章を1つのコース、ユニットをセクション、レッスンをレッスンにする。
 * 10ユニット（解説7・練習3）。解説ユニットは 説明・クイズ・指す問題を混ぜる（座学は patterns/komaRulesLecture.ts）。
 * 練習ユニット（新5・新9）は指す問題だけ。最後のユニット「応用練習とまとめテスト」は、要点スライド1枚と
 * 応用・実戦の問題の練習3つ、手で書いたおさらい（ハートなし）、まとめテスト（ハートを使う）。
 * 応用・実戦（level）は、やねうら王で選んだ両方の玉がある局面（patterns/komaRulesApplied.ts・komaRulesBank.json。
 * 掘り方は komaRulesMine.ts）。金・銀を習うまで（歩・香・桂だけ）は、基準に合う局面がほとんどないので基本だけ。
 *
 * 指す問題は、最小コース「駒の動かし方」（patterns/minimum.ts）の型を並べ直して使う。
 * 駒は 玉 → 歩 → 香 → 桂 → 金 → 銀 → 飛車 → 角 の順に習う（まだ習っていない駒は盤に出さない）。
 * 成った駒は「成る・成らない」のユニットから。打ち歩詰めは第2章に回すので、ここでは出さない。
 * 座学は「説明1つ → クイズ2〜3問」のまとまり（lectureRules.ts）。指す問題はまとまりの後に置く。
 * 各レッスンの指す問題は 易（★）→ 難（★★★）の順。「どこへ動かしても正解」の問題は、そのレッスンの最初の指す問題だけ。
 *
 * 解説ユニットの3レッスン目のあとに、おさらい（復習）のレッスンを1つずつ入れる（review.ts の withReviewLessons）。
 * 練習ユニットには入れない。おさらいはハートを使わない。
 */

import type { PieceType } from '../../../src/lib/shogi/types'
import { type CourseSpec, type LessonStepSpec, type Pattern, isLectureStep } from '../generator'
import { balanceAnswers } from '../lectureRules'
import { type UnitKind, type UnitSummary, withReviewLessons } from '../review'
import {
  ikidokoro,
  ikidokoroKyo,
  naruFu,
  naruGinNarazu,
  naruHi,
  nifuAll,
  nifuTarget,
  outeCapture,
  outeEscape,
  outeGive,
  takeSafe,
  takeToHand,
  takeValue,
  utsuFree,
  utsuFu,
  utsuKei,
} from './basicRules'
import { komaPattern } from './komaRulesApplied'
import type { Concept, Stage } from './komaRulesBank'
import { type FactStep, points } from './komaRulesDiagram'
import { ginNotKin, kinNoForward, toNotGin } from './komaRulesDrills'
import * as L from './komaRulesLecture'
import {
  fuCapture,
  fuFree,
  fuSafe,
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
  chase,
  dropAim,
  dropFork,
  fork,
  freeCapture,
  naruFork,
  ryuDiagonal,
  takeBestSafe,
  whichPiece,
} from './practice'
import { level } from './rule'

/** 駒を習う順（このコースで決めた順。ユニット1で玉、2で歩・香・桂、3で金・銀、4で飛車・角） */
export const LEARN_ORDER: PieceType[] = ['ou', 'fu', 'kyo', 'kei', 'kin', 'gin', 'hi', 'kaku']
const BASE = LEARN_ORDER
const PROMOTED: PieceType[] = ['to', 'narikyo', 'narikei', 'narigin', 'uma', 'ryu']
const upTo = (last: PieceType): PieceType[] => LEARN_ORDER.slice(0, LEARN_ORDER.indexOf(last) + 1)

const easy = (p: Pattern) => level(p, 1)
const mid = (p: Pattern) => level(p, 2)
const hard = (p: Pattern) => level(p, 3)

/**
 * 型の解説の言い直し（型のファイルはほかのコースと共用なので、第1章のここで直す。レビューの指摘）
 * - 「玉を取られたら負け」→「玉が捕まったら負け」（勝ち負けは詰みで決まる）
 * - 金の問題の「銀は横に行けなかったけど」は、銀を習う前に出るので消す
 */
const RETEXT: [string, string][] = [
  ['玉を取られたら負け', '玉が捕まったら負け'],
  ['銀は横に行けなかったけど、金なら行けるにゃ。', ''],
]
/**
 * 指示文の言い直し（答えの向き・どちらを取るかを言わない。レビューの指摘「指示文が答えを言う」）
 * 駒の動きの練習で、盤の駒が1種類だけのものは駒の名前を残す（どの駒かは迷わない）
 */
const INSTRUCTION_RETEXT: [string, string][] = [
  [
    '歩は前に1マスだけ進める駒にゃ。歩を1つ前に進めてみるにゃ！',
    '歩を動かしてみるにゃ！歩が行けるマスはどこかにゃ？',
  ],
  [
    '相手の駒に取られない方の歩を、1マス進めるにゃ！',
    '歩が2枚あるにゃ。相手の駒に取られないように、歩を動かすにゃ！',
  ],
  [
    '歩が3枚あるにゃ。相手の駒に取られない歩を、1マス進めるにゃ！',
    '歩が3枚あるにゃ。相手の駒に取られないように、歩を動かすにゃ！',
  ],
  [
    '香を動かしてみるにゃ！香はまっすぐ前なら、何マスでも進めるにゃ。',
    '香を動かしてみるにゃ！行けるマスなら、どこでも正解にゃ。',
  ],
  ['歩を1マス進めて、「成る」にゃ！', '歩を相手の陣地に入れて、「成る」にゃ！'],
  ['得になるのはどっちかな？強い方を取るにゃ！', '得になるのはどっちかな？考えて取るにゃ！'],
  [
    '取れる相手の駒が2つあるにゃ。強い方の駒を取るにゃ！',
    '取れる相手の駒が2つあるにゃ。得になる方を取るにゃ！',
  ],
  [
    '相手の金が2つあるにゃ。取り返されない方の金を、金で取るにゃ！',
    '相手の金が2つあるにゃ。取ったあとに取り返されないかも見て、得になる取り方を選ぶにゃ！',
  ],
]
/**
 * 練習ユニットの基本の問題は、飛び級テスト（skipTest.ts）の問題にもなる。飛び級テストは変えないので、
 * 練習ユニットでは「どちらを取るか」の言い直し（飛び級テストに出る型）をしない
 */
const SKIP_TEST_KEEP = new Set([
  '得になるのはどっちかな？強い方を取るにゃ！',
  '取れる相手の駒が2つあるにゃ。強い方の駒を取るにゃ！',
  '相手の金が2つあるにゃ。取り返されない方の金を、金で取るにゃ！',
])
const PRACTICE_INSTRUCTION_RETEXT = INSTRUCTION_RETEXT.filter(([a]) => !SKIP_TEST_KEEP.has(a))

const replaceAll = (t: string, table: [string, string][]) =>
  table.reduce((x, [a, b]) => x.replaceAll(a, b), t)
const retext = (p: Pattern, table = INSTRUCTION_RETEXT): Pattern => ({
  ...p,
  instruction: (ctx, params) => replaceAll(p.instruction(ctx, params), table),
  explanation: (ctx, params, tree) => replaceAll(p.explanation(ctx, params, tree), RETEXT),
})

/** 座学だけ・混ぜたレッスン */
const lesson = (
  title: string,
  steps: LessonStepSpec[],
  pieces?: PieceType[],
  table = INSTRUCTION_RETEXT,
) => ({
  title,
  steps: steps.map((s) => (isLectureStep(s) ? s : retext(s as Pattern, table))),
  ...(pieces && { pieces }),
})
/** 練習ユニットのレッスン（飛び級テストの問題を変えない言い直しだけ） */
const practiceLesson = (title: string, steps: LessonStepSpec[], pieces?: PieceType[]) =>
  lesson(title, steps, pieces, PRACTICE_INSTRUCTION_RETEXT)

// 応用・実戦（やねうら王で選んだ局面。patterns/komaRulesApplied.ts）
const ap = (c: Concept, s: Stage) => komaPattern(c, 'applied', s)
const re = (c: Concept, s: Stage) => komaPattern(c, 'real', s)
/** 練習・まとめテスト用（指示文で考え方を言わない） */
const apx = (c: Concept, s: Stage) => komaPattern(c, 'applied', s, true)
const rex = (c: Concept, s: Stage) => komaPattern(c, 'real', s, true)

/** 応用練習の最初の要点スライド（新しいことは教えないので wrap） */
const appliedIntro = (
  title: string,
  headline: string,
  items: { icon: 'bolt' | 'shield' | 'check' | 'clock' | 'star'; title: string; text: string }[],
  text = 'ここからは少しむずかしい問題にゃ。相手の応手まで読んで、まぎれの手に気をつけるにゃ！',
): FactStep => ({
  ...points(title, text, headline, items),
  role: 'wrap',
})

/** ユニットの種類（L = 解説、P = 練習。docs/content-plan/content-plan.md の新1〜9） */
export const KOMA_RULES_UNITS: UnitKind[] = ['L', 'L', 'L', 'L', 'P', 'L', 'L', 'L', 'P', 'P']

/** おさらいのレッスンを入れる前のコース */
export const komaRulesBaseCourse: CourseSpec = balanceAnswers({
  // 入門の第1章なので order 1（いまの「駒の動かし方」と入れ替える想定）。
  // 取り込みは order で重複判定する（overwrite だと同じ order の既存コースが消える）ので、
  // 取り込む前に order 1 の中身を確かめること
  courseOrder: 1,
  courseTitle: '駒とルール',
  courseDescription:
    '将棋の目的・盤と並べ方・先手と後手から、8種類の駒の動き、取る・打つ・成る、反則（二歩・行き所のない駒・王手放置）までを学ぶ、入門の第1章',
  sections: [
    {
      title: '将棋ってどんなゲーム？',
      lessons: [
        lesson('将棋ってどんなゲーム？', L.whatIsShogi),
        lesson('盤とマスの名前', L.boardAndSquares),
        lesson('駒の並べ方', L.setup),
        lesson('先手と後手', L.senteGote),
        lesson('玉の動き', [...L.ouMoves, easy(ouFree), ...L.ouMovesAfter], upTo('ou')),
      ],
    },
    {
      title: '歩・香・桂',
      lessons: [
        lesson(
          '歩の動き',
          [...L.fuLecture, easy(fuFree), mid(fuCapture), mid(fuSafe(2)), hard(fuSafe(3))],
          upTo('fu'),
        ),
        lesson(
          '香の動き',
          [
            ...L.kyoLecture,
            easy(kyoFree),
            mid(kyoCapture),
            mid(kyoWhich),
            mid(bestCapture('kyo')),
            hard(freeCapture('kyo')),
          ],
          upTo('kyo'),
        ),
        lesson(
          '桂の動き',
          [
            ...L.keiLecture,
            easy(keiFree),
            mid(keiJump),
            mid(keiCapture),
            mid(whichPiece('kei')),
            hard(freeCapture('kei')),
          ],
          upTo('kei'),
        ),
        lesson(
          '前に進む駒のまとめ',
          [...L.forwardSummary, ...L.enemyDirection, hard(chase('kyo')), hard(fork('kei'))],
          upTo('kei'),
        ),
      ],
    },
    {
      title: '金・銀',
      lessons: [
        lesson(
          '金の動き',
          [
            ...L.kinLecture,
            easy(kinFree),
            mid(kinNoForward),
            mid(kinCapture),
            mid(bestCapture('kin')),
          ],
          upTo('kin'),
        ),
        lesson(
          '銀の動き',
          [
            ...L.ginLecture,
            easy(ginFree),
            mid(ginNotKin),
            mid(ginCapture),
            mid(bestCapture('gin')),
            ap('tada', 'B'),
          ],
          upTo('gin'),
        ),
        lesson(
          '金と銀のちがい',
          [
            ...L.kinGinLecture,
            mid(kinVsGin),
            mid(whichPiece('gin')),
            hard(freeCapture('gin')),
            ap('nigeru', 'B'),
          ],
          upTo('gin'),
        ),
        lesson(
          '金・銀で両取り',
          [
            ...L.forkLecture,
            mid(freeCapture('kin')),
            hard(fork('kin')),
            hard(fork('gin')),
            ap('ryoutori', 'B'),
            re('ryoutori', 'B'),
          ],
          upTo('gin'),
        ),
      ],
    },
    {
      title: '飛車・角',
      lessons: [
        lesson(
          '飛車の動き',
          [...L.hiLecture, easy(hiFree), mid(hiSide), mid(hiBlocked), mid(hiBack), ap('tada', 'C')],
          upTo('hi'),
        ),
        lesson(
          '角の動き',
          [...L.kakuLecture, easy(kakuFree), mid(kakuCapture), mid(kakuBlocked), mid(kakuBack)],
          upTo('kaku'),
        ),
        lesson(
          '大駒の使い方',
          [
            ...L.bigPiecesLecture,
            mid(freeCapture('hi')),
            hard(chase('kaku')),
            hard(fork('hi')),
            hard(fork('kaku')),
            ap('ryoutori', 'C'),
          ],
          upTo('kaku'),
        ),
        lesson('駒の動きのまとめ', L.piecesReview),
      ],
    },
    {
      title: '練習: 駒の動き',
      lessons: [
        practiceLesson(
          '練習: 歩・香・桂',
          [
            mid(bestCapture('kyo')),
            mid(whichPiece('kei')),
            mid(freeCapture('kyo')),
            hard(freeCapture('kei')),
            hard(chase('kyo')),
            hard(fork('kei')),
          ],
          BASE,
        ),
        practiceLesson(
          '練習: 金・銀',
          [
            mid(whichPiece('gin')),
            mid(bestCapture('gin')),
            mid(kinVsGin),
            hard(freeCapture('gin')),
            hard(fork('gin')),
            hard(fork('kin')),
            apx('ryoutori', 'B'),
            apx('tada', 'B'),
          ],
          BASE,
        ),
        practiceLesson(
          '練習: 飛車・角',
          [
            mid(bestCapture('hi')),
            mid(bestCapture('kaku')),
            mid(freeCapture('kaku')),
            hard(chase('hi')),
            hard(fork('hi')),
            hard(fork('kaku')),
            rex('ryoutori', 'C'),
          ],
          BASE,
        ),
        practiceLesson(
          '練習: 玉',
          [
            mid(ouSafe),
            mid(ouCapture),
            mid(bestCapture('ou')),
            hard(chase('ou')),
            hard(fork('ou')),
            rex('nigeru', 'C'),
          ],
          BASE,
        ),
        practiceLesson(
          '練習: 全部の駒',
          [
            mid(whichPiece('kin')),
            mid(bestCapture('kin')),
            mid(freeCapture('hi')),
            hard(chase('kaku')),
            hard(fork('gin')),
            hard(fork('kei')),
            apx('ryoutori', 'C'),
          ],
          BASE,
        ),
      ],
    },
    {
      title: '取る・打つ（持ち駒）',
      lessons: [
        lesson(
          '駒を取る',
          [
            ...L.takeLecture,
            easy(takeToHand),
            mid(takeValue),
            ...L.takeAfter,
            mid(takeSafe),
            ap('tada', 'D'),
          ],
          BASE,
        ),
        lesson(
          '持ち駒を打つ',
          [
            ...L.dropLecture,
            easy(utsuFree),
            ...L.dropAfter,
            mid(utsuFu),
            mid(utsuKei),
            ap('uchiFork', 'D'),
          ],
          BASE,
        ),
        lesson(
          '打って攻める',
          [
            ...L.dropAttackLecture,
            mid(dropAim('gin')),
            mid(dropAim('kin')),
            hard(dropFork('gin')),
            hard(dropFork('kei')),
            ap('uchiFork', 'D'),
          ],
          BASE,
        ),
        lesson(
          'タダの駒を取る',
          [
            ...L.freePieceLecture,
            mid(bestCapture('hi')),
            hard(takeBestSafe),
            hard(chase('hi')),
            ap('tada', 'D'),
          ],
          BASE,
        ),
        lesson(
          '駒の点数と取り合い',
          [...L.komaPointsLecture, ...L.tradeLecture, ap('koukan', 'D'), re('koukan', 'D')],
          BASE,
        ),
      ],
    },
    {
      title: '成る・成らない',
      lessons: [
        lesson(
          '成るとは',
          [...L.naruLecture, ...L.naruPoints, easy(naruFu), mid(naruHi), ap('nari', 'E')],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '成った駒の動き',
          [...L.promotedLecture, mid(toNotGin), mid(naruFu), ...L.tokinLecture, ap('tokin', 'E')],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '龍と馬',
          [...L.ryuLecture, ...L.umaLecture, mid(ryuDiagonal), ap('uma', 'E'), re('nari', 'E')],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '成らないこともできる',
          [...L.narazuLecture, mid(naruGinNarazu), ...L.narazuAfter, ...L.naruOutLecture],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '成って攻める',
          [
            ...L.naruAttackLecture,
            mid(naruHi),
            mid(ryuDiagonal),
            hard(naruFork),
            re('uma', 'E'),
            re('tokin', 'E'),
            ap('nari', 'E'),
          ],
          [...BASE, ...PROMOTED],
        ),
      ],
    },
    {
      title: '反則',
      lessons: [
        lesson('反則ってなに？', L.fouls),
        lesson(
          '二歩',
          [...L.nifuLecture, easy(nifuAll), mid(nifuTarget), ...L.nifuAfter],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '行き所のない駒',
          [...L.ikidokoroLecture, mid(ikidokoro), ...L.ikidokoroAfter, mid(ikidokoroKyo)],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '王手と王手放置',
          [
            ...L.outeLecture,
            easy(outeGive),
            ...L.outeHouchiLecture,
            mid(outeEscape),
            mid(outeCapture),
          ],
          [...BASE, ...PROMOTED],
        ),
        lesson('反則のまとめ', [
          ...L.foulsReview.slice(0, -1),
          ...L.pinLecture,
          ...L.foulsReview.slice(-1),
        ]),
      ],
    },
    {
      title: '練習: ルール',
      lessons: [
        practiceLesson(
          '練習: 取る',
          [
            mid(takeValue),
            mid(takeSafe),
            mid(bestCapture('hi')),
            hard(takeBestSafe),
            hard(chase('hi')),
            hard(chase('kaku')),
            apx('koukan', 'F'),
            rex('tada', 'F'),
          ],
          BASE,
        ),
        practiceLesson(
          '練習: 打つ',
          [
            mid(utsuFu),
            mid(utsuKei),
            mid(dropAim('gin')),
            mid(dropAim('kin')),
            hard(dropFork('gin')),
            hard(dropFork('kin')),
            apx('uchiFork', 'F'),
            rex('uchiFork', 'F'),
          ],
          BASE,
        ),
        practiceLesson(
          '練習: 成る',
          [
            mid(naruFu),
            mid(naruHi),
            mid(naruGinNarazu),
            mid(toNotGin),
            mid(ryuDiagonal),
            hard(naruFork),
            apx('nari', 'F'),
            apx('tokin', 'F'),
          ],
          [...BASE, ...PROMOTED],
        ),
        practiceLesson(
          '練習: 反則に気をつける',
          [
            easy(nifuAll),
            mid(nifuTarget),
            mid(ikidokoro),
            mid(ikidokoroKyo),
            mid(outeEscape),
            mid(outeCapture),
          ],
          [...BASE, ...PROMOTED],
        ),
        practiceLesson(
          '練習: ルールのまとめ',
          [
            mid(outeGive),
            mid(utsuKei),
            mid(naruHi),
            hard(takeBestSafe),
            hard(dropFork('kei')),
            hard(naruFork),
            apx('tokin', 'F'),
            rex('joban', 'F'),
          ],
          [...BASE, ...PROMOTED],
        ),
      ],
    },
    {
      title: '応用練習とまとめテスト',
      lessons: [
        lesson(
          '練習（応用）: 駒を取る',
          [
            appliedIntro('駒を取る', '取る前に、取られたあとまで数える', [
              { icon: 'check', title: 'タダの駒？', text: '取ったあとに、取り返されないか見る' },
              {
                icon: 'star',
                title: '点数をくらべる',
                text: '取り返されるなら、点数で得か損か数える',
              },
              {
                icon: 'shield',
                title: 'ねらわれていない？',
                text: '自分の駒が取られそうなら、先に逃げる',
              },
            ]),
            apx('koukan', 'F'),
            apx('nigeru', 'F'),
            rex('tada', 'F'),
            rex('joban', 'F'),
          ],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '練習（応用）: 両取りと打つ',
          [
            appliedIntro('両取りと打つ', '1つの駒で、2つをねらう', [
              { icon: 'bolt', title: '動かして両取り', text: '相手の駒2つに利くマスをさがす' },
              { icon: 'star', title: '打って両取り', text: '持ち駒は、空いているどこにでも打てる' },
              { icon: 'shield', title: '打った駒は安全？', text: '打ったマスで取られないか見る' },
            ]),
            apx('ryoutori', 'F'),
            apx('uchiFork', 'F'),
            rex('ryoutori', 'F'),
            rex('joban', 'F'),
          ],
          [...BASE, ...PROMOTED],
        ),
        lesson(
          '練習（応用）: 成る',
          [
            appliedIntro('成る', '成る前に、取られないマスか見る', [
              { icon: 'star', title: 'どこで成る？', text: '成ったあとに、取られないマスを選ぶ' },
              { icon: 'check', title: 'と金は得', text: '取られても、相手は歩しかもらえない' },
              { icon: 'shield', title: '成ったあと', text: '次に何をねらえるかも見る' },
            ]),
            apx('nari', 'F'),
            rex('uma', 'F'),
            apx('tokin', 'F'),
            rex('nari', 'F'),
          ],
          [...BASE, ...PROMOTED],
        ),
        {
          title: 'おさらい: 第1章',
          kind: 'review' as const,
          steps: [
            {
              ...points(
                'ここまでのおさらい',
                '第1章で習ったことを、むずかしい問題で思い出すにゃ！',
                '取る前に、取られたあとまで見る',
                [
                  { icon: 'check', title: 'タダの駒', text: '取り返されない駒は、取るチャンス' },
                  { icon: 'bolt', title: '両取り', text: '1つの駒で、2つの駒をねらう' },
                  { icon: 'star', title: '成る', text: '取られないマスで成って、強くする' },
                ],
              ),
              role: 'wrap',
            } as FactStep,
            L.chapterReviewQuizzes[0],
            apx('tada', 'F'),
            L.chapterReviewQuizzes[1],
            apx('ryoutori', 'F'),
            L.chapterReviewQuizzes[2],
            apx('koukan', 'F'),
            L.chapterReviewQuizzes[3],
            apx('nari', 'F'),
          ].map((x) => (isLectureStep(x) ? x : retext(x as Pattern))),
          pieces: [...BASE, ...PROMOTED],
        },
        lesson(
          '第1章のまとめテスト',
          [
            rex('tada', 'F'),
            rex('koukan', 'F'),
            rex('ryoutori', 'F'),
            rex('nigeru', 'F'),
            rex('nari', 'F'),
            apx('nigeru', 'F'),
            apx('koukan', 'F'),
            rex('joban', 'F'),
          ],
          [...BASE, ...PROMOTED],
        ),
      ],
    },
  ],
})

/**
 * ユニットの要点（おさらいの最初のスライド「ここまでのおさらい」に使う）
 * 座学の説明から大事なところを抜き出して、短くまとめたもの。大事な順。lesson はその要点を教えるレッスン（0 始まり）
 */
const KOMA_RULES_SUMMARIES: Record<number, UnitSummary> = {
  0: {
    headline: '相手の玉を捕まえたら勝ち',
    items: [
      {
        icon: 'shield',
        title: '玉は8方向に1マス',
        text: 'まわりの8マスに1つずつ動ける',
        lesson: 5,
      },
      { icon: 'clock', title: '交互に1手ずつ', text: '先手▲から、2人で交互に指す', lesson: 4 },
      { icon: 'clock', title: '交互に指すゲーム', text: '2人で交互に駒を動かして戦う', lesson: 0 },
      { icon: 'check', title: 'マスの名前', text: '筋の数字と段の漢数字で「７六」', lesson: 1 },
      { icon: 'check', title: 'はじめの並べ方', text: '玉はまん中、歩は前に9枚並べる', lesson: 2 },
    ],
  },
  1: {
    headline: '歩・香・桂は前にだけ進む',
    items: [
      { icon: 'check', title: '歩と香はまっすぐ前', text: '歩は1マス、香は何マスでも', lesson: 1 },
      { icon: 'bolt', title: '桂は2つ前の左右へ', text: '間の駒を飛びこえて跳べる', lesson: 2 },
      { icon: 'shield', title: '後ろには下がれない', text: '3つとも、前にしか進めない', lesson: 4 },
    ],
  },
  2: {
    headline: '金と銀は、似ているけどちがう',
    items: [
      { icon: 'shield', title: '金は6方向', text: '斜め後ろには行けない', lesson: 0 },
      { icon: 'shield', title: '銀は5方向', text: '横と真後ろには行けない', lesson: 1 },
      { icon: 'bolt', title: '両取り', text: '1つの駒で、2つの駒をねらう', lesson: 4 },
    ],
  },
  3: {
    headline: '大駒は遠くまで行ける',
    items: [
      { icon: 'bolt', title: '飛車は縦横、角は斜め', text: 'どちらも何マスでも進める', lesson: 1 },
      {
        icon: 'shield',
        title: '間に駒があると止まる',
        text: '相手の駒なら、そこで取れる',
        lesson: 2,
      },
      { icon: 'star', title: '8種類の駒', text: 'これで全部の動きがそろった', lesson: 4 },
    ],
  },
  4: {
    headline: '動ける駒を見つけて取る',
    items: [
      { icon: 'check', title: '取れる駒を探す', text: 'どの駒で取れるか、よく見る', lesson: 0 },
      { icon: 'star', title: '強い方を取る', text: '2つ取れるなら、得な方を選ぶ', lesson: 0 },
      { icon: 'shield', title: '取り返されない？', text: '取る前に、相手の利きを見る', lesson: 0 },
    ],
  },
  5: {
    headline: '取った駒は、自分の持ち駒になる',
    items: [
      { icon: 'bolt', title: '持ち駒を打つ', text: '空いているマスに、表の向きで置く', lesson: 1 },
      {
        icon: 'shield',
        title: '取り返しに注意',
        text: '取る前に、取り返されないか見る',
        lesson: 0,
      },
      { icon: 'star', title: 'タダの駒', text: '取り返されない駒は、取るチャンス', lesson: 4 },
    ],
  },
  6: {
    headline: '敵陣で成ると、駒が強くなる',
    items: [
      { icon: 'star', title: '敵陣で成れる', text: '相手側の3段で、駒を裏返す', lesson: 0 },
      { icon: 'shield', title: 'と金は金の動き', text: '成香・成桂・成銀も金と同じ', lesson: 1 },
      { icon: 'bolt', title: '龍と馬', text: '大駒の動きに、1マスが加わる', lesson: 2 },
      {
        icon: 'check',
        title: '成らなくてもいい',
        text: '不成もできる。成ったら戻れない',
        lesson: 4,
      },
    ],
  },
  7: {
    headline: '反則をすると、その場で負け',
    items: [
      { icon: 'shield', title: '二歩', text: '歩のいる筋に、歩は打てない', lesson: 1 },
      {
        icon: 'shield',
        title: '行き所のない駒',
        text: '動けなくなるところへは、必ず成る',
        lesson: 2,
      },
      { icon: 'shield', title: '王手放置', text: '王手されたら、必ず玉を守る', lesson: 4 },
    ],
  },
}

/** コース「駒とルール」（おさらいのレッスン入り） */
export const komaRulesCourse: CourseSpec = withReviewLessons(komaRulesBaseCourse, {
  units: KOMA_RULES_UNITS,
  titles: {
    0: 'ここまでのおさらい',
    1: 'おさらい: 将棋の基本と玉',
    2: 'おさらい: 歩・香・桂',
    3: 'おさらい: 金・銀',
    5: 'おさらい: 駒の動き',
    6: 'おさらい: 取る・打つ',
    7: 'おさらい: 成る・成らない',
  },
  summaries: KOMA_RULES_SUMMARIES,
})
