/**
 * コース「王手と詰み」（駒塾 入門 第2章）の座学（説明・クイズ）
 *
 * 文は駒猫のせりふ（語尾「〜にゃ」）。下書きなので、オーナーがあとで直す。
 * 盤の図は駒の置き場所だけを書き、光らせるマス（玉の逃げられるマス・合駒を打てるマス）は合法手で計算する。
 * 図や問いの「事実」（王手か・詰みか・かわし方・打ち歩詰め・棋譜）は fact に書き、
 * テスト（outeTsumi.test.ts）がアプリ側のルールで確かめ直す。
 * 第1章で習ったこと（駒の動き・取る・打つ・成る・反則）は使ってよい。手筋や囲いは使わない。
 */

import {
  type DiagramPiece,
  type FactStep,
  INITIAL_SFEN,
  marksDiagram,
  me,
  opp,
  points,
  quiz,
  range,
  rankSquares,
  sfenOf,
  slide,
  talk,
} from './komaRulesDiagram'
import { arrowDiagram, dropMove, dropsDiagram, escapesDiagram } from './outeTsumiDiagram'
import { openingSfen } from './outeTsumiPatterns'

/** 盤の上の方（相手の玉のまわり。筋1〜9・段1〜5） */
const TOP = range(1, 9, 1, 5)
/** 盤の下の方（自分の玉のまわり。筋1〜9・段5〜9） */
const BOTTOM = range(1, 9, 5, 9)

const MATED = ['詰んでいる', '詰んでいない']
const KINDS = ['逃げる', '取る', '合駒']

/** 図の局面で相手の玉が詰んでいるか、のクイズ */
function mateQuiz(pieces: DiagramPiece[], mated: boolean, explanation: string, r = TOP) {
  return quiz(
    'いま、相手の玉は詰んでいるかにゃ？',
    MATED,
    mated ? 0 : 1,
    explanation,
    { sfen: sfenOf(pieces), range: r },
    { kind: 'mate', mated },
  )
}

/** 「この王手は、どうやってかわせる？」のクイズ（できるかわし方は1つだけ） */
function kindsQuiz(
  pieces: DiagramPiece[],
  answer: 0 | 1 | 2,
  explanation: string,
  hand: Record<string, number> = {},
) {
  return quiz(
    '自分の玉が王手されているにゃ。どうやってかわせるかにゃ？',
    KINDS,
    answer,
    explanation,
    { sfen: sfenOf(pieces, hand), range: BOTTOM },
    { kind: 'evasion-kinds', kinds: ['nige', 'toru', 'aigoma'] },
  )
}

// =============================================================================
// ユニット1: 王手と3つのかわし方
// =============================================================================

const OUTE_HI = [opp('ou', '5a'), me('hi', '5e'), me('ou', '5i')]

export const outeLecture: FactStep[] = [
  slide(
    '王手をかける',
    '次の手で相手の玉を取れる、とねらう手が「王手」にゃ。光っている玉に、飛車がまっすぐ王手をかけているにゃ。',
    {
      sfen: sfenOf(OUTE_HI),
      highlights: [
        { square: '5a', tone: 'strong' },
        { square: '5e', tone: 'soft' },
      ],
      arrows: [{ from: '5e', to: '5a' }],
    },
    { kind: 'check', side: 'gote', inCheck: true },
  ),
]

export const outeAfter: FactStep[] = [
  talk(
    '王手されたら必ず防ぐ',
    '王手をされたら、ほかの手を指す前に必ず玉を守るにゃ。ほうっておくと「王手放置」の反則で負けだったにゃ。',
  ),
  quiz(
    'いま、相手の玉は王手されているかにゃ？',
    ['されている', 'されていない'],
    1,
    '角は斜めに利くけど、間に相手の歩がいるにゃ。角は駒を飛びこえられないから、王手ではないにゃ。',
    {
      sfen: sfenOf([opp('ou', '5a'), me('kaku', '9e'), opp('fu', '7c'), me('ou', '5i')]),
      range: TOP,
    },
    { kind: 'check', side: 'gote', inCheck: false },
  ),
  quiz(
    'いま、相手の玉は王手されているかにゃ？',
    ['されている', 'されていない'],
    0,
    '桂は2つ前の斜めへ跳ぶ駒にゃ。跳んだ先に玉がいるから、王手にゃ。',
    { sfen: sfenOf([opp('ou', '4a'), me('kei', '5c'), me('ou', '5i')]), range: TOP },
    { kind: 'check', side: 'gote', inCheck: true },
  ),
]

