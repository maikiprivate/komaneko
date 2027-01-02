/**
 * コース「序盤と作戦」（駒塾 入門 第4章）の座学（説明・クイズ）
 *
 * 文は駒猫のせりふ（語尾「〜にゃ」）。下書きなので、オーナーがあとで直す。
 * 決まり（lectureRules.ts）: 新しいことを説明したら、その直後にクイズを2〜3問。盤面や聞き方を変えて確かめる。
 * 下の配列は「説明1つ＋その直後のクイズ」のまとまり。指す問題は patterns/jobanSakusen.ts でまとまりの後に並べる。
 *
 * 序盤の盤の図は、初期配置から実際に指した局面（opening-line の moves）にする。駒を置いて作らない。
 * 棒銀の図は、棒銀の手順（▲２六歩 ▲２五歩 ▲３八銀 ▲２七銀 ▲２六銀 ▲１五銀 ▲２四歩 △同歩 ▲同銀 △２三歩 ▲同銀成 △同金 ▲同飛成）
 * に、相手のふつうの序盤の手をはさんだもの。
 * 図や問いの「事実」（手順が指せる・棋譜・角道・飛車先・玉と飛車の距離・囲いの形・利いている駒の数・王手）は fact に書き、
 * テスト（jobanSakusen.test.ts）がアプリ側のルールで確かめ直す（lectureFactCheck.ts）。
 * 将棋の内容は、一般に知られている定説だけを書く。
 * クイズの正解の位置は、コースの定義で balanceAnswers がならす（ここでは正解をどこに書いてもよい）。
 */

import type { BoardDiagram, DiagramHighlight, DiagramRange } from '@komaneko/shared'
import { toDiagramSquare } from '@komaneko/shared'
import { toSfen } from '../board'
import { ANAGUMA, type CastleDef, FUNE, MINO, YAGURA } from './castleBuild'
import { playLine } from './joban'
import {
  type FactStep,
  type LectureFact,
  me,
  opp,
  points,
  quiz,
  sfenOf,
  slide,
  talk,
  wrap,
} from './komaRulesDiagram'

// =============================================================================
// 盤の図
// =============================================================================

const strong = (square: string): DiagramHighlight => ({ square, tone: 'strong' })
const soft = (square: string): DiagramHighlight => ({ square, tone: 'soft' })

/** 初期配置から moves を指した局面の SFEN（先手番） */
function lineSfen(moves: string[]): string {
  const s = playLine(moves)
  if (!s) throw new Error(`指せない手順: ${moves.join(' ')}`)
  return toSfen(s)
}

/** 手順の図。next があれば、その手の矢印と行き先を濃く光らせる */
function lineDiagram(
  moves: string[],
  opts: { next?: string; strong?: string[]; soft?: string[]; range?: DiagramRange } = {},
): BoardDiagram {
  const highlights = [
    ...(opts.next ? [strong(opts.next.slice(2, 4))] : []),
    ...(opts.strong ?? []).map(strong),
    ...(opts.soft ?? []).map(soft),
  ]
  return {
    sfen: lineSfen(moves),
    ...(opts.range && { range: opts.range }),
    ...(highlights.length > 0 && { highlights }),
    ...(opts.next && { arrows: [{ from: opts.next.slice(0, 2), to: opts.next.slice(2, 4) }] }),
  }
}

/** 手順の局面の説明（next があれば矢印と棋譜） */
function lineSlide(
  title: string,
  body: string,
  moves: string[],
  opts: { next?: string; strong?: string[]; soft?: string[]; range?: DiagramRange } = {},
): FactStep {
  return slide(title, body, lineDiagram(moves, opts), {
    kind: 'opening-line',
    moves,
    ...(opts.next && { next: opts.next }),
  })
}

type ChoiceRule = 'kakumichi' | 'hishasaki' | 'ou-away' | 'bogin'

/** 「どの手？」: 選択肢は手の棋譜（[手, 棋譜]）。答えの手だけが rule に合う */
function choiceQuiz(
  question: string,
  moves: string[],
  choices: [string, string][],
  answer: number,
  explanation: string,
  rule: ChoiceRule,
  opts: { range?: DiagramRange } = {},
): FactStep {
  return quiz(
    question,
    choices.map(([, c]) => c),
    answer,
    explanation,
    lineDiagram(moves, opts),
    { kind: 'opening-choice', line: moves, moves: choices.map(([m]) => m), rule },
  )
}

/** 手順の局面のクイズ（fact は手順のほかの事実） */
function lineQuiz(
  question: string,
  moves: string[],
  choices: string[],
  answer: number,
  explanation: string,
  fact: LectureFact,
  opts: { strong?: string[]; soft?: string[]; range?: DiagramRange } = {},
): FactStep {
  return quiz(question, choices, answer, explanation, lineDiagram(moves, opts), fact)
}

