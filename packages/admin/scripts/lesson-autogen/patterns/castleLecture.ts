/**
 * コース「囲いを覚えよう」の座学（説明・クイズ）
 *
 * 文は駒猫のせりふ（語尾「〜にゃ」）。1枚の本文は 80 字前後まで。
 * 盤の図は castleBuild.ts の完成形から作る。範囲は囲いが見える 5筋×4段。玉は強調（strong）、守りの金銀は soft。
 * 将棋の内容は一般に知られている定説だけを書く。
 * 詳細: docs/designs/lesson-lecture-steps.md
 */

import type { BoardDiagram, DiagramArrow, DiagramRange } from '@komaneko/shared'
import { toDiagramSquare } from '@komaneko/shared'
import type { LectureStep } from '../generator'
import { ANAGUMA, type CastleDef, FUNE, MINO, YAGURA } from './castleBuild'

// =============================================================================
// 盤の図
// =============================================================================

/** 右側の囲い（美濃）の範囲: 筋5〜1・段6〜9 */
const RIGHT: DiagramRange = { fileMin: 1, fileMax: 5, rankMin: 6, rankMax: 9 }
/** 左側の囲い（舟・矢倉・穴熊）の範囲: 筋9〜5・段6〜9 */
const LEFT: DiagramRange = { fileMin: 5, fileMax: 9, rankMin: 6, rankMax: 9 }
/** 自陣の横いっぱい（飛車と玉の位置を見せる）: 筋9〜1・段7〜9 */
const WIDE: DiagramRange = { fileMin: 1, fileMax: 9, rankMin: 7, rankMax: 9 }
/** 美濃囲いの前と後をくらべる範囲: 筋6〜2・段6〜9（飛車・玉・金銀が入る） */
const MINO_MOVE: DiagramRange = { fileMin: 2, fileMax: 6, rankMin: 6, rankMax: 9 }

/**
 * 美濃囲いを組む前（玉がまん中のまま。飛車は左に振ってある）。
 * 完成形（MINO.completedSfen）から、玉を５九・銀を３九・金を６九に戻した局面
 */
export const BEFORE_MINO_SFEN = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/2PPPP3/PPB3PPP/2SR5/LN1GKGSNL b - 1'

/** 平手の初期配置（飛車は２八。振る前） */
export const INITIAL_SFEN = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1'

/**
 * 舟囲いを組む前（玉が５九のまま）。完成形（FUNE.completedSfen）から玉を５九に戻した局面
 */
export const BEFORE_FUNE_SFEN =
  'lnsgkgsnl/1r5b1/ppppppppp/9/9/2P1P2P1/PP1P1PP1P/1B2G2R1/LNSGK1SNL b - 1'

/**
 * 矢印の決まり: 動く駒のいるマスから、空いているマスへ、まっすぐ（縦・横・ななめ）に引く。途中のマスに駒を置かない。
 * 玉の通り道のように曲がるときは、矢印をつなげる（2本目の矢印は1本目の行き先から引く）
 */
/** 美濃囲い: 玉の通り道（５九 → ４八 → ２八） */
const MINO_KING_PATH: DiagramArrow[] = [
  { from: '5i', to: '4h' },
  { from: '4h', to: '2h' },
]
/** 舟囲い: 玉の通り道（５九 → ６八 → ７八） */
const FUNE_KING_PATH: DiagramArrow[] = [
  { from: '5i', to: '6h' },
  { from: '6h', to: '7h' },
]

/** 囲いの完成形の図（玉は strong、守りの金銀は soft） */
function castleDiagram(
  castle: CastleDef,
  range: DiagramRange,
  arrows?: DiagramArrow[],
): BoardDiagram {
  const highlights = castle.formation
    .filter((f) => f.type === 'ou' || f.type === 'kin' || f.type === 'gin')
    .map((f) => ({
      square: toDiagramSquare(9 - f.pos.col, f.pos.row + 1),
      tone: f.type === 'ou' ? ('strong' as const) : ('soft' as const),
    }))
  return { sfen: castle.completedSfen, range, highlights, ...(arrows ? { arrows } : {}) }
}

const king = (square: string) => [{ square, tone: 'strong' as const }]

// =============================================================================
// 選択肢
// =============================================================================

/** 4つの囲いの名前（まとめのクイズはこの順で出す） */
const NAMES = ['美濃囲い', '舟囲い', '矢倉囲い', '穴熊囲い']

