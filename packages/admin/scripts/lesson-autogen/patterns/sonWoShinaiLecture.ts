/**
 * コース「損をしない」（駒塾 入門 第3章）の座学（説明・クイズ）
 *
 * 文は駒猫のせりふ（語尾「〜にゃ」）。下書きなので、オーナーがあとで直す。
 * 決まり（lectureRules.ts）: 新しいことを説明したら、その直後にクイズを2〜3問。盤面や聞き方を変えて確かめる。
 * 下の配列は「説明1つ＋その直後のクイズ」のまとまり。指す問題は patterns/sonWoShinai.ts でまとまりの後に並べる。
 * 駒の点数はアプリの駒の価値（app/lib/shogi/pieceValue.ts）と同じ: 歩1・香3・桂4・銀5・金6・角8・飛車10。
 * 将棋のルールに駒の点数はなく、決まった出典もないので、文では「目安」と書き、事実のように言い切らない。人や本を出典として書かない。
 * 図や問いの「事実」（駒の点数・取り合いの損得・ひも・浮き駒・両取り・串刺し）は fact に書き、
 * テスト（sonWoShinai.test.ts）がアプリ側のルールで確かめ直す。
 * 盤の図の多くは玉を置かない（駒の取り合いだけを見るため。王手飛車の図だけ相手の玉を置く）。
 * クイズの正解の位置は、コースの定義で balanceAnswers がならす（ここでは正解をどこに書いてもよい）。
 */

import type { BoardDiagram, SlideChart } from '@komaneko/shared'
import type { CapturedPieces, PieceType } from '../../../src/lib/shogi/types'
import {
  type DiagramPiece,
  type FactStep,
  type LectureFact,
  marksDiagram,
  me,
  opp,
  points,
  quiz,
  sfenOf,
  slide,
  talk,
} from './komaRulesDiagram'
import { dropMove } from './outeTsumiDiagram'

const GAIN_LABELS = ['得をする', '損をする', '損得なし']
const TRADE_LABELS = ['得をした', '損をした', '損得なし']

/** 手（"5f5e" か "S*5d"）の図。動かす手は矢印、行き先を濃く光らせる */
export function moveDiagram(
  pieces: DiagramPiece[],
  move: string,
  hand: CapturedPieces = {},
): BoardDiagram {
  const to = move.slice(-2)
  return {
    sfen: sfenOf(pieces, hand),
    highlights: [{ square: to, tone: 'strong' }],
    ...(move[1] !== '*' && { arrows: [{ from: move.slice(0, 2), to }] }),
  }
}

/** 駒を置いただけの図 */
export const plain = (pieces: DiagramPiece[], hand: CapturedPieces = {}): BoardDiagram => ({
  sfen: sfenOf(pieces, hand),
})

/** 図解つきの説明（駒の強さの目安の棒） */
function chartSlide(title: string, body: string, chart: SlideChart): FactStep {
  return {
    type: 'slide',
    content: { title, body, layout: 'chart', chart },
    fact: { kind: 'value-chart' },
  }
}

const VALUE_LABEL: Partial<Record<PieceType, string>> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛車',
}

/** 「どれがいちばん高い（安い）？」 */
function valueQuiz(
  question: string,
  pieces: PieceType[],
  pick: 'max' | 'min',
  answer: number,
  explanation: string,
): FactStep {
  return quiz(
    question,
    pieces.map((p) => VALUE_LABEL[p] ?? p),
    answer,
    explanation,
    undefined,
    { kind: 'value-choice', pieces, pick },
  )
}

/** 「取られて、取った。どうなった？」 */
function tradeQuiz(
  question: string,
  gave: PieceType[],
  got: PieceType[],
  answer: 0 | 1 | 2,
  explanation: string,
): FactStep {
  return quiz(question, TRADE_LABELS, answer, explanation, undefined, {
    kind: 'trade',
    gave,
    got,
  })
}

/** 「この手で取ると、どうなる？」 */
export function resultQuiz(
  question: string,
  pieces: DiagramPiece[],
  move: string,
  answer: 0 | 1 | 2,
  explanation: string,
): FactStep {
  return quiz(question, GAIN_LABELS, answer, explanation, moveDiagram(pieces, move), {
    kind: 'capture-result',
    move,
  })
}