/** 右側の囲い（美濃）の範囲: 筋6〜1・段6〜9（振った飛車も見える） */
const RIGHT: DiagramRange = { fileMin: 1, fileMax: 6, rankMin: 6, rankMax: 9 }
/** 左側の囲い（舟・矢倉・穴熊）の範囲: 筋9〜4・段6〜9 */
const LEFT: DiagramRange = { fileMin: 4, fileMax: 9, rankMin: 6, rankMax: 9 }
/** 自陣と、そのすぐ前（序盤の図） */
const CAMP: DiagramRange = { fileMin: 1, fileMax: 9, rankMin: 5, rankMax: 9 }
/** ２筋のあたり（棒銀の図） */
const BOGIN_RANGE: DiagramRange = { fileMin: 1, fileMax: 5, rankMin: 1, rankMax: 9 }

/** 囲いの完成形の図（玉は濃く、守りの金銀・香は淡く） */
function castleDiagram(castle: CastleDef, range: DiagramRange, marks = true): BoardDiagram {
  const highlights = castle.formation.map((f) => ({
    square: toDiagramSquare(9 - f.pos.col, f.pos.row + 1),
    tone: f.type === 'ou' ? ('strong' as const) : ('soft' as const),
  }))
  return { sfen: castle.completedSfen, range, ...(marks && { highlights }) }
}

type CastleKey = 'mino' | 'fune' | 'yagura' | 'anaguma'
const CASTLE_NAME: Record<CastleKey, string> = {
  mino: '美濃囲い',
  fune: '舟囲い',
  yagura: '矢倉囲い',
  anaguma: '穴熊囲い',
}

/** 「この囲いの名前は？」（図には光を付けない） */
function castleQuiz(
  castle: CastleDef,
  range: DiagramRange,
  keys: CastleKey[],
  answer: number,
  explanation: string,
  question = 'この囲いの名前はどれかにゃ？',
): FactStep {
  return quiz(
    question,
    keys.map((k) => CASTLE_NAME[k]),
    answer,
    explanation,
    castleDiagram(castle, range, false),
    { kind: 'castle', castles: keys },
  )
}

/** 「どのマス？」（囲いの図で、自分の駒 piece のマス） */
function castlePieceQuiz(
  question: string,
  castle: CastleDef,
  range: DiagramRange,
  piece: 'ou' | 'gin' | 'kin',
  squares: [string, string][],
  answer: number,
  explanation: string,
): FactStep {
  return quiz(
    question,
    squares.map(([, n]) => n),
    answer,
    explanation,
    castleDiagram(castle, range, false),
    { kind: 'piece-at', piece, squares: squares.map(([s]) => s) },
  )
}

// =============================================================================
// 手順（初期配置から。先手・後手の交互）
// =============================================================================

/** 居飛車の序盤: ▲７六歩 △３四歩 ▲２六歩 △８四歩 */
const IBISHA = ['7g7f', '3c3d', '2g2f', '8c8d']
/** 四間飛車: ▲７六歩 △３四歩 ▲６六歩 △８四歩 ▲６八飛 △８五歩 */
const SHIKEN = ['7g7f', '3c3d', '6g6f', '8c8d', '2h6h', '8d8e']
/** 三間飛車: ▲７六歩 △３四歩 ▲６六歩 △８四歩 ▲７八飛 △６二銀 */
const SANGEN = ['7g7f', '3c3d', '6g6f', '8c8d', '2h7h', '7a6b']

/** 棒銀（相手はふつうの序盤の手。△３二金で２筋を守る） */
const B1 = ['2g2f', '8c8d'] // ▲２六歩 △８四歩
const B2 = [...B1, '2f2e', '8d8e'] // ▲２五歩 △８五歩
const B3 = [...B2, '3i3h', '4a3b'] // ▲３八銀 △３二金
const B4 = [...B3, '3h2g', '7a7b'] // ▲２七銀 △７二銀
const B5 = [...B4, '2g2f', '6a5b'] // ▲２六銀 △５二金
const B6 = [...B5, '2f1e', '9c9d'] // ▲１五銀 △９四歩
const B7 = [...B6, '2e2d', '2c2d'] // ▲２四歩 △同歩
const B8 = [...B7, '1e2d', 'P*2c'] // ▲同銀 △２三歩
const B9 = [...B8, '2d2c+', '3b2c'] // ▲同銀成 △同金
const B10 = [...B9, '2h2c+'] // ▲同飛成

// =============================================================================
// ユニット1: 序盤の基本と玉を囲う理由
// =============================================================================

// ---- 序盤ですること ----

export const jobanIntro: FactStep[] = [
  points(
    '序盤ですること',
    '将棋の一局は、序盤・中盤・終盤に分けられるにゃ。序盤は、戦いの前に駒の形を整える時間にゃ。',
    '序盤は、戦いの準備をする時間',
    [
      { icon: 'bolt', title: '大駒の道を開ける', text: '角道を開けて、飛車先の歩を伸ばす' },
      { icon: 'shield', title: '玉を囲う', text: '玉を戦いから遠ざけて、金銀で守る' },
      { icon: 'star', title: '攻めの形を作る', text: '銀などを前に出して、攻めの準備' },
    ],
  ),
  quiz(
    '序盤にすることはどれかにゃ？',
    ['玉を囲う', '相手の玉を詰ます', '王手をかけつづける'],
    0,
    '序盤は戦いの準備にゃ。玉を囲って、大駒の道を開けて、攻めの形を作るにゃ。',
  ),
  quiz(
    '戦いの前に、駒の形を整える時間はどれかにゃ？',
    ['序盤', '中盤', '終盤'],
    0,
    '一局のはじめの「序盤」にゃ。中盤で駒がぶつかり、終盤で玉を詰ませ合うにゃ。',
  ),
]