// =============================================================================
// 囲いを知る
// =============================================================================

export const whatIsCastle: LectureStep[] = [
  {
    type: 'slide',
    content: {
      title: '玉が詰んだら負け',
      body: '将棋は、玉が逃げられなくなったら（詰んだら）負けにゃ。だから攻めるのと同じくらい、自分の玉を守るのが大事にゃ。',
      layout: 'character',
    },
  },
  {
    type: 'slide',
    content: {
      title: '囲う前の玉',
      body: '玉がまん中にいて、すぐそばに飛車もいるにゃ。戦いが始まると、玉まで巻きこまれやすくて危ないにゃ。',
      diagram: { sfen: BEFORE_MINO_SFEN, range: MINO_MOVE, highlights: king('5i') },
    },
  },
  {
    type: 'slide',
    content: {
      title: '玉を移して囲う',
      body: '玉を戦いから遠いほうへ移して、金や銀をそばに集めるにゃ。この守りの形を「囲い」というにゃ。',
      diagram: {
        sfen: BEFORE_MINO_SFEN,
        range: MINO_MOVE,
        highlights: king('5i'),
        arrows: MINO_KING_PATH,
      },
    },
  },
  {
    type: 'slide',
    content: {
      title: '囲った後の玉',
      body: '玉のまわりを金と銀が守っているにゃ。これなら少し攻められても、すぐには詰まないにゃ。',
      diagram: castleDiagram(MINO, MINO_MOVE),
    },
  },
  {
    type: 'slide',
    content: {
      title: 'このコースで学ぶ囲い',
      body: '1つずつ見ていくにゃ。楽しみにゃ！',
      layout: 'points',
      points: {
        headline: '美濃・舟・矢倉・穴熊の4つ',
        items: [
          { icon: 'check', title: '形', text: 'どの駒で、玉をどう守るか' },
          { icon: 'shield', title: '強いところ・弱いところ', text: 'どこからの攻めに強いか' },
          { icon: 'bolt', title: '組み方', text: '自分で指して、囲いを組んでみる' },
        ],
      },
    },
  },
  {
    type: 'quiz',
    content: {
      question: '囲いは、何のための形かにゃ？',
      choices: ['自分の玉を守るため', '相手の玉を早く詰ますため', '駒をたくさん取るため'],
      answerIndex: 0,
      explanation: '囲いは、自分の玉を守るための形にゃ。玉が詰んだら負けだから、守りも大事にゃ。',
    },
  },
  {
    type: 'quiz',
    content: {
      question: '囲いで、玉のそばに置いて守ることが多い駒はどれかにゃ？',
      diagram: castleDiagram(MINO, MINO_MOVE),
      choices: ['飛車と角', '金と銀', '桂と香'],
      answerIndex: 1,
      explanation: '玉のそばで守るのは、金と銀が多いにゃ。図でも、玉のまわりに金と銀がいるにゃ。',
    },
  },
]