export const outeThreeWays: FactStep[] = [
  points('3つのかわし方', '次のレッスンから、1つずつ練習するにゃ。', '王手のかわし方は3つ', [
    { icon: 'bolt', title: '逃げる', text: '玉を、相手の駒が利いていないマスへ' },
    { icon: 'star', title: '取る', text: '王手をしている駒を取る' },
    { icon: 'shield', title: '合駒', text: '間に駒を置いて、利きを止める' },
  ]),
]

const NIGE = [me('ou', '5h'), opp('hi', '5c'), opp('ou', '5a')]

export const nigeLecture: FactStep[] = [
  slide(
    '玉が逃げる',
    '飛車に王手されているにゃ。光っているマスへ逃げれば大丈夫にゃ。まっすぐ下がっても、まだ飛車の利きの中にゃ。',
    escapesDiagram(NIGE, '5h', BOTTOM),
    { kind: 'escapes', from: '5h' },
  ),
]

export const nigeQuiz = quiz(
  '玉が逃げても、王手のままになるマスはどれかにゃ？',
  ['５九', '４八', '６九'],
  0,
  '５九は、飛車がまっすぐ利いている筋の上にゃ。逃げても王手のままだから、そこへは行けないにゃ。',
  marksDiagram(sfenOf(NIGE), { strong: ['5h'] }, BOTTOM),
  { kind: 'escape-choice', from: '5h', squares: ['5i', '4h', '6i'], legal: false },
)

export const nigeAfter: FactStep[] = [
  talk(
    '逃げる前に確かめる',
    '逃げる先に、ほかの相手の駒が利いていないか確かめるにゃ。利いているマスへ逃げると、玉が取られてしまうにゃ。',
  ),
]

const TORU = [me('ou', '5h'), opp('kin', '5g'), me('hi', '2g'), opp('ou', '5a')]

export const toruLecture: FactStep[] = [
  slide(
    '王手している駒を取る',
    '王手をしている金を、飛車で取ってしまえば王手はなくなるにゃ。取れば駒も増えて一石二鳥にゃ。',
    {
      sfen: sfenOf(TORU),
      range: BOTTOM,
      highlights: [
        { square: '5h', tone: 'strong' },
        { square: '5g', tone: 'soft' },
      ],
      arrows: [{ from: '2g', to: '5g' }],
    },
    { kind: 'evasion', move: '2g5g', how: 'toru' },
  ),
]

export const toruQuiz = quiz(
  '王手をしている角を取れるのは、どの駒かにゃ？',
  ['銀', '金', '香'],
  0,
  '銀は斜め前に動けるから、角を取れるにゃ。金は２六まで届かないし、香は前の金にじゃまされているにゃ。',
  {
    sfen: sfenOf([
      me('ou', '5i'),
      opp('kaku', '2f'),
      me('gin', '1g'),
      me('kin', '2h'),
      me('kyo', '2i'),
      opp('ou', '5a'),
    ]),
    range: BOTTOM,
  },
  { kind: 'legal-choice', moves: ['1g2f', '2h2f', '2i2f'] },
)

export const toruAfter: FactStep[] = [
  talk(
    '取れるなら取る',
    '王手をしている駒をタダで取れるなら、取るのがいちばんにゃ。でも、取った駒が取り返されないかも見るにゃ。',
  ),
]

const AIGOMA = [me('ou', '5i'), opp('hi', '5c'), opp('ou', '5a')]

export const aigomaLecture: FactStep[] = [
  slide(
    '合駒',
    '飛車と玉の間に駒を打てば、飛車の利きが止まるにゃ。これを「合駒」というにゃ。光っているマスに、持ち駒の金を打てるにゃ。',
    dropsDiagram(AIGOMA, { kin: 1 }, 'kin', ['5i'], range(1, 9, 3, 9)),
    { kind: 'block-drops', piece: 'kin' },
  ),
]

