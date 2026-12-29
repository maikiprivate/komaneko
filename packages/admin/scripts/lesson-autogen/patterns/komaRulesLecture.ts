/**
 * コース「駒とルール」（駒塾 入門 第1章）の座学（説明・クイズ）
 *
 * 文は駒猫のせりふ（語尾「〜にゃ」）。下書きなので、オーナーがあとで直す。
 * 盤の図の駒の動ける先・マスの名前・打てるマスなどは komaRulesDiagram.ts で計算し、
 * テストがアプリ側のルールで確かめ直す（fact）。
 * 将棋の内容は一般に知られているルールだけを書く。打ち歩詰めは第2章で教えるので、ここでは書かない。
 */

import type { PieceType } from '../../../src/lib/shogi/types'
import {
  EMPTY_SFEN,
  type FactStep,
  INITIAL_SFEN,
  fileSquares,
  marksDiagram,
  me,
  movesDiagram,
  opp,
  points,
  quiz,
  range,
  rankSquares,
  reachAlone,
  sfenOf,
  slide,
  squareLabel,
  talk,
} from './komaRulesDiagram'
import { PIECE_LABEL } from './rule'

// =============================================================================
// 部品
// =============================================================================

/** 盤のまん中のあたり（筋7〜3・段3〜7） */
const CENTER = range(3, 7, 3, 7)

/** 駒1つの動ける先を光らせた説明 */
function pieceSlide(type: PieceType, square: string, title: string, body: string, r = CENTER) {
  return slide(title, body, movesDiagram([me(type, square)], [square], r), {
    kind: 'reach',
    from: [square],
  })
}

/**
 * 「光ったマスに動ける駒はどれ？」のクイズ。何もない盤の at を濃く、答えの駒の動ける先を淡く光らせる。
 * ほかの選択肢の駒は、動ける先がちがうこと（作るときに確かめる。テストでも確かめる）
 */
function whichPieceQuiz(
  answer: PieceType,
  others: PieceType[],
  at: string,
  explanation: string,
  r = CENTER,
  /** 正解の選択肢の位置 */
  answerIndex = 0,
): FactStep {
  const pieces = [...others]
  pieces.splice(answerIndex, 0, answer)
  const key = (t: PieceType) => [...reachAlone(t, at)].sort().join(',')
  for (const t of others) {
    if (key(t) === key(answer)) throw new Error(`${t} と ${answer} の動ける先が同じ`)
  }
  return quiz(
    '光っているマスに動ける駒はどれかにゃ？',
    pieces.map((t) => PIECE_LABEL[t]),
    answerIndex,
    explanation,
    marksDiagram(EMPTY_SFEN, { strong: [at], soft: reachAlone(answer, at) }, r),
    { kind: 'which-piece', at, pieces },
  )
}

/** 「光っているマスの名前は？」のクイズ（選択肢はマス） */
function squareNameQuiz(square: string, choices: string[], answerIndex: number): FactStep {
  const labels = choices.map(squareLabel)
  if (labels[answerIndex] !== squareLabel(square)) throw new Error(`答えが ${square} でない`)
  return quiz(
    '光っているマスの名前はどれかにゃ？',
    labels,
    answerIndex,
    `筋は右から数えて${square[0]}、段は上から数えて${squareLabel(square)[1]}だから「${squareLabel(square)}」にゃ。`,
    marksDiagram(EMPTY_SFEN, { strong: [square] }),
    { kind: 'square-name' },
  )
}

// =============================================================================
// ユニット1: 将棋ってどんなゲーム？・玉
// =============================================================================

export const whatIsShogi: FactStep[] = [
  talk(
    '将棋へようこそ',
    'ぼくは駒猫にゃ。これから一緒に将棋を覚えるにゃ。将棋は2人で、交互に駒を動かして戦うゲームにゃ。',
  ),
  points('勝ち負けの決まり', 'まずは、この3つを覚えておくにゃ。', '相手の玉を捕まえたら勝ち', [
    { icon: 'star', title: '目的', text: '相手の玉を逃げられなくする' },
    { icon: 'shield', title: '守り', text: '自分の玉も捕まらないように守る' },
    { icon: 'clock', title: '順番', text: '1手ずつ交互に指す' },
  ]),
  slide(
    'これが将棋の盤と駒',
    '縦9マス・横9マスの盤に、自分と相手が20枚ずつ駒を並べて始めるにゃ。下が自分、上が相手の駒にゃ。',
    { sfen: INITIAL_SFEN },
  ),
  points('駒は8種類', '1つずつ、動き方を覚えていくにゃ。', '駒ごとに動き方がちがう', [
    { icon: 'bolt', title: '前に進む駒', text: '歩・香・桂' },
    { icon: 'shield', title: '守りが得意な駒', text: '金・銀・玉' },
    { icon: 'star', title: '大駒', text: '飛車・角（遠くまで動ける）' },
  ]),
  talk(
    '取った駒は使える',
    '将棋では、取った相手の駒を、自分の駒として使えるにゃ。これが将棋のいちばんおもしろいところにゃ。',
  ),
  quiz(
    '将棋は、どうなったら勝ちかにゃ？',
    ['相手の玉を捕まえたとき', '相手の駒を全部取ったとき', '相手の陣地に入ったとき'],
    0,
    '相手の玉を逃げられなくしたら勝ちにゃ。駒を全部取らなくても、玉を捕まえれば勝ちにゃ。',
  ),
  quiz(
    'はじめに盤に並べる駒は、1人何枚かにゃ？',
    ['20枚', '16枚', '9枚'],
    0,
    '自分も相手も20枚ずつ、全部で40枚の駒を並べるにゃ。',
  ),
]