/** 選択肢が手のクイズ（fact は手の並びと同じ順） */
export function moveQuiz(
  question: string,
  pieces: DiagramPiece[],
  choices: [string, string][],
  answer: number,
  explanation: string,
  fact: (moves: string[]) => LectureFact,
  hand: CapturedPieces = {},
): FactStep {
  return quiz(
    question,
    choices.map(([, c]) => c),
    answer,
    explanation,
    plain(pieces, hand),
    fact(choices.map(([m]) => m)),
  )
}

/** 選択肢が自分の駒のクイズ（ひも・浮き駒・ねらわれている駒） */
export function pieceQuiz(
  question: string,
  pieces: DiagramPiece[],
  squares: string[],
  answer: number,
  explanation: string,
  fact: (squares: string[]) => LectureFact,
): FactStep {
  const labels = squares.map((sq) => {
    const p = pieces.find((x) => x.square === sq && x.owner === 'sente')
    if (!p) throw new Error(`${sq} に自分の駒がない`)
    return VALUE_LABEL[p.type] ?? p.type
  })
  return quiz(question, labels, answer, explanation, plain(pieces), fact(squares))
}

// =============================================================================
// ユニット1: 駒の価値と損得の数え方
// =============================================================================

// ---- 駒の価値 ----

export const valueIntro: FactStep[] = [
  chartSlide(
    '駒の強さの目安',
    '将棋のルールに駒の点数はないにゃ。強さをくらべやすくするための目安で、本や人によって少しちがうにゃ。駒塾ではこの点数で数えるにゃ。歩1点・香3点・桂4点・銀5点・金6点にゃ。',
    {
      title: '駒の強さの目安（小駒）',
      note: '歩を1点としたときの目安',
      minLabel: '低い',
      maxLabel: '高い',
      bars: [
        { label: '歩', value: 10 },
        { label: '香', value: 30 },
        { label: '桂', value: 40 },
        { label: '銀', value: 50 },
        { label: '金', value: 60 },
      ],
    },
  ),
  valueQuiz(
    'いちばん点数が高い駒はどれかにゃ？',
    ['kei', 'gin', 'kyo'],
    'max',
    1,
    '銀は5点、桂は4点、香は3点にゃ。いちばん高いのは銀にゃ。',
  ),
  valueQuiz(
    'いちばん点数が低い駒はどれかにゃ？',
    ['kin', 'kei', 'gin'],
    'min',
    1,
    '金は6点、銀は5点、桂は4点にゃ。いちばん低いのは桂にゃ。',
  ),
]

export const valueBig: FactStep[] = [
  chartSlide(
    '大駒はとても強い',
    '目安では飛車は10点、角は8点で、とても強い駒にゃ。玉は取られたら負けだから、点数では数えないにゃ。',
    {
      title: '駒の強さの目安（大駒）',
      note: '歩を1点としたときの目安',
      minLabel: '低い',
      maxLabel: '高い',
      bars: [
        { label: '金', value: 60 },
        { label: '角', value: 80 },
        { label: '飛車', value: 100 },
      ],
    },
  ),
  valueQuiz(
    'いちばん点数が高い駒はどれかにゃ？',
    ['kaku', 'hi', 'kin'],
    'max',
    1,
    '飛車は10点で、駒の中でいちばん高いにゃ。角は8点、金は6点にゃ。',
  ),
  valueQuiz(
    '金と角では、点数が高いのはどちらかにゃ？',
    ['kin', 'kaku'],
    'max',
    1,
    '角は8点、金は6点にゃ。大駒の角の方が高いにゃ。',
  ),
]

// ---- 駒得と駒損 ----

export const tradeIntro: FactStep[] = [
  talk(
    '駒得と駒損',
    '取った駒の点数が、取られた駒より多ければ「駒得」、少なければ「駒損」にゃ。点数をくらべれば分かるにゃ。',
  ),
  tradeQuiz(
    '相手の金を取って、自分の銀を取られたにゃ。どうなったかにゃ？',
    ['gin'],
    ['kin'],
    0,
    '金は6点、銀は5点にゃ。6点を取って5点を取られたから、1点の得にゃ。',
  ),
  tradeQuiz(
    '相手の角を取って、自分の飛車を取られたにゃ。どうなったかにゃ？',
    ['hi'],
    ['kaku'],
    1,
    '角は8点、飛車は10点にゃ。取った駒の方が安いから、2点の損にゃ。',
  ),
  tradeQuiz(
    '相手の金を取って、自分の金を取られたにゃ。どうなったかにゃ？',
    ['kin'],
    ['kin'],
    2,
    '同じ金どうしの取り合いだから、得も損もないにゃ。',
  ),
]