export const aigomaQuiz = quiz(
  '合駒で防げない王手はどれかにゃ？',
  ['桂の王手', '遠くからの飛車の王手', '遠くからの香の王手'],
  0,
  '桂は駒を飛びこえて王手するから、間に駒を置いても止まらないにゃ。飛車や香の遠くからの王手は、合駒で止められるにゃ。',
)

export const aigomaKei: FactStep[] = [
  slide(
    '桂の王手は逃げるか取る',
    '桂に王手されているにゃ。持ち駒の金があっても、間に打つマスがないにゃ。ここは玉が逃げるしかないにゃ。',
    {
      sfen: sfenOf([me('ou', '5i'), opp('kei', '4g'), me('kin', '6i'), opp('ou', '5a')], {
        kin: 1,
      }),
      range: BOTTOM,
      highlights: [
        { square: '5i', tone: 'strong' },
        { square: '4g', tone: 'soft' },
      ],
    },
    { kind: 'evasion-set', available: ['nige'] },
  ),
]

export const aigomaKindsQuiz = kindsQuiz(
  [
    me('ou', '5i'),
    me('gin', '4h'),
    me('gin', '6h'),
    me('kin', '4i'),
    me('kin', '6i'),
    opp('hi', '5b'),
    opp('ou', '5a'),
  ],
  2,
  'まわりは自分の駒でふさがっていて逃げられないし、飛車は遠くて取れないにゃ。間に金を打つか、銀や金を動かして合駒するにゃ。',
  { kin: 1 },
)

export const outeReview: FactStep[] = [
  points('かわし方のまとめ', '王手されたら、まずこの3つを思い出すにゃ。', 'かわし方を全部さがす', [
    { icon: 'star', title: '取れる？', text: '王手している駒を取れるか見る' },
    { icon: 'shield', title: '合駒できる？', text: '遠くからの王手なら間に駒を置く' },
    { icon: 'bolt', title: '逃げられる？', text: '利いていないマスへ玉を動かす' },
  ]),
  kindsQuiz(
    [me('ou', '1i'), opp('kin', '1h'), me('kin', '2i'), opp('ou', '5a')],
    1,
    '金がすぐ前で王手しているにゃ。２八も金が利いていて逃げられないし、すぐ前の王手は合駒できないにゃ。金を取るにゃ。',
  ),
]

export const outeReviewQuiz = kindsQuiz(
  [me('ou', '5i'), opp('kei', '4g'), opp('ou', '5a')],
  0,
  '桂の王手は合駒できないし、桂を取れる駒もいないにゃ。桂が利いていないマスへ、玉を逃がすにゃ。',
)

// =============================================================================
// ユニット2: 詰みとは・1手詰め
// =============================================================================

const ATAMA_MATE = [opp('ou', '5a'), me('kin', '5b'), me('fu', '5c')]

export const tsumiLecture: FactStep[] = [
  talk(
    '詰みとは',
    '王手をされて、どうやってもかわせない状態を「詰み」というにゃ。相手の玉を詰ませたら、こちらの勝ちにゃ！',
  ),
  slide(
    'これが詰み',
    '金が王手しているにゃ。玉はどこへ逃げても金に取られるし、金を取っても歩に取り返されるにゃ。だから詰みにゃ。',
    marksDiagram(sfenOf(ATAMA_MATE), { strong: ['5a'], soft: ['5b'] }, TOP),
    { kind: 'mate', mated: true },
  ),
  points('詰みの確かめ方', '3つとも「できない」なら、詰みにゃ。', 'かわし方が1つもない', [
    { icon: 'bolt', title: '逃げられない', text: '玉の行ける所が全部ふさがっている' },
    { icon: 'star', title: '取れない', text: '王手の駒を取れない（取ると取られる）' },
    { icon: 'shield', title: '合駒できない', text: '間に駒を置いて防げない' },
  ]),
  mateQuiz(
    [opp('ou', '5a'), me('kin', '5b'), me('ou', '5i')],
    false,
    '金が王手しているけど、金をささえる駒がいないにゃ。玉が金を取ってしまえるから、詰んでいないにゃ。',
  ),
  mateQuiz(
    [opp('ou', '1a'), me('kin', '1b'), me('kyo', '1e')],
    true,
    '玉の逃げる所は金が全部押さえているし、金を取ると香に取られるにゃ。かわし方がないから詰みにゃ。',
  ),
]