export const boardAndSquares: FactStep[] = [
  slide('盤は81マス', '将棋の盤は縦9マス・横9マス、全部で81マスにゃ。', { sfen: EMPTY_SFEN }),
  slide(
    '縦の列は「筋」',
    '縦の列を「筋」というにゃ。右はしが1筋、左へ2筋・3筋…と数えて、左はしが9筋にゃ。光っているのが1筋にゃ。',
    marksDiagram(EMPTY_SFEN, { soft: fileSquares(1) }),
  ),
  slide(
    '横の列は「段」',
    '横の列を「段」というにゃ。上が一段目、下へ二段目・三段目…と数えて、いちばん下が九段目にゃ。光っているのが一段目にゃ。',
    marksDiagram(EMPTY_SFEN, { soft: rankSquares(1) }),
  ),
  slide(
    'マスの名前',
    'マスは「筋の数字」と「段の漢数字」で呼ぶにゃ。光っているマスは7筋の六段目だから「７六」にゃ。',
    marksDiagram(EMPTY_SFEN, { strong: ['7f'] }),
    { kind: 'square-name' },
  ),
  squareNameQuiz('5e', ['5e', '5d', '4e', '6e'], 0),
  squareNameQuiz('3c', ['7c', '3c', '3g', '7g'], 1),
  squareNameQuiz('2h', ['8h', '2b', '8b', '2h'], 3),
]

export const setup: FactStep[] = [
  slide(
    'はじめの並べ方',
    '対局はこの形から始めるにゃ。自分の駒は下の3段に、相手の駒は上の3段に並べるにゃ。',
    { sfen: INITIAL_SFEN },
  ),
  slide(
    '玉はまん中',
    '玉は、いちばん下の段のまん中（５九）に置くにゃ。となりに金、その外へ銀・桂・香の順に並べるにゃ。',
    marksDiagram(
      INITIAL_SFEN,
      { strong: ['5i'], soft: ['4i', '6i', '3i', '7i', '2i', '8i', '1i', '9i'] },
      range(1, 9, 7, 9),
    ),
  ),
  slide(
    '飛車と角',
    '下から2段目には、飛車と角を置くにゃ。自分から見て右に飛車（２八）、左に角（８八）にゃ。',
    marksDiagram(INITIAL_SFEN, { strong: ['2h', '8h'] }, range(1, 9, 7, 9)),
  ),
  slide(
    '歩は横一列',
    'その上の段（七段目）に、歩を9枚、横一列に並べるにゃ。',
    marksDiagram(INITIAL_SFEN, { soft: rankSquares(7) }, range(1, 9, 7, 9)),
  ),
  slide(
    '相手の駒は逆さま',
    '相手の駒は、こちらに向けて逆さまに置くにゃ。駒の向きで、どちらの駒かを見分けるにゃ。',
    marksDiagram(INITIAL_SFEN, { strong: ['5a'] }, range(1, 9, 1, 3)),
  ),
  quiz(
    '自分の飛車を置くマスはどれかにゃ？',
    ['２八', '８八', '５九'],
    0,
    '飛車は、自分から見て右側の２八にゃ。８八は角、５九は玉の場所にゃ。',
    { sfen: INITIAL_SFEN, range: range(1, 9, 7, 9) },
    { kind: 'piece-at', piece: 'hi', squares: ['2h', '8h', '5i'] },
  ),
  quiz(
    '自分の玉を置くマスはどれかにゃ？',
    ['５一', '５九', '５七'],
    1,
    '自分の玉は、いちばん下の段のまん中、５九にゃ。５一は相手の玉の場所にゃ。',
    { sfen: INITIAL_SFEN },
    { kind: 'piece-at', piece: 'ou', squares: ['5a', '5i', '5g'] },
  ),
]