export const kindsOfCastle: LectureStep[] = [
  {
    type: 'slide',
    content: {
      title: '居飛車と振り飛車',
      body: '飛車をはじめの場所のまま戦うのが居飛車、横に動かして戦うのが振り飛車にゃ。どちらかで、組む囲いが変わるにゃ。',
      // 飛車が２八にいて、まだ振っていない局面（矢印が別の駒に重ならない）
      diagram: { sfen: INITIAL_SFEN, range: WIDE, arrows: [{ from: '2h', to: '6h' }] },
    },
  },
  {
    type: 'slide',
    content: {
      title: '居飛車の囲い',
      body: '居飛車は飛車が右にいるから、玉を左に寄せるにゃ。舟囲い・矢倉囲い・穴熊囲いが、居飛車の囲いにゃ。',
      diagram: {
        sfen: BEFORE_FUNE_SFEN,
        range: WIDE,
        highlights: king('5i'),
        arrows: FUNE_KING_PATH,
      },
    },
  },
  {
    type: 'slide',
    content: {
      title: '振り飛車の囲い',
      body: '振り飛車は飛車が左に行くから、玉を右に寄せるにゃ。美濃囲いが、振り飛車でいちばんよく使う囲いにゃ。',
      diagram: {
        sfen: BEFORE_MINO_SFEN,
        range: WIDE,
        highlights: king('5i'),
        arrows: MINO_KING_PATH,
      },
    },
  },
  {
    type: 'slide',
    content: {
      title: '玉と飛車ははなす',
      body: '飛車のいるほうは、戦いが始まりやすい場所にゃ。だから玉は、飛車と反対のほうへ寄せると安心にゃ。',
      // 囲う前: 玉のすぐそばに飛車がいる形
      diagram: { sfen: BEFORE_MINO_SFEN, range: MINO_MOVE, highlights: king('5i') },
    },
  },
  {
    type: 'quiz',
    content: {
      question: '振り飛車のとき、玉はどちらに寄せるかにゃ？',
      diagram: { sfen: MINO.completedSfen, range: WIDE },
      choices: ['飛車と反対のほう（右）', '飛車と同じほう（左）', 'まん中のまま動かさない'],
      answerIndex: 0,
      explanation:
        '振り飛車は飛車を左に動かすから、玉は反対の右に寄せるにゃ。玉と飛車ははなすのが基本にゃ。',
    },
  },
  {
    type: 'quiz',
    content: {
      question: '振り飛車でいちばんよく使う囲いはどれかにゃ？',
      choices: ['舟囲い', '美濃囲い', '矢倉囲い'],
      answerIndex: 1,
      explanation: '振り飛車の代表の囲いは美濃囲いにゃ。舟囲いと矢倉囲いは、居飛車で使う囲いにゃ。',
    },
  },
]

// =============================================================================
// 4つの囲いの形と特徴
// =============================================================================

export const minoLecture: LectureStep[] = [
  {
    type: 'slide',
    content: {
      title: '美濃囲いの形',
      body: '玉を右はしの近くに寄せて、銀1枚と金2枚で守る形にゃ。振り飛車でいちばんよく使う囲いにゃ。',
      diagram: castleDiagram(MINO, RIGHT),
    },
  },
  {
    type: 'slide',
    content: {
      title: '美濃囲いのいいところ',
      body: '金と銀がななめにつながって、玉を守っているにゃ。少ない手数で組めるのが、いちばんのいいところにゃ。',
      diagram: castleDiagram(MINO, RIGHT),
    },
  },
  {
    type: 'slide',
    content: {
      title: '美濃囲いの弱いところ',
      body: '端（はし）からの攻めや、玉の上からの攻めには弱めにゃ。端の歩を突いて攻められたら、気をつけるにゃ。',
      diagram: castleDiagram(MINO, RIGHT),
    },
  },
  {
    type: 'quiz',
    content: {
      question: '美濃囲いで、玉を守っている駒はどれかにゃ？',
      diagram: { sfen: MINO.completedSfen, range: RIGHT, highlights: king('2h') },
      choices: ['金2枚と銀1枚', '金1枚と銀2枚', '飛車と角'],
      answerIndex: 0,
      explanation: '美濃囲いは、銀1枚と金2枚で玉を守る形にゃ。',
    },
  },
  {
    type: 'quiz',
    content: {
      question: '美濃囲いが弱いのは、どこからの攻めかにゃ？',
      diagram: castleDiagram(MINO, RIGHT),
      choices: ['端からの攻め', 'まん中からの攻め'],
      answerIndex: 0,
      explanation:
        '端からの攻めにゃ。端は、美濃囲いのいちばんの弱点といわれるにゃ。気をつけるにゃ。',
    },
  },
]

export const funeLecture: LectureStep[] = [
  {
    type: 'slide',
    content: {
      title: '舟囲いの形',
      body: '玉を左に寄せて、2枚の金で守る形にゃ。居飛車でよく使う、かんたんな囲いにゃ。',
      diagram: castleDiagram(FUNE, LEFT),
    },
  },
  {
    type: 'slide',
    content: {
      title: '舟囲いの強いところ',
      body: '組むのにかかる手数が少ないにゃ。だから、早く攻めたいときに向いている囲いにゃ。',
      diagram: castleDiagram(FUNE, LEFT),
    },
  },
  {
    type: 'slide',
    content: {
      title: '舟囲いの弱いところ',
      body: '玉の上があいていて、守りがうすいにゃ。上から攻められると、くずれやすいにゃ。',
      diagram: castleDiagram(FUNE, LEFT),
    },
  },
  {
    type: 'quiz',
    content: {
      question: 'この囲いの名前はどれかにゃ？',
      diagram: castleDiagram(FUNE, LEFT),
      choices: ['美濃囲い', '舟囲い', '穴熊囲い'],
      answerIndex: 1,
      explanation: '玉を左に寄せて、2枚の金で守るのは舟囲いにゃ。',
    },
  },
  {
    type: 'quiz',
    content: {
      question: '舟囲いのいいところはどれかにゃ？',
      diagram: castleDiagram(FUNE, LEFT),
      choices: ['少ない手数で組める', '上からの攻めにとても強い', '玉が隅にいて王手がかかりにくい'],
      answerIndex: 0,
      explanation: '舟囲いは少ない手数で組めるのがいいところにゃ。上からの攻めには弱いにゃ。',
    },
  },
]