export const tsumiAfter: FactStep[] = [
  talk(
    '王手と詰みのちがい',
    '王手は「玉をねらう手」、詰みは「どうやっても逃げられない状態」にゃ。王手をかけても、かわされたら詰みではないにゃ。',
  ),
]

export const atamaKinLecture: FactStep[] = [
  slide(
    '頭金',
    '玉のすぐ前（頭）に金を打つ詰み方を「頭金」というにゃ。歩がささえているから、玉は金を取れないにゃ。',
    marksDiagram(sfenOf([opp('ou', '5a'), me('fu', '5c')], { kin: 1 }), { strong: ['5b'] }, TOP),
    { kind: 'mate-move', move: dropMove('kin', '5b') },
  ),
]

export const atamaKinQuiz = quiz(
  '持ち駒の金をどこに打てば詰むかにゃ？',
  ['３二に打つ', '２二に打つ', '４二に打つ'],
  0,
  '３二に打つと、歩がささえているから玉は金を取れないにゃ。２二や４二に打つと、玉に金を取られてしまうにゃ。',
  { sfen: sfenOf([opp('ou', '3a'), me('fu', '3c')], { kin: 1 }), range: TOP },
  {
    kind: 'mate-choice',
    moves: [dropMove('kin', '3b'), dropMove('kin', '2b'), dropMove('kin', '4b')],
  },
)

export const atamaKinAfter: FactStep[] = [
  talk(
    '金にはささえが大事',
    '金を玉のすぐそばに打っても、ささえる駒がいないと玉に取られてしまうにゃ。打つ前に、ささえる駒がいるか見るにゃ。',
  ),
]

export const haraKinLecture: FactStep[] = [
  slide(
    '腹金',
    '玉の横（腹）に金を打つ詰み方を「腹金」というにゃ。銀が金をささえているし、玉の逃げ道もふさがっているにゃ。',
    marksDiagram(
      sfenOf(
        [opp('ou', '5a'), opp('kin', '5b'), opp('kei', '6a'), opp('fu', '6b'), me('gin', '3b')],
        { kin: 1 },
      ),
      { strong: ['4a'] },
      TOP,
    ),
    { kind: 'mate-move', move: dropMove('kin', '4a') },
  ),
]

export const shiriKinLecture: FactStep[] = [
  slide(
    '尻金',
    '玉のうしろ（尻）に金を打つ詰み方を「尻金」というにゃ。金は真後ろにも動けるから、玉に王手できるにゃ。',
    marksDiagram(
      sfenOf(
        [
          opp('ou', '5b'),
          opp('fu', '5c'),
          opp('kin', '4b'),
          opp('kin', '6b'),
          me('kei', '4c'),
          me('fu', '4d'),
          me('fu', '6d'),
        ],
        { kin: 1 },
      ),
      { strong: ['5a'] },
      TOP,
    ),
    { kind: 'mate-move', move: dropMove('kin', '5a') },
  ),
]

export const kinShapeQuiz = quiz(
  '玉の横に金を打つ詰み方を、何というかにゃ？',
  ['腹金', '頭金', '尻金'],
  0,
  '玉の横（腹）に打つのが腹金、すぐ前が頭金、うしろが尻金にゃ。',
)

export const ginLecture: FactStep[] = [
  slide(
    '銀で詰ます',
    '銀は前と斜めに動ける駒にゃ。玉の頭に銀を打つと、斜め前の逃げ道もふさげるにゃ。横は相手の歩がふさいでいるにゃ。',
    marksDiagram(
      sfenOf([opp('ou', '5a'), opp('fu', '4b'), opp('fu', '6b'), me('fu', '5c')], { gin: 1 }),
      { strong: ['5b'] },
      TOP,
    ),
    { kind: 'mate-move', move: dropMove('gin', '5b') },
  ),
]