export const senteGote: FactStep[] = [
  talk(
    '先に指すのが先手',
    '先に指す人を「先手」、後から指す人を「後手」というにゃ。棋譜（指した手の記録）では、先手を▲、後手を△で書くにゃ。',
  ),
  points('指し方の決まり', 'これだけ守れば、もう対局できるにゃ。', '1手ずつ、交互に指す', [
    { icon: 'clock', title: '交互に指す', text: '先手→後手→先手…と1手ずつ' },
    { icon: 'check', title: '1手で1回', text: '1回に動かせる駒は1枚だけ' },
    { icon: 'shield', title: 'パスはない', text: '自分の番には必ず1手指す' },
  ]),
  slide(
    'はじめの1手',
    'たとえば先手が歩を1つ進めたら、次は後手の番にゃ。こうして交互に指していくにゃ。',
    { sfen: INITIAL_SFEN, arrows: [{ from: '7g', to: '7f' }] },
  ),
  talk(
    'このアプリでは',
    'レッスンでは、あなたはいつも下の先手側にゃ。上の相手の駒は、駒猫が動かすことがあるにゃ。',
  ),
  talk(
    'あいさつも大事',
    '対局の始めは「お願いします」、終わりは「ありがとうございました」とあいさつするにゃ。気持ちよく指すためのマナーにゃ。',
  ),
  quiz(
    '先に指すのはどちらかにゃ？',
    ['先手', '後手'],
    0,
    '先に指すのが先手、後から指すのが後手にゃ。',
  ),
  quiz(
    '自分の番に、何も動かさないで相手の番にできるかにゃ？',
    ['できない', 'できる'],
    0,
    '将棋にパスはないにゃ。自分の番には、必ず1手指すにゃ。',
  ),
]

export const ouMoves: FactStep[] = [
  pieceSlide(
    'ou',
    '5e',
    '玉の動き',
    '玉はまわりの8マスに、1マスずつ動けるにゃ。光っているのが、玉の行けるマスにゃ。',
  ),
]

export const ouMovesAfter: FactStep[] = [
  talk(
    '玉を取られたら負け',
    '玉が捕まって逃げられなくなると負けにゃ。だから玉は、いちばん大事に守る駒にゃ。',
  ),
  quiz(
    'すみにいる玉は、何マスに動けるかにゃ？',
    ['3マス', '5マス', '8マス'],
    0,
    'すみの玉は、盤の外へは行けないから、3マスにしか動けないにゃ。玉はまん中のほうが動けるマスが多いにゃ。',
    movesDiagram([me('ou', '9i')], ['9i'], range(6, 9, 6, 9)),
    { kind: 'reach-count', from: '9i', counts: [3, 5, 8] },
  ),
  quiz(
    '玉が1回で動けないのはどれかにゃ？',
    ['2マス先', 'すぐ右', 'すぐ斜め後ろ'],
    0,
    '玉は、どの向きにも1マスだけにゃ。2マス先へは、1回では行けないにゃ。',
  ),
  slide(
    '玉将と王将',
    '玉の駒には「玉将」と「王将」の2つがあるけど、動きはどちらも同じにゃ。駒塾では、どちらも「玉」と呼ぶにゃ。',
    { sfen: sfenOf([me('ou', '5i'), opp('ou', '5a')]) },
  ),
]

// =============================================================================
// ユニット2: 歩・香・桂
// =============================================================================

export const fuLecture: FactStep[] = [
  pieceSlide(
    'fu',
    '5f',
    '歩の動き',
    '歩は、まっすぐ前に1マスだけ進めるにゃ。後ろや横には動けないにゃ。いちばん数が多い駒にゃ。',
  ),
]

export const fuQuiz = quiz(
  '歩で取れるのはどちらの駒かにゃ？',
  ['まっすぐ前の駒', '斜め前の駒', 'どちらも取れる'],
  0,
  '歩は、まっすぐ前の駒だけ取れるにゃ。斜め前の駒は取れないにゃ。',
  movesDiagram([me('fu', '5f'), opp('kin', '5e'), opp('gin', '4e')], ['5f'], CENTER),
  { kind: 'reach', from: ['5f'] },
)

export const kyoLecture: FactStep[] = [
  slide(
    '香の動き',
    '香（香車）は、まっすぐ前に何マスでも進めるにゃ。でも、ほかの駒を飛びこえることはできないにゃ。',
    movesDiagram([me('kyo', '5h'), me('fu', '5c')], ['5h'], range(4, 6, 1, 9)),
    { kind: 'reach', from: ['5h'] },
  ),
]