export const tradeMany: FactStep[] = [
  talk(
    '全部たしてくらべる',
    '駒を何枚も取り合ったら、取った駒と取られた駒の点数を、それぞれ全部たしてくらべるにゃ。',
  ),
  tradeQuiz(
    '相手の歩と金を取って、自分の銀を取られたにゃ。どうなったかにゃ？',
    ['gin'],
    ['fu', 'kin'],
    0,
    '取ったのは歩1点と金6点で7点、取られたのは銀の5点にゃ。2点の得にゃ。',
  ),
  tradeQuiz(
    '相手の金と歩を取って、自分の飛車を取られたにゃ。どうなったかにゃ？',
    ['hi'],
    ['kin', 'fu'],
    1,
    '取ったのは金と歩で7点、取られたのは飛車の10点にゃ。2枚取っても、3点の損にゃ。',
  ),
]

// ---- 交換（取って取られる） ----

export const exchangeIntro: FactStep[] = [
  slide(
    '取って、取り返される',
    '銀で金を取ると、相手の歩に取り返されるにゃ。でも金6点と銀5点の交換だから、1点の得にゃ。',
    moveDiagram([me('gin', '5f'), opp('kin', '5e'), opp('fu', '5d')], '5f5e'),
    { kind: 'gain', move: '5f5e', gain: 1 },
  ),
  resultQuiz(
    '飛車で銀を取ると、どうなるかにゃ？',
    [me('hi', '5h'), opp('gin', '5e'), opp('kin', '5d')],
    '5h5e',
    1,
    '銀を取っても、金に飛車を取り返されるにゃ。5点を取って10点を取られるから、損にゃ。',
  ),
  resultQuiz(
    '歩で角を取ると、どうなるかにゃ？',
    [me('fu', '5f'), opp('kaku', '5e'), opp('gin', '4d')],
    '5f5e',
    0,
    '歩は銀に取り返されるけど、角8点と歩1点の交換にゃ。7点の得にゃ。',
  ),
  resultQuiz(
    '銀で銀を取ると、どうなるかにゃ？',
    [me('gin', '5f'), opp('gin', '5e'), opp('fu', '5d')],
    '5f5e',
    2,
    '銀を取って、歩に銀を取り返されるにゃ。銀と銀の交換だから、損得なしにゃ。',
  ),
]

export const exchangeCount: FactStep[] = [
  talk(
    '取る前に数える',
    '駒を取る前に「取り返されるかな？」と考えるにゃ。取り返されるなら、取る駒と取られる駒の点数をくらべるにゃ。',
  ),
  moveQuiz(
    'どちらで取ると得かにゃ？',
    [
      me('gin', '6f'),
      me('hi', '4h'),
      opp('kin', '5e'),
      opp('fu', '5d'),
      opp('gin', '4e'),
      opp('kin', '3d'),
    ],
    [
      ['6f5e', '銀で金を取る'],
      ['4h4e', '飛車で銀を取る'],
    ],
    0,
    '銀で金を取れば、取り返されても1点の得にゃ。飛車で銀を取ると、金に飛車を取られて5点の損にゃ。',
    (moves) => ({ kind: 'gain-choice', moves, mode: 'best' }),
  ),
  quiz(
    '安い駒と高い駒、取り返されてもよいのはどちらで取ったときかにゃ？',
    ['安い駒で、高い駒を取ったとき', '高い駒で、安い駒を取ったとき'],
    0,
    '安い駒で高い駒を取れば、取り返されても得が残るにゃ。高い駒で安い駒を取ると、損になるにゃ。',
  ),
]

// ---- ひもと浮き駒 ----

export const himoIntro: FactStep[] = [
  slide(
    'ひもが付いた駒',
    '味方の駒に守られている駒を「ひもが付いている」というにゃ。銀は金に守られているから、取られても取り返せるにゃ。',
    marksDiagram(sfenOf([me('gin', '5f'), me('kin', '5g')]), { strong: ['5f'], soft: ['5g'] }),
    { kind: 'himo', square: '5f', by: ['5g'] },
  ),
  pieceQuiz(
    'ひもが付いている駒はどれかにゃ？',
    [me('gin', '7f'), me('kin', '7g'), me('kaku', '3f'), me('kei', '1i')],
    ['7f', '3f', '1i'],
    0,
    '銀のすぐ後ろに金がいて、銀を守っているにゃ。角と桂は、どの駒にも守られていないにゃ。',
    (squares) => ({ kind: 'himo-choice', squares, want: 'himo' }),
  ),
  pieceQuiz(
    'どの駒にも守られていない「浮き駒」はどれかにゃ？',
    [me('hi', '2h'), me('fu', '2g'), me('gin', '6h'), me('kin', '5i'), me('kaku', '8g')],
    ['2g', '6h', '8g'],
    2,
    '歩は飛車に、銀は金に守られているにゃ。角はどの駒にも守られていない浮き駒にゃ。',
    (squares) => ({ kind: 'himo-choice', squares, want: 'uki' }),
  ),
]