export const ginQuiz = quiz(
  '持ち駒の銀をどこに打てば詰むかにゃ？',
  ['９二に打つ', '９三に打つ', '８三に打つ'],
  0,
  '９二に打つと、香がささえているから玉は銀を取れないにゃ。玉のまわりは相手の駒でふさがっているから、詰みにゃ。',
  {
    sfen: sfenOf([opp('ou', '9a'), opp('kei', '8a'), opp('fu', '8b'), me('kyo', '9e')], { gin: 1 }),
    range: range(5, 9, 1, 5),
  },
  {
    kind: 'mate-choice',
    moves: [dropMove('gin', '9b'), dropMove('gin', '9c'), dropMove('gin', '8c')],
  },
)

export const ginAfter: FactStep[] = [
  talk(
    '銀は横が苦手',
    '銀は横と真後ろに動けないにゃ。銀で詰ますときは、玉の横の逃げ道がふさがっているかを見るにゃ。',
  ),
]

export const tsumiTips: FactStep[] = [
  points(
    '詰みを見つけるコツ',
    '慣れてきたら、頭の中で1つずつ試すにゃ。',
    '王手を全部さがして試す',
    [
      { icon: 'check', title: '王手をさがす', text: '打つ手・動かす手で王手を全部さがす' },
      { icon: 'bolt', title: '逃げ道を見る', text: '玉の行ける所が残っていないか' },
      { icon: 'shield', title: 'ささえを見る', text: '王手の駒が取られないか' },
    ],
  ),
  quiz(
    '持ち駒の金をどこに打てば詰むかにゃ？',
    ['１二に打つ', '２二に打つ', '２三に打つ'],
    1,
    '１二に打つと、ささえる駒がいないから玉に取られるにゃ。２二なら桂がささえていて、玉の逃げ道もないから詰みにゃ。',
    {
      sfen: sfenOf([opp('ou', '1a'), opp('kei', '2a'), me('kei', '3d')], { kin: 1 }),
      range: range(1, 5, 1, 5),
    },
    {
      kind: 'mate-choice',
      moves: [dropMove('kin', '1b'), dropMove('kin', '2b'), dropMove('kin', '2c')],
    },
  ),
]

export const tsumiTipsAfter: FactStep[] = [
  talk(
    '次は練習にゃ',
    '頭金・腹金・尻金・銀の詰み方を覚えたにゃ。次の練習ユニットで、たくさん詰ませてみるにゃ！',
  ),
]

// =============================================================================
// ユニット4: 勝負の決まり方
// =============================================================================

const UCHIFU = [
  opp('ou', '5a'),
  opp('kei', '4a'),
  opp('kyo', '6a'),
  opp('fu', '4b'),
  opp('fu', '6b'),
  me('gin', '4c'),
]

export const uchifuLecture: FactStep[] = [
  slide(
    '打ち歩詰め',
    '持ち駒の歩を打って、相手の玉を詰ませるのは反則にゃ。これを「打ち歩詰め」というにゃ。光っているマスに歩は打てないにゃ。',
    marksDiagram(sfenOf(UCHIFU, { fu: 1 }), { strong: ['5b'] }, TOP),
    { kind: 'uchifuzume', to: '5b' },
  ),
  talk(
    '詰みを知ったから分かる反則',
    '歩を打って王手するだけなら大丈夫にゃ。打った歩で詰んでしまうときだけ、反則になるにゃ。',
  ),
  quiz(
    '持ち駒の歩を５二に打てるかにゃ？',
    ['打てない（打ち歩詰め）', '打てる'],
    0,
    '５二に歩を打つと、玉はどこへも逃げられず、歩も銀にささえられて取れないにゃ。詰んでしまうから打ち歩詰めにゃ。',
    { sfen: sfenOf(UCHIFU, { fu: 1 }), range: TOP },
    { kind: 'uchifuzume', to: '5b' },
  ),
]

export const tsukiFuLecture: FactStep[] = [
  slide(
    '突いた歩なら大丈夫',
    '盤の上の歩を前に進めて詰ませるのは反則ではないにゃ。だめなのは、持ち駒の歩を「打って」詰ませるときだけにゃ。',
    arrowDiagram(sfenOf([...UCHIFU, me('fu', '5c')]), '5c', '5b', TOP),
    { kind: 'mate-move', move: '5c5b' },
  ),
]