export const kyoQuiz = quiz(
  '香は、後ろに下がれるかにゃ？',
  ['下がれない', '1マスだけ下がれる', '何マスでも下がれる'],
  0,
  '香は前にしか進めないにゃ。だから、進む前によく考えるにゃ。',
)

export const keiLecture: FactStep[] = [
  slide(
    '桂の動き',
    '桂（桂馬）は、2つ前の右か左に跳ぶにゃ。前に駒があっても、飛びこえられるにゃ。',
    movesDiagram([me('kei', '5g'), me('fu', '5f'), opp('fu', '5e')], ['5g'], range(3, 7, 4, 8)),
    { kind: 'reach', from: ['5g'] },
  ),
]

export const keiQuiz = whichPieceQuiz(
  'kei',
  ['fu', 'kyo'],
  '5e',
  '2つ前の右と左に跳べるのは桂にゃ。歩は前に1マス、香は前にまっすぐにゃ。',
)

export const forwardSummary: FactStep[] = [
  points('前に進む駒', '3つとも、後ろには下がれないにゃ。', '歩・香・桂は前にだけ進む', [
    { icon: 'check', title: '歩', text: 'まっすぐ前に1マス' },
    { icon: 'bolt', title: '香', text: 'まっすぐ前に何マスでも' },
    { icon: 'star', title: '桂', text: '2つ前の右か左に跳ぶ' },
  ]),
  whichPieceQuiz(
    'kyo',
    ['fu', 'kei'],
    '5g',
    'まっすぐ前に何マスでも進めるのは香にゃ。',
    range(4, 6, 1, 9),
    1,
  ),
]

export const forwardSummaryQuiz = whichPieceQuiz(
  'fu',
  ['kyo', 'kei'],
  '5e',
  '前に1マスだけ進めるのは歩にゃ。',
  CENTER,
  2,
)

// =============================================================================
// ユニット3: 金・銀
// =============================================================================

export const kinLecture: FactStep[] = [
  pieceSlide(
    'kin',
    '5e',
    '金の動き',
    '金（金将）は、前・斜め前・横・真後ろの6マスに動けるにゃ。斜め後ろには行けないにゃ。',
  ),
]

export const kinQuiz = quiz(
  '金が動けないのはどこかにゃ？',
  ['斜め後ろ', '真後ろ', '横'],
  0,
  '金は、斜め後ろにだけ行けないにゃ。玉のそばで守るのが得意な駒にゃ。',
  movesDiagram([me('kin', '5e')], ['5e'], CENTER),
  { kind: 'reach', from: ['5e'] },
)

export const ginLecture: FactStep[] = [
  pieceSlide(
    'gin',
    '5e',
    '銀の動き',
    '銀（銀将）は、前と斜め4つの5マスに動けるにゃ。横と真後ろには行けないにゃ。',
  ),
]

export const ginQuiz = whichPieceQuiz(
  'gin',
  ['kin', 'ou'],
  '5e',
  '前と斜め4つに動けるのは銀にゃ。金は斜め後ろに行けず、玉はまわり全部に行けるにゃ。',
  CENTER,
  1,
)

export const kinGinLecture: FactStep[] = [
  slide(
    '金と銀をくらべる',
    '左が金、右が銀にゃ。金は横と真後ろ、銀は斜め後ろに行けるにゃ。似ているけど、ちがうところをよく見るにゃ。',
    movesDiagram([me('kin', '7e'), me('gin', '3e')], ['7e', '3e'], range(2, 8, 3, 7)),
    { kind: 'reach', from: ['7e', '3e'] },
  ),
  whichPieceQuiz('kin', ['gin', 'ou'], '5e', '前・斜め前・横・真後ろに動けるのは金にゃ。'),
]

export const kinGinQuiz = quiz(
  '斜め後ろに下がれるのは、金と銀のどちらかにゃ？',
  ['銀', '金'],
  0,
  '銀は斜め後ろに下がれるにゃ。金は下がれないにゃ。',
)

export const forkLecture: FactStep[] = [
  talk(
    '両取り',
    '1つの駒で、相手の駒2つを同時にねらうことを「両取り」というにゃ。相手は1つしか逃げられないから、もう1つが取れるにゃ。',
  ),
]

export const forkQuiz = quiz(
  '両取りをかけると、どうなることが多いかにゃ？',
  ['どちらかの駒が取れる', '両方とも必ず取れる', '自分の駒が取られる'],
  0,
  '相手は1手で1つしか動かせないから、逃げなかったほうの駒が取れるにゃ。',
)

// =============================================================================
// ユニット4: 飛車・角
// =============================================================================