export const ukiChance: FactStep[] = [
  talk(
    '浮き駒はねらわれやすい',
    '相手の浮き駒は、タダで取れるチャンスにゃ。自分の浮き駒は、ねらわれないように気をつけるにゃ。',
  ),
  moveQuiz(
    'タダで取れるのはどちらかにゃ？',
    [me('kin', '5f'), opp('gin', '5e'), opp('fu', '5d'), opp('kei', '4e')],
    [
      ['5f5e', '金で銀を取る'],
      ['5f4e', '金で桂を取る'],
    ],
    1,
    '銀は歩に守られていて、取ると金を取り返されるにゃ。桂は浮き駒だから、タダで取れるにゃ。',
    (moves) => ({ kind: 'gain-choice', moves, mode: 'best' }),
  ),
  quiz(
    '「浮き駒」とは、どんな駒かにゃ？',
    ['味方の駒に守られていない駒', '成った駒', '持ち駒にある駒'],
    0,
    '味方の駒に守られていない駒が浮き駒にゃ。取られても、取り返せないにゃ。',
  ),
]

// ---- 損得のまとめ ----

export const sonTokuReview: FactStep[] = [
  points(
    '損をしないための3つ',
    '駒を取る前に、この3つを思い出すにゃ。',
    '取る前に、取られたあとまで数える',
    [
      {
        icon: 'star',
        title: '点数の目安でくらべる',
        text: '目安は飛車10・角8・金6・銀5・桂4・香3・歩1',
      },
      { icon: 'shield', title: '取り返される？', text: 'ひもが付いた駒は、取ると取り返される' },
      { icon: 'check', title: '浮き駒をねらう', text: '守られていない駒は、タダで取れる' },
    ],
  ),
  resultQuiz(
    '金で飛車を取ると、どうなるかにゃ？',
    [me('kin', '4g'), opp('hi', '4f'), opp('gin', '3e')],
    '4g4f',
    0,
    '金は銀に取り返されるけど、飛車10点と金6点の交換にゃ。4点の得にゃ。',
  ),
  tradeQuiz(
    '相手の金を取って、自分の角を取られたにゃ。どうなったかにゃ？',
    ['kaku'],
    ['kin'],
    1,
    '金は6点、角は8点にゃ。2点の損にゃ。',
  ),
  moveQuiz(
    'いちばん得な取り方はどれかにゃ？',
    [
      me('fu', '3f'),
      me('kaku', '9e'),
      opp('kin', '3e'),
      opp('gin', '2d'),
      opp('gin', '7c'),
      opp('fu', '7b'),
    ],
    [
      ['3f3e', '歩で金を取る'],
      ['9e7c', '角で銀を取る'],
    ],
    0,
    '歩で金を取れば、銀に取り返されても5点の得にゃ。角で銀を取ると、歩に角を取られて3点の損にゃ。',
    (moves) => ({ kind: 'gain-choice', moves, mode: 'best' }),
  ),
]

// =============================================================================
// ユニット2: 取られない・守る（相手の狙いを見る）
// =============================================================================

// ---- 相手の狙いを見る ----