export const sennichite: FactStep[] = [
  talk(
    '千日手',
    'おたがいに同じ手をくり返して、同じ局面が4回出てきたら「千日手」にゃ。勝ち負けなしで、指し直しになるにゃ。',
  ),
  points(
    '千日手のきまり',
    'ほとんどの千日手は引き分けにゃ。でも1つだけ注意にゃ。',
    '同じ局面が4回で千日手',
    [
      { icon: 'clock', title: '指し直し', text: '先手と後手を入れかえて、もう一局' },
      { icon: 'check', title: '連続王手はダメ', text: '王手をかけ続けた千日手は反則負け' },
    ],
  ),
  quiz(
    '同じ局面が何回出てきたら千日手かにゃ？',
    ['4回', '2回', '10回'],
    0,
    '同じ局面が4回出てきたら千日手にゃ。',
  ),
  talk(
    '連続王手の千日手',
    '王手をずっとかけ続けて千日手になったら、王手をかけていた方の反則負けにゃ。王手は詰ませるためにかけるにゃ。',
  ),
  quiz(
    '王手をかけ続けて千日手になったら、どうなるかにゃ？',
    ['王手をかけた方の負け', '引き分けで指し直し', '王手をかけた方の勝ち'],
    0,
    '連続王手の千日手は反則で、王手をかけ続けた方の負けにゃ。ふつうの千日手は指し直しにゃ。',
  ),
]

export const jishogi: FactStep[] = [
  talk(
    '入玉',
    '玉が相手の陣地（相手から見て手前の3段）まで入ることを「入玉」というにゃ。入玉した玉は、とても詰ましにくいにゃ。',
  ),
  slide(
    '相手の陣地',
    '光っている上の3段が、相手の陣地にゃ。自分の玉がここまで入ると入玉にゃ。',
    marksDiagram(sfenOf([me('ou', '5c'), opp('ou', '5i')]), {
      strong: ['5c'],
      soft: [...rankSquares(1), ...rankSquares(2), ...rankSquares(3)].filter((s) => s !== '5c'),
    }),
  ),
  talk(
    '持将棋',
    'おたがいの玉が入玉して、どちらも詰ませられなくなると「持将棋」になることがあるにゃ。いまは名前だけ覚えておけば大丈夫にゃ。',
  ),
  quiz(
    '玉が相手の陣地まで入ることを、何というかにゃ？',
    ['入玉', '成る', '持将棋'],
    0,
    '玉が相手の陣地に入るのが入玉にゃ。玉は成れないにゃ。',
  ),
  quiz(
    '持将棋になると、どうなることがあるかにゃ？',
    ['引き分けになる', '先手の勝ちになる', '反則負けになる'],
    0,
    '持将棋は、勝ち負けがつかずに引き分けになることがあるにゃ。くわしいきまりは、もっと先で習うにゃ。',
  ),
]

export const touryo: FactStep[] = [
  talk(
    '投了',
    'もう勝てないと思ったら、詰まされる前に自分から負けを認めてもいいにゃ。これを「投了」というにゃ。',
  ),
  points('勝負のつき方', '一局は、だいたいこの3つのどれかで終わるにゃ。', '勝ち負けが決まるとき', [
    { icon: 'star', title: '詰み', text: '玉が詰んだら負け' },
    { icon: 'check', title: '投了', text: '負けを認めたら負け' },
    { icon: 'shield', title: '反則', text: '反則をしたら負け' },
  ]),
  talk(
    '「負けました」',
    '投了するときは「負けました」と言って、軽く頭を下げるにゃ。最後は2人で「ありがとうございました」にゃ。',
  ),
  quiz(
    '投了するときに言う言葉はどれかにゃ？',
    ['負けました', '勝ちました', 'もう一回'],
    0,
    '投了するときは「負けました」と言うにゃ。はっきり言えたら、それも立派な将棋の作法にゃ。',
  ),
  quiz(
    '勝ち負けがつかない終わり方はどれかにゃ？',
    ['千日手', '詰み', '投了'],
    0,
    'ふつうの千日手は、勝ち負けなしで指し直しにゃ。詰みと投了は、勝ち負けが決まるにゃ。',
  ),
]