export const hiLecture: FactStep[] = [
  pieceSlide(
    'hi',
    '5e',
    '飛車の動き',
    '飛車は、縦と横に何マスでも進めるにゃ。いちばん強い駒の1つにゃ。',
    range(1, 9, 1, 9),
  ),
]

export const hiQuiz = quiz(
  '飛車が動けないのはどの向きかにゃ？',
  ['斜め', '横', '真後ろ'],
  0,
  '飛車は縦と横にまっすぐ進む駒にゃ。斜めには行けないにゃ。',
)

export const kakuLecture: FactStep[] = [
  pieceSlide(
    'kaku',
    '5e',
    '角の動き',
    '角（角行）は、斜めに何マスでも進めるにゃ。縦や横には行けないにゃ。',
    range(1, 9, 1, 9),
  ),
]

export const kakuQuiz = whichPieceQuiz(
  'kaku',
  ['hi', 'gin'],
  '5e',
  '斜めに何マスでも進めるのは角にゃ。飛車は縦と横、銀は1マスだけにゃ。',
  range(1, 9, 1, 9),
  2,
)

export const bigPiecesLecture: FactStep[] = [
  slide(
    '大駒は止められる',
    '飛車と角は「大駒」と呼ぶにゃ。遠くまで行けるけど、間に駒があると、その先へは行けないにゃ。相手の駒なら、そこで取れるにゃ。',
    movesDiagram([me('hi', '5h'), me('fu', '5f'), opp('kin', '2h')], ['5h'], range(1, 9, 4, 9)),
    { kind: 'reach', from: ['5h'] },
  ),
]

export const bigPiecesQuiz = quiz(
  '「大駒」と呼ぶのは、どれとどれかにゃ？',
  ['飛車と角', '金と銀', '香と桂'],
  0,
  '遠くまで動ける飛車と角を「大駒」、ほかの駒を「小駒」と呼ぶにゃ。',
)

export const piecesReview: FactStep[] = [
  talk(
    '8種類、全部覚えたにゃ',
    'これで8種類の駒の動きがそろったにゃ。最後にクイズで確かめるにゃ。光ったマスに動ける駒を当てるにゃ！',
  ),
  whichPieceQuiz('kin', ['gin', 'ou', 'hi'], '5e', '斜め後ろにだけ行けないのは金にゃ。', CENTER, 2),
  whichPieceQuiz('gin', ['kin', 'kei', 'fu'], '5e', '前と斜め4つは銀にゃ。'),
  whichPieceQuiz('kei', ['kyo', 'gin', 'kaku'], '5e', '2つ前の右と左に跳ぶのは桂にゃ。', CENTER, 3),
  whichPieceQuiz(
    'hi',
    ['kaku', 'kyo', 'ou'],
    '5e',
    '縦と横に何マスでも行けるのは飛車にゃ。',
    range(1, 9, 1, 9),
    1,
  ),
  whichPieceQuiz(
    'kaku',
    ['hi', 'gin', 'kin'],
    '5e',
    '斜めに何マスでも行けるのは角にゃ。',
    range(1, 9, 1, 9),
  ),
]

// =============================================================================
// ユニット6: 取る・打つ（持ち駒）
// =============================================================================

export const takeLecture: FactStep[] = [
  talk(
    '相手の駒を取る',
    '自分の駒が動けるマスに相手の駒がいたら、そこへ動いて取れるにゃ。取った駒は、自分の「持ち駒」になるにゃ。',
  ),
]

export const takeQuiz = quiz(
  '取った相手の駒は、どうなるかにゃ？',
  ['自分の持ち駒になる', '盤から消える', '相手に返す'],
  0,
  '取った駒は自分の持ち駒になって、あとで盤に打って使えるにゃ。',
)

export const takeAfter: FactStep[] = [
  talk(
    '取り返されることもある',
    '駒を取っても、その駒が相手に取り返されることがあるにゃ。取る前に「取り返されないか」を見るくせをつけるにゃ。',
  ),
]

export const dropLecture: FactStep[] = [
  talk(
    '持ち駒を打つ',
    '持ち駒は、自分の番に1手使って、盤の空いているマスに置けるにゃ。これを「打つ」というにゃ。',
  ),
]

export const dropQuiz = quiz(
  '持ち駒を打てないのはどんなマスかにゃ？',
  ['駒があるマス', '相手の陣地のマス', '玉のとなりのマス'],
  0,
  '持ち駒は、空いているマスにだけ打てるにゃ。駒がいるマスには打てないにゃ。',
)

export const dropAfter: FactStep[] = [
  talk(
    '打つのは表の向き',
    '持ち駒は、成っていない表の向きで打つにゃ。敵陣に打っても、打ったときは成れないにゃ。',
  ),
]