export const lookIntro: FactStep[] = [
  talk(
    '相手の番を考える',
    '指す前に「相手の番だったら、どの駒を取られるかな？」と考えるにゃ。これが、損をしないいちばんのコツにゃ。',
  ),
  pieceQuiz(
    '相手の番だったら、タダで取られる駒はどれかにゃ？',
    [me('gin', '5f'), me('kin', '7h'), me('kaku', '2h'), opp('fu', '5e'), opp('kin', '5d')],
    ['5f', '7h', '2h'],
    0,
    '相手の歩が、銀のすぐ前にいるにゃ。銀は守られていないから、歩にタダで取られてしまうにゃ。',
    (squares) => ({ kind: 'hanging-choice', squares }),
  ),
  pieceQuiz(
    '相手の番だったら、タダで取られる駒はどれかにゃ？',
    [me('hi', '2f'), me('kin', '6g'), me('gin', '8h'), opp('kaku', '5c')],
    ['6g', '2f', '8h'],
    1,
    '相手の角が、斜めに飛車をねらっているにゃ。飛車は守られていないから、タダで取られてしまうにゃ。',
    (squares) => ({ kind: 'hanging-choice', squares }),
  ),
  pieceQuiz(
    '相手の番だったら、取られて損をする駒はどれかにゃ？',
    [me('gin', '4f'), me('kin', '4g'), me('kaku', '8f'), opp('hi', '4a'), opp('kei', '7d')],
    ['4f', '8f', '4g'],
    1,
    '銀は飛車にねらわれているけど、金のひもが付いているにゃ。角は桂にねらわれていて、守りがないにゃ。',
    (squares) => ({ kind: 'hanging-choice', squares }),
  ),
]

// ---- 逃げる ----

export const nigeIntro: FactStep[] = [
  points(
    '守り方',
    'ねらわれた駒は、このどれかで守るにゃ。遠くの飛車・角・香には、間に駒を入れて利きを止める「合駒」もあるにゃ。',
    'ねらわれた駒は、すぐ守る',
    [
      { icon: 'bolt', title: '逃げる', text: '取られない所へ動かす' },
      { icon: 'shield', title: 'ひもを付ける', text: '味方の駒で守る' },
      { icon: 'star', title: '取る', text: 'ねらってきた駒を取ってしまう' },
    ],
  ),
  quiz(
    '駒がねらわれたとき、守り方ではないのはどれかにゃ？',
    ['ほうっておく', '逃げる', 'ひもを付ける'],
    0,
    'ほうっておくと、次に駒を取られてしまうにゃ。逃げるか、ひもを付けるか、ねらってきた駒を取るか、遠くからの利きなら間に駒を入れるにゃ。',
  ),
  quiz(
    '味方の駒で守ることを、何というかにゃ？',
    ['ひもを付ける', '両取り', '合駒'],
    0,
    '味方の駒で守ることを「ひもを付ける」というにゃ。',
  ),
]

export const nigeSafe: FactStep[] = [
  slide(
    '取られない所へ逃げる',
    '角が歩にねらわれているにゃ。取られない所へ逃げるにゃ。逃げる先が、ほかの駒にねらわれていないかも見るにゃ。',
    moveDiagram([me('kaku', '5f'), opp('fu', '5e'), opp('kin', '5d'), opp('gin', '3e')], '5f7h'),
    { kind: 'safe-move', move: '5f7h' },
  ),
  moveQuiz(
    '銀が歩にねらわれているにゃ。どこへ逃げれば取られないかにゃ？',
    [me('gin', '5f'), opp('fu', '5e'), opp('kin', '5d')],
    [
      ['5f4e', '４五へ逃げる'],
      ['5f6g', '６七へ逃げる'],
      ['5f6e', '６五へ逃げる'],
    ],
    1,
    '４五と６五には、相手の金が利いているにゃ。６七なら、どの駒にもねらわれないにゃ。',
    (moves) => ({ kind: 'gain-choice', moves, mode: 'safe' }),
  ),
  moveQuiz(
    '飛車が桂にねらわれているにゃ。どこへ逃げれば取られないかにゃ？',
    [me('hi', '2g'), opp('kei', '3e'), opp('kaku', '6d')],
    [
      ['2g3g', '３七へ逃げる'],
      ['2g2f', '２六へ逃げる'],
    ],
    1,
    '３七には、相手の角が斜めに利いているにゃ。２六なら、どの駒にもねらわれないにゃ。',
    (moves) => ({ kind: 'gain-choice', moves, mode: 'safe' }),
  ),
]

// ---- ひもを付けて守る ----

export const himoGuard: FactStep[] = [
  slide(
    'ひもを付けて守る',
    '飛車が銀をねらっているにゃ。金を寄せてひもを付ければ、銀を取られても飛車を取り返せるにゃ。',
    moveDiagram([me('gin', '5g'), me('kin', '4i'), opp('hi', '5c')], '4i4h'),
    { kind: 'safe-move', move: '4i4h' },
  ),
  moveQuiz(
    '角が銀をねらっているにゃ。どの手で守れるかにゃ？',
    [me('gin', '6g'), me('kin', '8i'), me('fu', '9g'), opp('kaku', '3d')],
    [
      ['8i7h', '金を７八へ'],
      ['9g9f', '歩を９六へ'],
      ['8i8h', '金を８八へ'],
    ],
    0,
    '金を７八へ寄せると、銀にひもが付くにゃ。角で銀を取っても、金で角を取り返せるにゃ。',
    (moves) => ({ kind: 'gain-choice', moves, mode: 'safe' }),
  ),
  quiz(
    'ひもを付けても守れないのは、どんなときかにゃ？',
    ['安い駒にねらわれたとき', '高い駒にねらわれたとき'],
    0,
    '歩に金を取られて歩を取り返しても、6点と1点の交換で損にゃ。ひもで守れるのは、ねらってくる駒が高いときにゃ。',
  ),
]