export const kakumichiIntro: FactStep[] = [
  slide(
    '角道を開ける',
    'はじめの一手でよく指すのが「７六歩」にゃ。角の斜め前の歩を突くと、角の通り道（角道）が開くにゃ。',
    {
      sfen: lineSfen([]),
      range: CAMP,
      highlights: [strong('7f')],
      arrows: [{ from: '7g', to: '7f' }],
    },
    { kind: 'kifu', from: '7g', to: '7f' },
  ),
  choiceQuiz(
    '角道を開ける手はどれかにゃ？',
    [],
    [
      ['7g7f', '７六歩'],
      ['2g2f', '２六歩'],
      ['5g5f', '５六歩'],
    ],
    0,
    '７六歩にゃ。角の斜め前の歩がどくと、角が遠くまで動けるようになるにゃ。',
    'kakumichi',
    { range: CAMP },
  ),
  lineQuiz(
    '角道を開けたにゃ。光った角は、いま何マス動けるかにゃ？',
    ['7g7f', '8c8d'],
    ['1マス', '3マス', '5マス'],
    2,
    '７七・６六・５五・４四と、相手の歩のいる３三まで、5マス動けるにゃ。',
    { kind: 'reach-count', from: '8h', counts: [1, 3, 5] },
    { strong: ['8h'] },
  ),
]

// ---- 飛車先の歩 ----

export const hishasakiIntro: FactStep[] = [
  slide(
    '飛車先の歩を伸ばす',
    '飛車の前の歩を「飛車先の歩」というにゃ。「２六歩」と突いて伸ばすと、飛車が前へ進む道が開いていくにゃ。',
    {
      sfen: lineSfen([]),
      range: CAMP,
      highlights: [strong('2f')],
      arrows: [{ from: '2g', to: '2f' }],
    },
    { kind: 'kifu', from: '2g', to: '2f' },
  ),
  choiceQuiz(
    '飛車先の歩を伸ばす手はどれかにゃ？',
    ['7g7f', '3c3d'],
    [
      ['2g2f', '２六歩'],
      ['7f7e', '７五歩'],
      ['1g1f', '１六歩'],
    ],
    0,
    '２六歩にゃ。飛車のいる２筋の歩を、まっすぐ前に進めるにゃ。',
    'hishasaki',
    { range: CAMP },
  ),
  choiceQuiz(
    '飛車先の歩を、もう1つ伸ばす手はどれかにゃ？',
    ['2g2f', '8c8d'],
    [
      ['9g9f', '９六歩'],
      ['2f2e', '２五歩'],
      ['7g7f', '７六歩'],
    ],
    1,
    '２五歩にゃ。飛車先の歩が相手の陣地に近づいて、攻めの準備が進むにゃ。',
    'hishasaki',
    { range: CAMP },
  ),
]

export const senkeiIntro: FactStep[] = [
  lineSlide(
    '居飛車と振り飛車',
    '飛車を最初の筋のまま戦うのが「居飛車」、左のほうへ動かして戦うのが「振り飛車」にゃ。これは飛車を６八に振った形にゃ。',
    SHIKEN,
    { strong: ['6h'], range: CAMP },
  ),
  lineQuiz(
    'この形は、居飛車と振り飛車のどちらかにゃ？',
    SHIKEN,
    ['居飛車', '振り飛車'],
    1,
    '飛車が左のほうへ動いているから、振り飛車にゃ。６八に振るのは「四間飛車」というにゃ。',
    { kind: 'senkei' },
    { strong: ['6h'], range: CAMP },
  ),
  lineQuiz(
    'この形は、居飛車と振り飛車のどちらかにゃ？',
    [...B2],
    ['居飛車', '振り飛車'],
    0,
    '飛車が最初の２筋のままだから、居飛車にゃ。飛車先の歩が２五まで伸びているにゃ。',
    { kind: 'senkei' },
    { strong: ['2h'], range: CAMP },
  ),
]

// ---- 居玉は危ない ----

/** 居玉の図: 玉が５九のまま。相手の角が１五から、２六・３七・４八を通って玉をねらう */
const IGYOKU_PIECES = [
  me('ou', '5i'),
  me('kin', '4i'),
  me('kin', '6i'),
  me('gin', '3i'),
  me('gin', '7i'),
  me('kei', '2i'),
  me('kei', '8i'),
  me('kyo', '1i'),
  me('kyo', '9i'),
  me('hi', '2h'),
  me('kaku', '8h'),
  me('fu', '9g'),
  me('fu', '8g'),
  me('fu', '7f'),
  me('fu', '6g'),
  me('fu', '5g'),
  me('fu', '4g'),
  me('fu', '3f'),
  me('fu', '2g'),
  me('fu', '1g'),
]
const IGYOKU: BoardDiagram = {
  sfen: sfenOf([...IGYOKU_PIECES, opp('kaku', '1e')]),
  range: CAMP,
  highlights: [strong('5i'), soft('1e')],
}
/** 玉を６八に寄せた図（同じ角でも王手にならない） */
const MOVED_KING: BoardDiagram = {
  sfen: sfenOf([
    ...IGYOKU_PIECES.filter((p) => p.type !== 'ou'),
    me('ou', '6h'),
    opp('kaku', '1e'),
  ]),
  range: CAMP,
  highlights: [strong('6h'), soft('1e')],
}