export const dropAttackLecture: FactStep[] = [
  talk(
    '打って攻める',
    '持ち駒は、空いているマスならどこにでも打てるにゃ。だから、相手の駒をねらうのにとても便利にゃ。',
  ),
]

export const dropAttackQuiz = quiz(
  '1回の手番で、持ち駒を打って、さらに盤の駒も動かせるかにゃ？',
  ['できない（どちらか1つ）', 'できる'],
  0,
  '1回の手番でできるのは、駒を1つ動かすか、持ち駒を1つ打つか、どちらか1つにゃ。',
)

export const freePieceLecture: FactStep[] = [
  talk(
    'タダの駒',
    '取っても取り返されない駒を「タダの駒」というにゃ。タダの駒を見つけたら、取るチャンスにゃ。',
  ),
]

export const freePieceQuiz = quiz(
  '取り返される駒を取ると、どうなることがあるかにゃ？',
  ['自分の駒も取られて損をする', 'もう1回指せる', '必ず得をする'],
  0,
  '取ったあとに取り返されると、自分の駒も1つ減るにゃ。取る駒と取られる駒の強さをくらべるにゃ。',
)

// =============================================================================
// ユニット7: 成る・成らない
// =============================================================================

export const naruLecture: FactStep[] = [
  slide(
    '敵陣',
    '相手側の3段（一〜三段目）を「敵陣」というにゃ。駒が敵陣に入るとき、敵陣の中で動くとき、敵陣から出るときに「成る」ことができるにゃ。',
    marksDiagram(EMPTY_SFEN, { soft: [...rankSquares(1), ...rankSquares(2), ...rankSquares(3)] }),
  ),
  points('成ると強くなる', '成るときは、駒を裏返すにゃ。', '成ると、駒の動きが変わる', [
    { icon: 'star', title: '歩・香・桂・銀', text: '金と同じ動きになる' },
    { icon: 'bolt', title: '飛車・角', text: '龍・馬になって、もっと強くなる' },
    { icon: 'shield', title: '金・玉', text: '成らない' },
  ]),
]

export const naruQuiz = quiz(
  '成ることができない駒はどれかにゃ？',
  ['金', '銀', '歩'],
  0,
  '金と玉は成らないにゃ。歩・香・桂・銀・飛車・角は成れるにゃ。',
)

export const promotedLecture: FactStep[] = [
  slide(
    'と金は金と同じ',
    '歩が成ると「と金」になるにゃ。と金・成香・成桂・成銀は、どれも金と同じ動きにゃ。',
    movesDiagram([me('to', '5e')], ['5e'], CENTER),
    { kind: 'reach', from: ['5e'] },
  ),
]

export const promotedQuiz = quiz(
  'と金の動きは、どの駒と同じかにゃ？',
  ['金', '銀', '歩'],
  0,
  'と金は金と同じ動きにゃ。歩のときは前にしか行けなかったけど、横や後ろにも動けるにゃ。',
)

export const ryuUmaLecture: FactStep[] = [
  slide(
    '龍',
    '飛車が成ると「龍（竜王）」になるにゃ。飛車の動きに、斜めの1マスが加わるにゃ。',
    movesDiagram([me('ryu', '5e')], ['5e'], range(1, 9, 1, 9)),
    { kind: 'reach', from: ['5e'] },
  ),
  slide(
    '馬',
    '角が成ると「馬（竜馬）」になるにゃ。角の動きに、縦と横の1マスが加わるにゃ。',
    movesDiagram([me('uma', '5e')], ['5e'], range(1, 9, 1, 9)),
    { kind: 'reach', from: ['5e'] },
  ),
]

export const narazuLecture: FactStep[] = [
  talk(
    '成らないこともできる',
    '成れるときでも、成らずに指すことができるにゃ。これを「不成（ならず）」というにゃ。',
  ),
]

export const narazuQuiz = quiz(
  '銀が成って成銀になると、どうなるかにゃ？',
  ['斜め後ろに下がれなくなる', '何も変わらない', '動けなくなる'],
  0,
  '成銀は金と同じ動きだから、横と真後ろに行けるかわりに、斜め後ろには下がれなくなるにゃ。だから銀は、成らないほうがいいこともあるにゃ。',
  movesDiagram([me('narigin', '5e')], ['5e'], CENTER),
  { kind: 'reach', from: ['5e'] },
)

export const narazuAfter: FactStep[] = [
  talk(
    '成ったら戻れない',
    '一度成った駒は、元に戻せないにゃ。相手に取られたときだけ、表に戻って相手の持ち駒になるにゃ。',
  ),
]