export const yaguraLecture: LectureStep[] = [
  {
    type: 'slide',
    content: {
      title: '矢倉囲いの形',
      body: '玉を左に寄せて、金2枚と銀1枚で玉の上と横を守る形にゃ。ここで学ぶのは「金矢倉」という形にゃ。',
      diagram: castleDiagram(YAGURA, LEFT),
    },
  },
  {
    type: 'slide',
    content: {
      title: '矢倉囲いの強いところ',
      body: '金銀3枚が玉の上をしっかり守るから、正面（上）からの攻めに強いにゃ。居飛車どうしの戦いでよく使うにゃ。',
      diagram: castleDiagram(YAGURA, LEFT),
    },
  },
  {
    type: 'slide',
    content: {
      title: '矢倉囲いの弱いところ',
      body: '組むのに手数がかかるにゃ。それに、端（はし）から攻められるのは苦手にゃ。',
      diagram: castleDiagram(YAGURA, LEFT),
    },
  },
  {
    type: 'quiz',
    content: {
      question: 'この囲いの名前はどれかにゃ？',
      diagram: castleDiagram(YAGURA, LEFT),
      choices: ['舟囲い', '美濃囲い', '矢倉囲い'],
      answerIndex: 2,
      explanation: '金2枚と銀1枚が玉の上と横を守るのは矢倉囲い（金矢倉）にゃ。',
    },
  },
  {
    type: 'quiz',
    content: {
      question: '矢倉囲いが特に強いのは、どこからの攻めかにゃ？',
      diagram: castleDiagram(YAGURA, LEFT),
      choices: ['正面（上）からの攻め', '端からの攻め'],
      answerIndex: 0,
      explanation: '矢倉囲いは、正面（上）からの攻めに強いにゃ。端からの攻めは苦手にゃ。',
    },
  },
]

export const anagumaLecture: LectureStep[] = [
  {
    type: 'slide',
    content: {
      title: '穴熊囲いの形',
      body: '香を1つ上げて、玉をいちばん隅にもぐらせ、銀と金でふたをする形にゃ。ここで学ぶのは居飛車の穴熊にゃ。',
      diagram: castleDiagram(ANAGUMA, LEFT),
    },
  },
  {
    type: 'slide',
    content: {
      title: '穴熊囲いの強いところ',
      body: '玉が隅の奥にいるから、王手がかかりにくいにゃ。とても固くて、相手の攻めがなかなか届かないにゃ。',
      diagram: castleDiagram(ANAGUMA, LEFT),
    },
  },
  {
    type: 'slide',
    content: {
      title: '穴熊囲いの弱いところ',
      body: '組むのに手数がかかるにゃ。それに玉の逃げ道が少ないから、端から攻められると苦しくなることがあるにゃ。',
      diagram: castleDiagram(ANAGUMA, LEFT),
    },
  },
  {
    type: 'quiz',
    content: {
      question: 'この囲いの名前はどれかにゃ？',
      diagram: castleDiagram(ANAGUMA, LEFT),
      choices: NAMES,
      answerIndex: 3,
      explanation: '玉がいちばん隅にもぐって、銀と金でふたをしているのは穴熊囲いにゃ。',
    },
  },
  {
    type: 'quiz',
    content: {
      question: '穴熊囲いの、こまるところはどれかにゃ？',
      diagram: castleDiagram(ANAGUMA, LEFT),
      choices: ['組むのに手数がかかる', '王手がかかりやすい', '金銀が玉から遠い'],
      answerIndex: 0,
      explanation:
        '穴熊囲いはとても固いけれど、組むのに手数がかかるにゃ。王手はかかりにくい囲いにゃ。',
    },
  },
]