export const igyokuIntro: FactStep[] = [
  slide(
    '居玉は危ない',
    '最初の位置のままの玉を「居玉」というにゃ。居玉のままだと、相手の角の斜めの利きで、急に王手をかけられてしまうにゃ。',
    IGYOKU,
    { kind: 'check', side: 'sente', inCheck: true },
  ),
  quiz(
    '最初の位置のままの玉を、何というかにゃ？',
    ['居玉', '囲い', '入玉'],
    0,
    '「居玉」にゃ。序盤のうちに玉を動かして、居玉をやめるのが基本にゃ。',
  ),
  quiz(
    '玉を左に寄せたにゃ。同じ角がいても、王手はされているかにゃ？',
    ['されている', 'されていない'],
    1,
    '角の斜めの利きは５九に向いていて、玉はもうそこにいないにゃ。玉を動かすだけで安全になるにゃ。',
    MOVED_KING,
    { kind: 'check', side: 'sente', inCheck: false },
  ),
]

export const kakouIntro: FactStep[] = [
  talk(
    '玉を囲う理由',
    '戦いは、飛車や角のいる所から始まることが多いにゃ。玉を戦いから遠ざけて、金や銀で守ると、急に詰まされにくくなるにゃ。',
  ),
  quiz(
    '玉を囲うと、どうなるかにゃ？',
    ['詰まされにくくなる', '持ち駒が増える', '相手に王手ができる'],
    0,
    '玉のまわりを金や銀で守るから、少し攻められても、すぐには詰まないにゃ。',
  ),
  quiz(
    '玉を守る囲いに、よく使う駒はどれかにゃ？',
    ['金と銀', '飛車と角', '桂と香'],
    0,
    '金と銀にゃ。玉のそばに金銀を集めて守るのが、囲いの基本にゃ。',
  ),
]

// ---- 玉と飛車は離す ----

export const ouHishaIbisha: FactStep[] = [
  lineSlide(
    '玉と飛車は離す',
    '玉と飛車は、離しておくのが基本にゃ。居飛車なら飛車は右にいるから、「６八玉」のように、玉は左へ寄せて囲うにゃ。',
    IBISHA,
    { next: '5i6h', soft: ['2h'], range: CAMP },
  ),
  lineQuiz(
    '居飛車にゃ。玉は、どちらのほうに囲うとよいかにゃ？',
    IBISHA,
    ['左のほう', '右のほう'],
    0,
    '飛車が右にいるから、玉は反対の左のほうに囲うにゃ。戦いは飛車のいる側で起きるにゃ。',
    { kind: 'king-side' },
    { strong: ['5i'], soft: ['2h'], range: CAMP },
  ),
  choiceQuiz(
    '玉を飛車から遠ざける手はどれかにゃ？',
    IBISHA,
    [
      ['5i4h', '４八玉'],
      ['5i6h', '６八玉'],
      ['5i5h', '５八玉'],
    ],
    1,
    '６八玉にゃ。飛車からいちばん遠くなるにゃ。４八玉だと、飛車に近づいてしまうにゃ。',
    'ou-away',
    { range: CAMP },
  ),
]

export const ouHishaFuribisha: FactStep[] = [
  lineSlide(
    '振り飛車なら右へ',
    '振り飛車は、飛車を左に振って、左で戦うにゃ。だから「４八玉」のように、玉は右へ寄せて囲うにゃ。',
    SHIKEN,
    { next: '5i4h', soft: ['6h'], range: CAMP },
  ),
  lineQuiz(
    '四間飛車にゃ。玉は、どちらのほうに囲うとよいかにゃ？',
    SHIKEN,
    ['左のほう', '右のほう'],
    1,
    '飛車が左に振ってあるから、玉は反対の右のほうに囲うにゃ。',
    { kind: 'king-side' },
    { strong: ['5i'], soft: ['6h'], range: CAMP },
  ),
  choiceQuiz(
    '三間飛車にゃ。玉を飛車から遠ざける手はどれかにゃ？',
    SANGEN,
    [
      ['5i6h', '６八玉'],
      ['5i5h', '５八玉'],
      ['5i4h', '４八玉'],
    ],
    2,
    '４八玉にゃ。飛車が７八にいるから、右へ寄せるほど遠くなるにゃ。',
    'ou-away',
    { range: CAMP },
  ),
]

// ---- 序盤のまとめ ----