export const narazuQuiz2 = quiz(
  '一度成った駒を、自分で元に戻せるかにゃ？',
  ['戻せない', '戻せる'],
  0,
  '成ったら戻せないにゃ。成るか成らないかは、よく考えて決めるにゃ。',
)

export const naruAttackLecture: FactStep[] = [
  talk(
    '成って攻める',
    '成ると強くなるから、敵陣に入れるときは「成れるかな？」と考えるにゃ。特に飛車と角は、成ると大活躍にゃ。',
  ),
]

export const naruAttackQuiz = quiz(
  '飛車が成ると、何になるかにゃ？',
  ['龍', '馬', 'と金'],
  0,
  '飛車は龍、角は馬、歩はと金になるにゃ。',
)

// =============================================================================
// ユニット8: 反則（二歩・行き所のない駒・王手放置）
// =============================================================================

export const fouls: FactStep[] = [
  talk(
    'してはいけない手',
    '将棋には、指してはいけない手「反則（禁じ手）」があるにゃ。反則をすると、その場で負けになるにゃ。',
  ),
  points('3つの反則', '1つずつ、どうしてダメなのか見ていくにゃ。', 'まず覚える3つの反則', [
    { icon: 'check', title: '二歩', text: '同じ筋に自分の歩を2枚置く' },
    { icon: 'check', title: '行き所のない駒', text: 'もう動けないマスに駒を置く' },
    { icon: 'shield', title: '王手放置', text: '王手をほうっておく' },
  ]),
  talk(
    '知っておけば大丈夫',
    '反則は、知っていれば防げるにゃ。対局中に「これは反則かな？」と思ったら、このユニットを思い出すにゃ。',
  ),
  quiz(
    '反則をすると、どうなるかにゃ？',
    ['その場で負けになる', '1回休みになる', 'やり直せる'],
    0,
    '反則は、した人の負けにゃ。だから反則の手は覚えておくにゃ。',
  ),
  quiz(
    '「二歩」はどれかにゃ？',
    ['同じ筋に自分の歩が2枚', '同じ段に自分の歩が2枚', '歩を2回続けて動かす'],
    0,
    '縦の列（筋）に、自分の歩を2枚置くのが二歩にゃ。横に並ぶのは大丈夫にゃ。',
  ),
]

/** 二歩の図: 自分の歩が７・５・２筋にいて、持ち駒に歩 */
const NIFU_PIECES = [me('fu', '7g'), me('fu', '5f'), me('fu', '2g'), opp('kin', '4c')]

export const nifuLecture: FactStep[] = [
  slide(
    '二歩',
    '自分の歩がいる筋（縦の列）には、もう1枚の歩を打てないにゃ。これが「二歩」にゃ。光っている歩の筋には、歩を打てないにゃ。',
    marksDiagram(sfenOf(NIFU_PIECES, { fu: 1 }), { strong: ['7g', '5f', '2g'] }),
  ),
]

export const nifuQuiz = quiz(
  '持ち駒の歩を打てるのは、どの筋かにゃ？',
  ['７筋', '５筋', '２筋', '４筋'],
  3,
  '７筋・５筋・２筋には、もう自分の歩がいるにゃ。歩がいない４筋なら打てるにゃ。',
  { sfen: sfenOf(NIFU_PIECES, { fu: 1 }) },
  { kind: 'drop-files', piece: 'fu', files: [7, 5, 2, 4] },
)

export const nifuAfter: FactStep[] = [
  talk(
    'と金なら大丈夫',
    '成った「と金」は、歩とは数えないにゃ。と金がいる筋に歩を打っても、二歩にはならないにゃ。',
  ),
]

export const nifuToQuiz = quiz(
  '５筋に、と金がいるにゃ。持ち駒の歩を５筋に打てるかにゃ？',
  ['打てる', '打てない（二歩）'],
  0,
  'と金は歩とは数えないから、５筋に歩を打っても二歩ではないにゃ。',
  { sfen: sfenOf([me('to', '5c'), me('fu', '6g'), opp('kin', '4a')], { fu: 1 }) },
  { kind: 'can-drop', piece: 'fu', file: 5 },
)

export const ikidokoroLecture: FactStep[] = [
  slide(
    '行き所のない駒',
    '歩と香は一段目、桂は一段目と二段目に行くと、もう前に動けないにゃ。そこへ成らずに進んだり、打ったりするのは反則にゃ。',
    marksDiagram(EMPTY_SFEN, { strong: rankSquares(1), soft: rankSquares(2) }),
  ),
]