export const himoWeak: FactStep[] = [
  slide(
    '安い駒にねらわれたら逃げる',
    '歩が金をねらっているにゃ。ひもが付いていても、金と歩の交換は損にゃ。安い駒にねらわれたら、逃げるにゃ。',
    marksDiagram(sfenOf([me('kin', '5f'), me('gin', '5g'), opp('fu', '5e'), opp('gin', '5d')]), {
      strong: ['5f'],
    }),
    { kind: 'hanging', squares: ['5f'] },
  ),
  pieceQuiz(
    '相手の番だったら、取られて損をする駒はどれかにゃ？',
    [
      me('gin', '5f'),
      me('kin', '5g'),
      me('kin', '3f'),
      me('kei', '8h'),
      opp('hi', '5b'),
      opp('fu', '3e'),
    ],
    ['5f', '3f', '8h'],
    1,
    '銀は飛車にねらわれているけど、ひもが付いているから大丈夫にゃ。３六の金は歩にねらわれていて、取られると損にゃ。',
    (squares) => ({ kind: 'hanging-choice', squares }),
  ),
  quiz(
    '歩に金をねらわれたら、どうするのがよいかにゃ？',
    ['金を逃がす', '金にひもを付ける'],
    0,
    'ひもを付けても、歩と金の交換で損になるにゃ。安い駒にねらわれたら、逃げるにゃ。',
  ),
]

// ---- ねらってくる駒を取る ----

export const toruIntro: FactStep[] = [
  slide(
    'ねらってきた駒を取る',
    '桂が銀をねらっているにゃ。でもこの桂は浮き駒にゃ。飛車でタダで取れば、守りながら4点の得にゃ。',
    moveDiagram([me('gin', '5g'), me('hi', '4i'), opp('kei', '4e')], '4i4e'),
    { kind: 'gain', move: '4i4e', gain: 4 },
  ),
  moveQuiz(
    '金が桂にねらわれているにゃ。いちばん得な手はどれかにゃ？',
    [me('kin', '5g'), me('kaku', '8g'), opp('kei', '6e')],
    [
      ['8g6e', '角で桂を取る'],
      ['5g5h', '金を５八へ逃がす'],
      ['5g4g', '金を４七へ逃がす'],
    ],
    0,
    '逃げても守れるけど、桂は浮き駒にゃ。角で取れば、守りながら4点の得にゃ。',
    (moves) => ({ kind: 'gain-choice', moves, mode: 'best' }),
  ),
  quiz(
    'ねらわれたとき、逃げる前に見るとよいことはどれかにゃ？',
    ['ねらってきた駒を取れないか', '持ち駒が何枚あるか', '盤の端までのマスの数'],
    0,
    'ねらってきた駒をタダで取れるなら、守りながら駒得できるにゃ。',
  ),
]

export const toruCheck: FactStep[] = [
  talk(
    '取り返されないか見る',
    'ねらってきた駒を取るときも、取り返されないか見るにゃ。ひもが付いていたら、点数をくらべるにゃ。',
  ),
  resultQuiz(
    '金で銀を取ると、どうなるかにゃ？',
    [me('kin', '5g'), opp('gin', '5f'), opp('fu', '5e')],
    '5g5f',
    1,
    '銀には歩のひもが付いているにゃ。銀5点を取って金6点を取られるから、1点の損にゃ。',
  ),
  resultQuiz(
    '歩で銀を取ると、どうなるかにゃ？',
    [me('fu', '3g'), me('kin', '2h'), opp('gin', '3f'), opp('kin', '3e')],
    '3g3f',
    0,
    '歩は金に取り返されるけど、銀5点と歩1点の交換にゃ。4点の得にゃ。',
  ),
]

// ---- 守りのまとめ ----