export const jobanReview: FactStep[] = [
  points(
    '序盤の基本のまとめ',
    'ここまでの序盤の基本を、指してたしかめるにゃ。順番に思い出すにゃ。',
    '大駒の道を開けて、玉は飛車と反対へ',
    [
      { icon: 'bolt', title: '角道と飛車先', text: '７六歩で角道、２六歩で飛車先' },
      { icon: 'shield', title: '居玉をやめる', text: '玉を動かして、金銀で囲う' },
      { icon: 'check', title: '玉と飛車は離す', text: '居飛車は左、振り飛車は右に囲う' },
    ],
  ),
  choiceQuiz(
    '相手が８四歩と突いたにゃ。角道を開ける手はどれかにゃ？',
    ['2g2f', '8c8d'],
    [
      ['9g9f', '９六歩'],
      ['2f2e', '２五歩'],
      ['7g7f', '７六歩'],
    ],
    2,
    '７六歩にゃ。飛車先の歩を伸ばしたあとでも、角道を開けるのは大事な一手にゃ。',
    'kakumichi',
    { range: CAMP },
  ),
  lineQuiz(
    '飛車が５八にいるにゃ。この形は、居飛車と振り飛車のどちらかにゃ？',
    ['7g7f', '3c3d', '5g5f', '8c8d', '2h5h', '8d8e'],
    ['居飛車', '振り飛車'],
    1,
    '飛車をまん中の５筋に振っているから、振り飛車にゃ。「中飛車」というにゃ。',
    { kind: 'senkei' },
    { strong: ['5h'], range: CAMP },
  ),
]

// =============================================================================
// ユニット2: 美濃囲いと舟囲い
// =============================================================================

export const minoShape: FactStep[] = [
  slide(
    '美濃囲い',
    '振り飛車でよく使うのが「美濃囲い」にゃ。玉を２八に寄せて、３八の銀と、４九・５八の金で守る形にゃ。',
    castleDiagram(MINO, RIGHT),
    { kind: 'castle', castles: ['mino'] },
  ),
  castlePieceQuiz(
    '美濃囲いで、玉がいるマスはどこかにゃ？',
    MINO,
    RIGHT,
    'ou',
    [
      ['2h', '２八'],
      ['5i', '５九'],
      ['4h', '４八'],
    ],
    0,
    '２八にゃ。玉を飛車と反対の右はしのほうまで寄せて、金銀で守るにゃ。',
  ),
  castleQuiz(
    MINO,
    RIGHT,
    ['fune', 'mino', 'yagura'],
    1,
    '美濃囲いにゃ。２八の玉を、３八の銀と４九・５八の金が守っているにゃ。',
  ),
]

export const minoGood: FactStep[] = [
  talk(
    '美濃囲いのよいところ',
    '美濃囲いは、少ない手数で組める囲いにゃ。弱いところは、端と、玉の頭（真上）にゃ。',
  ),
  quiz(
    '美濃囲いのよいところはどれかにゃ？',
    ['少ない手数で組める', '真上からの攻めにとても強い', '端からの攻めにとても強い'],
    0,
    '少ない手数で組めることにゃ。金銀3枚で、早く玉を守れるにゃ。',
  ),
  quiz(
    '美濃囲いの弱いところはどこかにゃ？',
    ['端と玉の頭', 'まん中の５筋', '金の横'],
    0,
    '端と玉の頭（真上）にゃ。相手が美濃囲いなら、そこをねらうとよいにゃ。',
  ),
]

export const minoSide: FactStep[] = [
  slide(
    '飛車を振ってから囲う',
    '美濃囲いは、飛車を左に振ってから、玉を右へ寄せて組むにゃ。玉と飛車を離す基本どおりの囲いにゃ。',
    { ...castleDiagram(MINO, RIGHT, false), highlights: [strong('2h'), soft('6h')] },
    { kind: 'castle', castles: ['mino'] },
  ),
  quiz(
    '美濃囲いを組んだ形にゃ。居飛車と振り飛車のどちらかにゃ？',
    ['居飛車', '振り飛車'],
    1,
    '飛車を左の６八に振っているから、振り飛車にゃ。だから玉は右の２八に囲うにゃ。',
    castleDiagram(MINO, RIGHT, false),
    { kind: 'senkei' },
  ),
  castlePieceQuiz(
    '美濃囲いで、銀がいるマスはどこかにゃ？',
    MINO,
    RIGHT,
    'gin',
    [
      ['4i', '４九'],
      ['5h', '５八'],
      ['3h', '３八'],
    ],
    2,
    '３八にゃ。玉のすぐ左上で、玉を守っているにゃ。',
  ),
]

export const funeShape: FactStep[] = [
  slide(
    '舟囲い',
    '居飛車でよく使うのが「舟囲い」にゃ。玉を７八に寄せて、６九と５八の金で守る形にゃ。',
    castleDiagram(FUNE, LEFT),
    { kind: 'castle', castles: ['fune'] },
  ),
  castlePieceQuiz(
    '舟囲いで、玉がいるマスはどこかにゃ？',
    FUNE,
    LEFT,
    'ou',
    [
      ['6h', '６八'],
      ['7h', '７八'],
      ['5i', '５九'],
    ],
    1,
    '７八にゃ。飛車のいる右とは反対の、左のほうへ寄せるにゃ。',
  ),
  castleQuiz(
    FUNE,
    LEFT,
    ['mino', 'anaguma', 'fune'],
    2,
    '舟囲いにゃ。７八の玉を、６九と５八の金が守っているにゃ。',
  ),
]