export const rulesReview: FactStep[] = [
  quiz(
    '反則になるのはどれかにゃ？',
    ['持ち駒の歩を打って詰ます', '盤の上の歩を進めて詰ます', '持ち駒の金を打って詰ます'],
    0,
    '持ち駒の歩を打って詰ますのが打ち歩詰めの反則にゃ。盤の上の歩を進めたり、金を打ったりして詰ますのは大丈夫にゃ。',
  ),
  quiz(
    '持ち駒の歩を１二に打てるかにゃ？',
    ['打てない（打ち歩詰め）', '打てる'],
    0,
    '１二に歩を打つと、玉は逃げられず、歩も桂にささえられて取れないにゃ。詰んでしまうから打てないにゃ。',
    {
      sfen: sfenOf([opp('ou', '1a'), opp('kei', '2a'), opp('fu', '2b'), me('kei', '2d')], {
        fu: 1,
      }),
      range: range(1, 5, 1, 5),
    },
    { kind: 'uchifuzume', to: '1b' },
  ),
]

export const rulesReviewAfter: FactStep[] = [
  quiz(
    '連続王手の千日手になったら、どうなるかにゃ？',
    ['王手をかけた方の負け', '引き分けで指し直し', '王手をかけられた方の負け'],
    0,
    '王手をかけ続けた方の反則負けにゃ。',
  ),
  talk(
    '勝負の決まり方はばっちり',
    '詰み・投了・反則で勝ち負けが決まって、千日手は指し直しにゃ。いよいよ、一局指してみる準備ができたにゃ！',
  ),
]

// =============================================================================
// ユニット5: はじめての一局
// =============================================================================

export const flow: FactStep[] = [
  points('対局の流れ', '最初は、この順番で始めるにゃ。', '一局はこうして始まる', [
    { icon: 'check', title: '並べる', text: '自分の駒をはじめの形に並べる' },
    { icon: 'clock', title: '先手・後手', text: '振り駒などで、どちらが先か決める' },
    { icon: 'star', title: 'あいさつ', text: '「お願いします」で始める' },
  ]),
  slide('はじめの形', '駒をこの形に並べたら、準備ができたにゃ。下が自分、上が相手の駒にゃ。', {
    sfen: INITIAL_SFEN,
  }),
  talk(
    '振り駒',
    '先手と後手は「振り駒」で決めることが多いにゃ。歩を5枚投げて、表の歩が多いか裏のと金が多いかで決めるにゃ。',
  ),
  talk(
    '「お願いします」',
    '始める前に、相手と「お願いします」とあいさつするにゃ。それから先手が1手目を指して、交互に指していくにゃ。',
  ),
  quiz(
    '対局を始めるときのあいさつはどれかにゃ？',
    ['お願いします', 'いただきます', '負けました'],
    0,
    '始めるときは「お願いします」、終わったら「ありがとうございました」にゃ。',
  ),
  quiz(
    '最初の1手を指すのはどちらかにゃ？',
    ['先手', '後手', 'どちらでもよい'],
    0,
    '1手目は先手が指して、そのあと後手・先手…と交互に指すにゃ。',
  ),
]

export const kifuLecture: FactStep[] = [
  talk(
    '棋譜',
    '指した手を記録したものを「棋譜」というにゃ。棋譜が読めると、本や動画の将棋も並べられるようになるにゃ。',
  ),
  slide(
    '「７六歩」',
    '棋譜は「マスの名前＋駒の名前」で書くにゃ。矢印の手は、７六のマスに歩を動かすから「７六歩」にゃ。',
    arrowDiagram(INITIAL_SFEN, '7g', '7f'),
    { kind: 'kifu', from: '7g', to: '7f' },
  ),
  points('▲と△', '棋譜を読むときは、まずこの2つを見るにゃ。', '先手は▲、後手は△', [
    { icon: 'check', title: '▲７六歩', text: '先手が７六に歩を動かした' },
    { icon: 'check', title: '△３四歩', text: '後手が３四に歩を動かした' },
  ]),
  quiz(
    '矢印の手を、棋譜で書くとどれかにゃ？',
    ['２六歩', '２七歩', '８六歩', '２六飛'],
    0,
    '２六のマスに歩を動かしているから「２六歩」にゃ。動いた先のマスを書くにゃ。',
    arrowDiagram(INITIAL_SFEN, '2g', '2f'),
    { kind: 'kifu', from: '2g', to: '2f' },
  ),
  quiz(
    '矢印の手を、棋譜で書くとどれかにゃ？',
    ['４八銀', '３八銀', '４八金', '６八銀'],
    0,
    '銀を４八のマスへ動かしているから「４八銀」にゃ。',
    arrowDiagram(INITIAL_SFEN, '3i', '4h'),
    { kind: 'kifu', from: '3i', to: '4h' },
  ),
  talk(
    '「同」と「打」',
    '直前に動いた駒を同じマスで取るときは「同歩」のように「同」と書くにゃ。持ち駒を打つときは「５五角打」のように書くにゃ。',
  ),
]