export const mamoriReview: FactStep[] = [
  points(
    '守りの3つのコツ',
    '指す前に、いつもこの3つを思い出すにゃ。',
    '指す前に、相手の番を考える',
    [
      { icon: 'check', title: 'ねらいを見る', text: '相手が次に取りたい駒はどれ？' },
      { icon: 'bolt', title: '安い駒にねらわれたら逃げる', text: 'ひもを付けても、交換で損になる' },
      { icon: 'shield', title: '高い駒にねらわれたらひも', text: '取られても、取り返せば得になる' },
    ],
  ),
  pieceQuiz(
    '相手の番だったら、取られて損をする駒はどれかにゃ？',
    [me('gin', '7g'), me('kin', '7h'), me('kaku', '3g'), opp('kaku', '4d'), opp('fu', '3f')],
    ['7g', '3g'],
    1,
    '銀は角にねらわれているけど、金のひもが付いているにゃ。角は歩にねらわれていて、取られると大損にゃ。',
    (squares) => ({ kind: 'hanging-choice', squares }),
  ),
  moveQuiz(
    '金が桂にねらわれているにゃ。どこへ逃げれば取られないかにゃ？',
    [me('kin', '4f'), opp('kei', '5d'), opp('fu', '4d')],
    [
      ['4f4g', '４七へ逃げる'],
      ['4f4e', '４五へ逃げる'],
    ],
    0,
    '４五には、相手の歩が利いているにゃ。４七なら、どの駒にもねらわれないにゃ。',
    (moves) => ({ kind: 'gain-choice', moves, mode: 'safe' }),
  ),
]

// =============================================================================
// ユニット4: 両取り・串刺し・王手飛車
// =============================================================================

// ---- 両取り ----

export const forkIntro: FactStep[] = [
  slide(
    '両取り',
    '桂を４七に跳ねると、金と角を同時にねらえるにゃ。これが「両取り」にゃ。相手は1つしか逃げられないにゃ。',
    moveDiagram([me('kei', '5i'), opp('kin', '3e'), opp('kaku', '5e')], '5i4g'),
    { kind: 'fork', move: '5i4g', targets: ['3e', '5e'] },
  ),
  moveQuiz(
    '銀をどこへ動かすと、取られずに両取りできるかにゃ？',
    [me('gin', '6g'), opp('kaku', '6e'), opp('hi', '7e')],
    [
      ['6g6f', '６六へ上がる'],
      ['6g5f', '５六へ上がる'],
      ['6g7f', '７六へ上がる'],
    ],
    0,
    '６六なら角と飛車を両取りできて、どちらにも取られないにゃ。７六も両取りだけど、飛車や角に取られてしまうにゃ。',
    (moves) => ({ kind: 'fork-choice', moves }),
  ),
  quiz(
    '両取りをかけられた相手は、どうなるかにゃ？',
    ['1つしか逃げられない', '2つとも逃げられる', '逃げなくてよい'],
    0,
    '1手で動かせる駒は1つだけにゃ。だから、どちらかの駒を取られてしまうにゃ。',
  ),
]

// ---- 持ち駒で両取り ----

export const dropForkIntro: FactStep[] = [
  slide(
    '打って両取り',
    '持ち駒の桂を６五に打つと、金と飛車の両取りにゃ。桂の両取りを「ふんどしの桂」というにゃ。',
    moveDiagram([opp('kin', '5c'), opp('hi', '7c')], dropMove('kei', '6e'), { kei: 1 }),
    { kind: 'fork', move: dropMove('kei', '6e'), targets: ['5c', '7c'] },
  ),
  moveQuiz(
    '持ち駒の銀をどこに打てば、取られずに両取りできるかにゃ？',
    [opp('hi', '4c'), opp('kaku', '5c')],
    [
      [dropMove('gin', '5d'), '５四に打つ'],
      [dropMove('gin', '4d'), '４四に打つ'],
      [dropMove('gin', '6d'), '６四に打つ'],
    ],
    0,
    '５四なら飛車と角の両取りで、どちらにも取られないにゃ。４四も両取りだけど、飛車と角に取られてしまうにゃ。',
    (moves) => ({ kind: 'fork-choice', moves }),
    { gin: 1 },
  ),
  quiz(
    '持ち駒で両取りをかけやすいのは、なぜかにゃ？',
    ['好きな空いたマスに打てるから', '打った駒は取られないから', '2回続けて指せるから'],
    0,
    '持ち駒は、空いているマスならどこにでも打てるにゃ。だから両取りのマスをねらいやすいにゃ。',
  ),
]