export const funeGood: FactStep[] = [
  talk(
    '舟囲いのよいところ',
    '舟囲いは少ない手数で組めるので、早く攻めたいときに向いているにゃ。でも玉の上が薄くて、上からの攻めに弱いにゃ。',
  ),
  quiz(
    '舟囲いが向いているのは、どんなときかにゃ？',
    ['早く攻めたいとき', 'じっくり組みたいとき', '飛車を振るとき'],
    0,
    '早く攻めたいときにゃ。手数が少ないから、すぐ攻めに移れるにゃ。',
  ),
  quiz(
    '舟囲いの弱いところはどれかにゃ？',
    ['上からの攻め', '組むのに手数がかかる', '玉と飛車が近い'],
    0,
    '上からの攻めにゃ。玉の上（７七や８七のあたり）を守る駒が少ないにゃ。',
  ),
]

export const castleCompare: FactStep[] = [
  points(
    '美濃囲いと舟囲い',
    '入門では、この2つを使えればじゅうぶんにゃ。飛車の位置で選ぶにゃ。',
    '振り飛車は美濃、居飛車は舟',
    [
      { icon: 'shield', title: '美濃囲い', text: '振り飛車で使う。少ない手数で組める' },
      { icon: 'bolt', title: '舟囲い', text: '居飛車で使う。早く組めて、すぐ攻められる' },
    ],
  ),
  quiz(
    '居飛車で、早く攻めたいときに使う囲いはどれかにゃ？',
    ['美濃囲い', '舟囲い'],
    1,
    '舟囲いにゃ。玉を左へ寄せて、少ない手数で組めるにゃ。',
  ),
  castleQuiz(
    MINO,
    RIGHT,
    ['mino', 'fune'],
    0,
    '美濃囲いにゃ。振り飛車で、玉を右へ寄せて組んだ形にゃ。',
    '振り飛車で組んだ、この囲いの名前はどれかにゃ？',
  ),
]

export const yaguraIntro: FactStep[] = [
  slide(
    '矢倉囲い（紹介）',
    '居飛車どうしでよく使う「矢倉囲い」にゃ。金銀3枚で玉の上を守るので、上からの攻めに強いにゃ。組むのに手数がかかるにゃ。',
    castleDiagram(YAGURA, LEFT),
    { kind: 'castle', castles: ['yagura'] },
  ),
  castleQuiz(
    YAGURA,
    LEFT,
    ['yagura', 'fune', 'mino'],
    0,
    '矢倉囲いにゃ。８八の玉の上を、７八の金・７七の銀・６七の金が守っているにゃ。',
  ),
  quiz(
    '矢倉囲いが強いのは、どこからの攻めかにゃ？',
    ['上（正面）からの攻め', '横からの攻め', 'どこからも強くない'],
    0,
    '上（正面）からの攻めにゃ。金銀3枚が玉の上をかためているにゃ。',
  ),
]

export const anagumaIntro: FactStep[] = [
  slide(
    '穴熊囲い（紹介）',
    '玉を隅にもぐらせる「穴熊囲い」にゃ。とても固いけれど、組むのに手数がかかるにゃ。今は名前と形だけ覚えておくにゃ。',
    castleDiagram(ANAGUMA, LEFT),
    { kind: 'castle', castles: ['anaguma'] },
  ),
  castleQuiz(
    ANAGUMA,
    LEFT,
    ['fune', 'yagura', 'anaguma'],
    2,
    '穴熊囲いにゃ。玉がいちばん隅の９九にもぐって、銀と金でふたをしているにゃ。',
  ),
  castlePieceQuiz(
    '穴熊囲いで、玉がいるマスはどこかにゃ？',
    ANAGUMA,
    LEFT,
    'ou',
    [
      ['9i', '９九'],
      ['7h', '７八'],
      ['8h', '８八'],
    ],
    0,
    '９九にゃ。盤のいちばん隅だから、王手がかかりにくいにゃ。',
  ),
]

export const castleFarewell: FactStep[] = [
  wrap(
    '囲いのまとめ',
    'まずは美濃囲いと舟囲いを使えるようになるにゃ。矢倉と穴熊は、もっと強くなってから学ぶにゃ。',
  ),
]

// =============================================================================
// ユニット3: 棒銀
// =============================================================================