// =============================================================================
// くらべて選ぶ
// =============================================================================

export const compareCastles: LectureStep[] = [
  {
    type: 'slide',
    content: {
      title: '固さをくらべる',
      body: '4つの中でいちばん固いのは穴熊囲いにゃ。舟囲いは手軽なぶん、守りはうすめにゃ。',
      layout: 'chart',
      // 長さは「だいたいの目安」。穴熊がいちばん固く、舟がうすい（美濃と矢倉はその間）
      chart: {
        title: '囲いの固さ',
        minLabel: 'うすい',
        maxLabel: '固い',
        bars: [
          { label: '舟囲い', value: 30 },
          { label: '美濃囲い', value: 60 },
          { label: '矢倉囲い', value: 65 },
          { label: '穴熊囲い', value: 95 },
        ],
      },
    },
  },
  {
    type: 'slide',
    content: {
      title: '組みやすさをくらべる',
      body: '舟囲いと美濃囲いは、少ない手数で組めるにゃ。矢倉囲いと穴熊囲いは固いけれど、組むのに手数がかかるにゃ。',
      layout: 'chart',
      // 長さは「だいたいの目安」。舟・美濃は少なく、矢倉・穴熊は多い
      chart: {
        title: '組むのにかかる手数',
        minLabel: '少ない',
        maxLabel: '多い',
        bars: [
          { label: '舟囲い', value: 30 },
          { label: '美濃囲い', value: 40 },
          { label: '矢倉囲い', value: 80 },
          { label: '穴熊囲い', value: 90 },
        ],
      },
    },
  },
  {
    type: 'slide',
    content: {
      title: '強い向きをくらべる',
      body: '囲いによって、強い向きがちがうにゃ。弱い向きから攻められないよう、気をつけるにゃ。',
      layout: 'points',
      points: {
        headline: '囲いごとに、強い向き・弱い向きがある',
        items: [
          { icon: 'shield', title: '美濃囲い', text: '端と玉の頭からの攻めに弱い' },
          { icon: 'shield', title: '矢倉囲い', text: '正面（上）からの攻めに強い' },
        ],
      },
    },
  },
  {
    type: 'slide',
    content: {
      title: '囲いの選び方',
      body: '早く攻めたいなら手数の少ない囲い、じっくり戦うなら固い囲いを選ぶにゃ。',
      layout: 'character',
    },
  },
  {
    type: 'quiz',
    content: {
      question: 'いちばん固いけれど、組むのに手数がかかる囲いはどれかにゃ？',
      choices: ['舟囲い', '美濃囲い', '穴熊囲い'],
      answerIndex: 2,
      explanation: '穴熊囲いはいちばん固いけれど、組むのに手数がかかるにゃ。',
    },
  },
  {
    type: 'quiz',
    content: {
      question: '早く攻めたいときに向いている、手数の少ない居飛車の囲いはどれかにゃ？',
      choices: ['舟囲い', '矢倉囲い', '穴熊囲い'],
      answerIndex: 0,
      explanation: '舟囲いは少ない手数で組めるから、早く攻めたいときに向いているにゃ。',
    },
  },
]

/** まとめ: 形から囲いを見抜く（名前は選択肢にだけ出す） */
export const guessCastle: LectureStep[] = [
  {
    type: 'quiz',
    content: {
      question: 'この形の囲いはどれかにゃ？',
      diagram: castleDiagram(MINO, RIGHT),
      choices: NAMES,
      answerIndex: 0,
      explanation: '玉を右に寄せて、銀1枚と金2枚がななめに並ぶのは美濃囲いにゃ。',
    },
  },
  {
    type: 'quiz',
    content: {
      question: 'この形の囲いはどれかにゃ？',
      diagram: castleDiagram(YAGURA, LEFT),
      choices: NAMES,
      answerIndex: 2,
      explanation: '金2枚と銀1枚が玉の上と横をしっかり守るのは矢倉囲いにゃ。',
    },
  },
  {
    type: 'quiz',
    content: {
      question: 'この形の囲いはどれかにゃ？',
      diagram: castleDiagram(ANAGUMA, LEFT),
      choices: NAMES,
      answerIndex: 3,
      explanation: '玉がいちばん隅にもぐって、銀と金でふたをしているのは穴熊囲いにゃ。',
    },
  },
]