export const kifuPlayLecture: FactStep[] = [
  talk(
    '棋譜どおりに指す',
    '棋譜を見て、盤の駒を動かしてみるにゃ。数字が筋、漢数字が段、最後が駒の名前だったにゃ。',
  ),
]

export const kifuPlayQuiz = quiz(
  '矢印の手を、棋譜で書くとどれかにゃ？',
  ['７七歩', '７七角', '８八角', '７七銀'],
  1,
  '角を７七のマスへ動かしているから「７七角」にゃ。動かした駒の名前を最後に書くにゃ。',
  arrowDiagram(openingSfen(1), '8h', '7g'),
  { kind: 'kifu', from: '8h', to: '7g' },
)

export const manners: FactStep[] = [
  points('対局の心得', '気持ちよく指せるように、この3つを守るにゃ。', '最後まで楽しく指す', [
    { icon: 'clock', title: '待ったはしない', text: '指した手は取り消さない' },
    { icon: 'shield', title: '反則に気をつける', text: '二歩・王手放置・打ち歩詰めなど' },
    { icon: 'star', title: 'あいさつ', text: '「お願いします」から「ありがとうございました」まで' },
  ]),
  talk(
    '待った',
    '一度指した手を取り消してやり直すことを「待った」というにゃ。対局では、待ったはしないのがきまりにゃ。',
  ),
  talk(
    '駒落ち',
    '強い人が自分の駒を何枚か減らして指すことを「駒落ち」というにゃ。強さがちがっても、いい勝負ができるにゃ。',
  ),
  quiz(
    '対局で、指した手を取り消してやり直すことを何というかにゃ？',
    ['待った', '投了', '千日手'],
    0,
    '取り消すことを「待った」というにゃ。対局では待ったはしないにゃ。',
  ),
  quiz(
    '「駒落ち」はどれかにゃ？',
    ['強い人が駒を減らして指す', '駒を盤から落としたら負け', '取った駒を相手に返す'],
    0,
    '駒落ちは、強い人が駒を減らして指すハンデにゃ。',
  ),
]

export const firstGame: FactStep[] = [
  talk(
    '一局指す準備ができたにゃ',
    '駒の動き、反則、王手のかわし方、詰ませ方、勝負のつき方まで覚えたにゃ。もう一局指せるにゃ！',
  ),
  points('対局で気をつけること', 'これだけ覚えておけば大丈夫にゃ。', '王手と詰みを見のがさない', [
    { icon: 'shield', title: '王手されたら', text: '逃げる・取る・合駒でかわす' },
    { icon: 'star', title: '詰みをねらう', text: '頭金など、覚えた形をさがす' },
    { icon: 'check', title: '反則しない', text: '二歩・王手放置・打ち歩詰め' },
  ]),
  quiz(
    '王手をされたら、どうするかにゃ？',
    ['逃げる・取る・合駒でかわす', 'ほうっておく', 'すぐ投了する'],
    0,
    '王手はかならずかわすにゃ。ほうっておくと王手放置の反則にゃ。',
  ),
  quiz(
    'どうなったら勝ちかにゃ？',
    ['相手の玉を詰ませたとき', '相手の駒をたくさん取ったとき', '千日手になったとき'],
    0,
    '相手の玉を詰ませたら勝ちにゃ。相手が投了したときも勝ちにゃ。',
  ),
  talk(
    '駒猫と対局してみよう',
    'さあ、駒猫と対局してみるにゃ！負けても大丈夫にゃ。「お願いします」で始めて、最後は「ありがとうございました」にゃ。',
  ),
]