// ---- 串刺し ----

export const skewerIntro: FactStep[] = [
  slide(
    '串刺し',
    '香を打つと、角と、そのうしろの飛車をまっすぐねらえるにゃ。角が逃げたら飛車を取れるにゃ。これが「串刺し」にゃ。',
    moveDiagram([opp('kaku', '5c'), opp('hi', '5a')], dropMove('kyo', '5f'), { kyo: 1 }),
    { kind: 'skewer', move: dropMove('kyo', '5f'), front: '5c', back: '5a' },
  ),
  quiz(
    '串刺しで、前の駒が逃げたらどうなるかにゃ？',
    ['うしろの駒を取れる', '前の駒を取れる', '何も取れない'],
    0,
    '前の駒がどくと、うしろの駒まで利きが通るにゃ。だから、うしろの駒を取れるにゃ。',
  ),
  moveQuiz(
    '持ち駒の香をどこに打てば、串刺しになるかにゃ？',
    [opp('kaku', '3c'), opp('hi', '3a'), opp('gin', '5c')],
    [
      [dropMove('kyo', '3f'), '３六に打つ'],
      [dropMove('kyo', '5f'), '５六に打つ'],
    ],
    0,
    '３筋は角のうしろに飛車がいるから、香で串刺しにできるにゃ。５筋は銀1枚だけにゃ。',
    (moves) => ({ kind: 'skewer-choice', moves }),
    { kyo: 1 },
  ),
]

// ---- 王手飛車 ----

export const outeHishaIntro: FactStep[] = [
  slide(
    '王手飛車',
    '角を打って、玉に王手をしながら飛車もねらうにゃ。玉は逃げるしかないから、次に飛車を取れるにゃ。これが「王手飛車」にゃ。',
    moveDiagram([opp('ou', '3a'), opp('hi', '7a')], dropMove('kaku', '5c'), { kaku: 1 }),
    { kind: 'fork', move: dropMove('kaku', '5c'), targets: ['3a', '7a'] },
  ),
  moveQuiz(
    '持ち駒の角をどこに打てば、王手飛車になるかにゃ？',
    [opp('ou', '5a'), opp('hi', '1a')],
    [
      [dropMove('kaku', '3c'), '３三に打つ'],
      [dropMove('kaku', '7c'), '７三に打つ'],
      [dropMove('kaku', '2b'), '２二に打つ'],
    ],
    0,
    '３三に打つと、玉と飛車を同時にねらえるにゃ。７三は玉だけ、２二は飛車だけしかねらえないにゃ。',
    (moves) => ({ kind: 'fork-choice', moves }),
    { kaku: 1 },
  ),
  quiz(
    '王手飛車をかけられた相手は、まず何をしないといけないかにゃ？',
    ['王手をかわす', '飛車を逃がす', '駒を打つ'],
    0,
    '王手はほうっておけないにゃ。玉を守るしかないから、そのすきに飛車を取れるにゃ。',
  ),
]

// ---- 手筋のまとめ ----

export const tesujiReview: FactStep[] = [
  points('1手で2つねらう', 'どれも、相手に1手では守れない形を作るにゃ。', '1手で2つの駒をねらう', [
    { icon: 'bolt', title: '両取り', text: '1つの駒で、2つの駒を同時にねらう' },
    { icon: 'star', title: '串刺し', text: 'まっすぐ並んだ駒を、前からねらう' },
    { icon: 'check', title: '王手飛車', text: '王手をしながら、飛車をねらう' },
  ]),
  moveQuiz(
    '持ち駒の金をどこに打てば、取られずに両取りできるかにゃ？',
    [opp('hi', '6c'), opp('kaku', '5c')],
    [
      [dropMove('kin', '5d'), '５四に打つ'],
      [dropMove('kin', '6d'), '６四に打つ'],
      [dropMove('kin', '7d'), '７四に打つ'],
    ],
    0,
    '５四なら飛車と角の両取りで、どちらにも取られないにゃ。６四も両取りだけど、飛車と角に取られてしまうにゃ。',
    (moves) => ({ kind: 'fork-choice', moves }),
    { kin: 1 },
  ),
  quiz(
    '両取り・串刺し・王手飛車に共通することはどれかにゃ？',
    ['1手で2つの駒をねらう', '駒を成る', '玉を囲う'],
    0,
    'どれも1手で2つの駒をねらう手にゃ。相手は1つしか守れないから、駒得できるにゃ。',
  ),
]