export const ikidokoroQuiz = quiz(
  '持ち駒の桂を打てないのは、どの段かにゃ？',
  ['三段目', '二段目', '四段目'],
  1,
  '桂は2つ前に跳ぶ駒だから、一段目と二段目に打つと、もう動けないにゃ。だから打てないにゃ。',
  undefined,
  { kind: 'drop-ranks', piece: 'kei', ranks: [3, 2, 4] },
)

export const ikidokoroAfter: FactStep[] = [
  talk(
    'だから必ず成る',
    '歩・香が一段目に、桂が一段目か二段目に進むときは、必ず成るにゃ。成れば金と同じ動きになって、また動けるにゃ。',
  ),
]

export const outeLecture: FactStep[] = [
  slide(
    '王手',
    '次の手で、相手の玉を取れる状態を「王手」というにゃ。光っている金が、相手の玉に王手をかけているにゃ。',
    {
      sfen: sfenOf([opp('ou', '5b'), me('kin', '5c'), me('ou', '5i')]),
      highlights: [
        { square: '5b', tone: 'strong' },
        { square: '5c', tone: 'soft' },
      ],
      arrows: [{ from: '5c', to: '5b' }],
    },
    { kind: 'check', side: 'gote', inCheck: true },
  ),
]

export const outeHouchiLecture: FactStep[] = [
  slide(
    '王手放置は反則',
    '王手をされたら、必ず玉を守る手を指すにゃ。ほうっておくと「王手放置」の反則で負けにゃ。いま自分の玉が、相手の飛車に王手されているにゃ。',
    {
      sfen: sfenOf([me('ou', '5h'), opp('hi', '5c'), opp('ou', '1a')]),
      highlights: [
        { square: '5h', tone: 'strong' },
        { square: '5c', tone: 'soft' },
      ],
      arrows: [{ from: '5c', to: '5h' }],
    },
    { kind: 'check', side: 'sente', inCheck: true },
  ),
]

export const outeHouchiQuiz = quiz(
  '王手をされたときに、指してはいけない手はどれかにゃ？',
  ['王手と関係ない手', '玉を逃がす手', '王手している駒を取る手'],
  0,
  '王手をされたら、玉を逃がすか、王手している駒を取るか、間に駒を入れて防ぐにゃ。ほかの手を指すと王手放置にゃ。',
)

export const foulsReview: FactStep[] = [
  quiz(
    '持ち駒の歩を打てるのは、どの筋かにゃ？',
    ['３筋', '６筋', '８筋'],
    1,
    '３筋と８筋には、もう自分の歩がいるにゃ。６筋なら打てるにゃ。',
    { sfen: sfenOf([me('fu', '3g'), me('fu', '8f'), me('to', '6c'), opp('gin', '2b')], { fu: 1 }) },
    { kind: 'drop-files', piece: 'fu', files: [3, 6, 8] },
  ),
  quiz(
    '持ち駒の歩を打てないのは、どの段かにゃ？',
    ['二段目', '一段目', '五段目'],
    1,
    '歩は前に1マス進む駒だから、一段目に打つともう動けないにゃ。二段目なら打てるにゃ。',
    undefined,
    { kind: 'drop-ranks', piece: 'fu', ranks: [2, 1, 5] },
  ),
  quiz(
    'いま、自分の玉は王手されているかにゃ？',
    ['されている', 'されていない'],
    0,
    '相手の角が、斜めに自分の玉をねらっているにゃ。王手だから、ほうっておくと王手放置の反則にゃ。',
    {
      sfen: sfenOf([me('ou', '6h'), opp('kaku', '3e'), opp('ou', '5a'), me('fu', '6g')]),
    },
    { kind: 'check', side: 'sente', inCheck: true },
  ),
  quiz(
    'いま、自分の玉は王手されているかにゃ？',
    ['されている', 'されていない'],
    1,
    '相手の飛車と自分の玉の間に、自分の金がいるにゃ。飛車は金を飛びこえられないから、王手ではないにゃ。',
    {
      sfen: sfenOf([me('ou', '5i'), me('kin', '5g'), opp('hi', '5c'), opp('ou', '9a')]),
    },
    { kind: 'check', side: 'sente', inCheck: false },
  ),
  quiz(
    '反則にならないのはどれかにゃ？',
    ['と金のいる筋に歩を打つ', '歩のいる筋に歩を打つ', '桂を二段目に打つ'],
    0,
    'と金は歩と数えないから、二歩にはならないにゃ。ほかの2つは反則にゃ。',
  ),
  talk(
    'ルールはこれでばっちり',
    '駒の動きと、取る・打つ・成る、そして反則まで覚えたにゃ。次の練習で、覚えたルールを使ってみるにゃ！',
  ),
]