export const boginIntro: FactStep[] = [
  lineSlide(
    '棒銀のねらい',
    '「棒銀」は、攻めの駒の銀を棒のようにまっすぐ進めて、飛車といっしょに２筋を破る作戦にゃ。守りのうすい所をねらって、最後は飛車を成りこむにゃ。',
    B5,
    { strong: ['2f'], soft: ['2h', '2e'], range: BOGIN_RANGE },
  ),
  quiz(
    '棒銀で、飛車といっしょに進めて攻める駒はどれかにゃ？',
    ['銀', '金', '玉'],
    0,
    '銀にゃ。銀を飛車の前へ進めて、2枚で２筋を攻めるにゃ。',
  ),
  quiz(
    '棒銀の最後のねらいはどれかにゃ？',
    ['飛車を成りこむ', '玉を囲う', '角を交換する'],
    0,
    '飛車を成りこむことにゃ。攻めのゴールにゃ。龍ができれば、相手の陣地で大あばれできるにゃ。',
  ),
  lineQuiz(
    'はじめの形にゃ。光ったマス（２三）を守っている相手の駒は、何枚かにゃ？',
    B2,
    ['0枚', '1枚', '2枚'],
    0,
    '1枚もないにゃ。うすい所をねらうにゃ。だから棒銀は２筋から攻めるにゃ。',
    { kind: 'attackers', square: '2c', side: 'gote', counts: [0, 1, 2] },
    { strong: ['2c'], range: BOGIN_RANGE },
  ),
]

export const boginPawn: FactStep[] = [
  lineSlide(
    'まず飛車先の歩',
    '棒銀は、まず「２六歩」「２五歩」と、飛車先の歩を伸ばすにゃ。歩が進んだあとの道を、銀が通っていくにゃ。この歩が、あとで突破口を作るにゃ。',
    B1,
    { next: '2f2e', range: BOGIN_RANGE },
  ),
  choiceQuiz(
    '棒銀の始まりにゃ。最初に指す手はどれかにゃ？',
    [],
    [
      ['7g7f', '７六歩'],
      ['2g2f', '２六歩'],
      ['5g5f', '５六歩'],
    ],
    1,
    '２六歩にゃ。棒銀は、飛車先の歩を伸ばすところから始まるにゃ。',
    'bogin',
    { range: BOGIN_RANGE },
  ),
  choiceQuiz(
    '相手が８四歩と突いたにゃ。棒銀の次の手はどれかにゃ？',
    B1,
    [
      ['3i3h', '３八銀'],
      ['2f2e', '２五歩'],
      ['7g7f', '７六歩'],
    ],
    1,
    '２五歩にゃ。歩を先に伸ばしておくと、あとから銀が進む道ができるにゃ。',
    'bogin',
    { range: BOGIN_RANGE },
  ),
]

export const boginSilver: FactStep[] = [
  lineSlide(
    '銀の通り道',
    '銀は「３八銀」「２七銀」「２六銀」と、飛車の前へ進めるにゃ。淡く光ったマスが、銀の通り道にゃ。銀を足して、攻めの数を増やすにゃ。',
    B2,
    { next: '3i3h', soft: ['2g', '2f'], range: BOGIN_RANGE },
  ),
  choiceQuiz(
    '銀が３八に上がったにゃ。棒銀の次の手はどれかにゃ？',
    B3,
    [
      ['7g7f', '７六歩'],
      ['3h2g', '２七銀'],
      ['4i5h', '５八金'],
    ],
    1,
    '２七銀にゃ。右斜め前に上がって、飛車の前に出ていくにゃ。',
    'bogin',
    { range: BOGIN_RANGE },
  ),
  choiceQuiz(
    '銀が２七に来たにゃ。棒銀の次の手はどれかにゃ？',
    B4,
    [
      ['2g3f', '３六銀'],
      ['1g1f', '１六歩'],
      ['2g2f', '２六銀'],
    ],
    2,
    '２六銀にゃ。まっすぐ前に進んで、歩のすぐうしろまで行くにゃ。',
    'bogin',
    { range: BOGIN_RANGE },
  ),
]

export const boginCount: FactStep[] = [
  lineSlide(
    '攻めの数を足す',
    '「１五銀」と端へ出ると、銀が２四のマスにも利くにゃ。２四をねらう駒が増えて、相手の守りより多くなるにゃ。数の攻めにゃ。',
    B5,
    { next: '2f1e', range: BOGIN_RANGE },
  ),
  lineQuiz(
    '光ったマス（２四）に、いま直接利いている自分の駒は、何枚かにゃ？',
    B6,
    ['1枚', '2枚', '3枚'],
    1,
    '直接利いているのは２五の歩と１五の銀の2枚にゃ。２八の飛車も歩のうしろにいて、取り合うと加わるから、攻めは3枚と数えるにゃ。',
    { kind: 'attackers', square: '2d', side: 'sente', counts: [1, 2, 3] },
    { strong: ['2d'], range: BOGIN_RANGE },
  ),
  lineQuiz(
    '光ったマス（２四）を守っている相手の駒は、何枚かにゃ？',
    B6,
    ['1枚', '2枚', '3枚'],
    0,
    '２三の歩の1枚にゃ。攻める駒が3枚（歩・銀・うしろの飛車）で、守る駒が1枚。攻めの数が多いと突破できるにゃ。',
    { kind: 'attackers', square: '2d', side: 'gote', counts: [1, 2, 3] },
    { strong: ['2d'], range: BOGIN_RANGE },
  ),
]

export const boginBreak: FactStep[] = [
  lineSlide(
    '歩をぶつける',
    '歩で突破口を作るにゃ。準備ができたら「２四歩」と歩をぶつけるにゃ。相手が歩で取ったら、銀で取り返して、銀が２四まで進めるにゃ。',
    B6,
    { next: '2e2d', range: BOGIN_RANGE },
  ),
  choiceQuiz(
    '２四歩を、相手が歩で取ったにゃ。棒銀の次の手はどれかにゃ？',
    B7,
    [
      ['1e2d', '同銀'],
      ['2h2d', '同飛'],
      ['1e1d', '１四銀'],
    ],
    0,
    '同銀にゃ。飛車で取ると、歩を打たれて追い返されやすいにゃ。銀で取って、攻めを続けるにゃ。',
    'bogin',
    { range: BOGIN_RANGE },
  ),
  quiz(
    '２四歩、同歩、同銀と進んだにゃ。駒の損得はどうなったかにゃ？',
    ['得をした', '損をした', '損得なし'],
    2,
    '歩を1枚取られて、歩を1枚取り返したにゃ。損得なしで、銀が２四まで進めたにゃ。',
    undefined,
    { kind: 'trade', gave: ['fu'], got: ['fu'] },
  ),
]

export const boginSacrifice: FactStep[] = [
  lineSlide(
    '銀を捨てて突破',
    '相手が「２三歩」と守ったら、「同銀成」と銀を捨てて突っこむにゃ。金で取られても、飛車で取り返して成れるにゃ。数の攻めで突破にゃ。',
    B8,
    { next: '2d2c+', range: BOGIN_RANGE },
  ),
  choiceQuiz(
    '相手が金で取ったにゃ。棒銀の次の手はどれかにゃ？',
    B9,
    [
      ['9g9f', '９六歩'],
      ['2h2d', '２四飛'],
      ['2h2c+', '同飛成'],
    ],
    2,
    '同飛成にゃ。金を取って、飛車が龍に成れるにゃ。',
    'bogin',
    { range: BOGIN_RANGE },
  ),
  quiz(
    '２四歩から龍ができるまでに、歩と銀を取られ、歩2枚と金を取ったにゃ。駒の損得はどうなったかにゃ？',
    ['得をした', '損をした', '損得なし'],
    0,
    '取られたのは歩1点と銀5点、取ったのは歩2点と金6点で、2点の得にゃ。そのうえ龍もできたにゃ。',
    undefined,
    { kind: 'trade', gave: ['fu', 'gin'], got: ['fu', 'fu', 'kin'] },
  ),
]

export const boginRyu: FactStep[] = [
  lineSlide(
    '龍ができた',
    '飛車が成って龍になったにゃ。龍は飛車の動きに、斜めに1マスずつ動けるのが加わった、とても強い駒にゃ。攻めのゴールにとどいたにゃ。',
    B10,
    { strong: ['2c'], range: BOGIN_RANGE },
  ),
  lineQuiz(
    '光った龍は、いま何マス動けるかにゃ？',
    B10,
    ['5マス', '8マス', '12マス'],
    2,
    'たて横に遠くまでと、斜めに1マスずつ。相手の駒も取れるので、12マス動けるにゃ。大あばれできるにゃ。',
    { kind: 'reach-count', from: '2c', counts: [5, 8, 12] },
    { strong: ['2c'], range: BOGIN_RANGE },
  ),
  quiz(
    '棒銀で、最後に成りこんだ駒はどれかにゃ？',
    ['飛車', '銀', '角'],
    0,
    '飛車にゃ。銀は捨てて、飛車が龍になって成りこんだにゃ。',
  ),
]

export const boginMistakes: FactStep[] = [
  points(
    '棒銀でよくある失敗',
    '玉を囲ってから攻めるにゃ。攻める前に、この3つを思い出すにゃ。',
    '攻めの数と、相手の利きを見る',
    [
      { icon: 'check', title: '攻めの数が足りない', text: '守りの駒より多くの駒で攻める' },
      { icon: 'bolt', title: '銀が立ち往生', text: '銀の行き先を、相手の歩にふさがれる' },
      {
        icon: 'shield',
        title: '角の利きを見落とす',
        text: '角道が開いていると、銀や飛車がねらわれる',
      },
    ],
  ),
  quiz(
    '棒銀で、歩をぶつける前にたしかめることはどれかにゃ？',
    ['攻めの数が足りているか', '持ち駒が何枚あるか', '飛車が何マス動けるか'],
    0,
    '攻めの数にゃ。数の攻めで、攻める駒が守る駒より多ければ、突破できるにゃ。',
  ),
  quiz(
    '棒銀でよくある失敗はどれかにゃ？',
    ['相手の角の利きを見落とす', '飛車先の歩を伸ばす', '銀を前に出す'],
    0,
    '角の利きの見落としにゃ。角道が開いていると、進めた銀や飛車を、遠くから角にねらわれるにゃ。',
  ),
  wrap(
    '相手も守ってくる',
    'ここで学んだのは、相手が３二金で守るだけの形にゃ。相手が銀も使って守ると、もっと工夫がいるにゃ。それはもっと強くなってから学ぶにゃ。',
  ),
]
