/**
 * コース「終盤の勝ち方」（入門 第6章）の座学（説明・クイズ）
 *
 * 文は駒猫のせりふ（語尾「〜にゃ」）。下書きなので、オーナーがあとで直す。
 * 決まり（lectureRules.ts）: 新しいことを説明したら、その直後にクイズを2〜3問。
 * 下の配列は「説明1つ＋その直後のクイズ」のまとまり。指す問題は patterns/shuban.ts でまとまりの後に並べる。
 *
 * 具体的な手筋より先に、寄せの考え方（駒得より速さ・玉は下から攻める・王手より逃げ道をふさぐ・詰めろと必至・
 * 自玉の安全度）を教える（オーナーの方針）。3手詰めは「王手を全部さがす → 相手の応手を全部考える」の順で教える。
 * 盤の図は駒を置いただけの局面。図や問いの「事実」（手の種類・詰むか・逃げ道の数・3手で詰むか・自玉の詰めろ）は
 * fact に書き、テスト（shuban.test.ts）がアプリ側のルールで確かめ直す（lectureFactCheck.ts）。
 */

import type { BoardDiagram, DiagramRange } from '@komaneko/shared'
import type { CapturedPieces } from '../../../src/lib/shogi/types'
import { buildState, toSfen } from '../board'
import {
  type DiagramPiece,
  type FactStep,
  type LectureFact,
  me,
  opp,
  points,
  quiz,
  range,
  slide,
  talk,
  toPos,
  wrap,
} from './komaRulesDiagram'

/** 右上（筋5〜1・段1〜5） */
const TOP_RIGHT = range(1, 5, 1, 5)
/** 左上（筋9〜5・段1〜5） */
const TOP_LEFT = range(5, 9, 1, 5)

/** 図の局面（先手番。持ち駒は自分・相手） */
function sfenWith(
  pieces: DiagramPiece[],
  hand: CapturedPieces = {},
  goteHand: CapturedPieces = {},
) {
  return toSfen(
    buildState(
      pieces.map((p) => ({ type: p.type, owner: p.owner, pos: toPos(p.square) })),
      hand,
      goteHand,
    ),
  )
}

/** 局面（駒・持ち駒・図の範囲） */
interface Pos {
  pieces: DiagramPiece[]
  hand?: CapturedPieces
  goteHand?: CapturedPieces
  range?: DiagramRange
}

/** 図。move があれば、動かす手は矢印と行き先を、打つ手は行き先を濃く光らせる */
function diagram(p: Pos, move?: string): BoardDiagram {
  const to = move ? (move.includes('*') ? move.slice(2, 4) : move.slice(2, 4)) : undefined
  return {
    sfen: sfenWith(p.pieces, p.hand, p.goteHand),
    ...(p.range && { range: p.range }),
    ...(to && { highlights: [{ square: to, tone: 'strong' as const }] }),
    ...(move && !move.includes('*') && to && { arrows: [{ from: move.slice(0, 2), to }] }),
  }
}

const stepWith = (s: FactStep, fact: LectureFact): FactStep => ({ ...s, fact })

/** 図つきの説明（事実つき） */
const show = (title: string, body: string, p: Pos, move: string | undefined, fact: LectureFact) =>
  slide(title, body, diagram(p, move), fact)

/** 「矢印の手は、どれ？」: 手の種類（詰み・王手・必至・詰めろ・どれでもない）を選ぶ */
function kindQuiz(
  question: string,
  p: Pos,
  move: string,
  choices: string[],
  answer: string,
  explanation: string,
): FactStep {
  const i = choices.indexOf(answer)
  if (i < 0) throw new Error(`${question}: 答え ${answer} が選択肢にない`)
  return quiz(question, choices, i, explanation, diagram(p, move), { kind: 'yose-kind', move })
}

/** 「どの手？」: 選択肢は手。答えの手だけが want に合う */
function choiceQuiz(
  question: string,
  p: Pos,
  moves: string[],
  choices: string[],
  answer: number,
  explanation: string,
  want: 'mate' | 'tsumero' | 'hisshi' | 'uke',
): FactStep {
  return quiz(question, choices, answer, explanation, diagram(p), {
    kind: 'yose-choice',
    moves,
    want,
  })
}

/** 「3手で詰むのは、どの王手？」 */
function mate3Quiz(
  p: Pos,
  moves: string[],
  choices: string[],
  answer: number,
  explanation: string,
): FactStep {
  return quiz('3手で詰むのは、どの王手かにゃ？', choices, answer, explanation, diagram(p), {
    kind: 'mate3-choice',
    moves,
  })
}

/** 「玉が動けるマスは何マス？」 */
function escapeQuiz(
  question: string,
  p: Pos,
  move: string | undefined,
  counts: number[],
  answer: number,
  explanation: string,
): FactStep {
  return quiz(
    question,
    counts.map((c) => `${c}マス`),
    answer,
    explanation,
    diagram(p, move),
    { kind: 'king-escapes', counts, ...(move && { move }) },
  )
}

/** 「自分の玉に詰めろがかかっている？」 */
function threatQuiz(p: Pos, threatened: boolean, explanation: string): FactStep {
  return quiz(
    '自分の玉に、詰めろはかかっているかにゃ？',
    ['かかっている', 'かかっていない'],
    threatened ? 0 : 1,
    explanation,
    diagram(p),
    { kind: 'threat', threatened },
  )
}

// =============================================================================
// 盤の図（局面）
// =============================================================================

/** 駒得より速さ: 相手の飛車がタダで取れる。５二に金を打てば詰み */
const HAYASA: Pos = {
  pieces: [opp('ou', '5a'), me('fu', '5c'), opp('hi', '8e'), me('gin', '7f')],
  hand: { kin: 1 },
  range: range(1, 9, 1, 6),
}
/** 駒得より速さ: 相手の角がタダで取れる。８二に金を打てば詰み */
const HAYASA2: Pos = {
  pieces: [opp('ou', '9a'), opp('fu', '9b'), me('gin', '8c'), opp('kaku', '4e'), me('fu', '4f')],
  hand: { kin: 1 },
  range: range(1, 9, 1, 6),
}
/** 玉は下から攻める: 前（下）から王手をしても逃げられる。飛車で横から王手をすると詰み */
const SHITA: Pos = {
  pieces: [opp('ou', '2a'), opp('kin', '1a'), me('gin', '2c'), me('hi', '5e')],
  hand: { kyo: 1 },
  range: TOP_RIGHT,
}
/** 王手より逃げ道をふさぐ: 龍で王手しても逃げられる。龍を４三に寄ると詰めろ */
const TSUMERO: Pos = {
  pieces: [opp('ou', '4a'), opp('kyo', '3a'), opp('kin', '4b'), me('ryu', '3c')],
  hand: { kin: 1 },
  range: TOP_RIGHT,
}
/** 必至: 角を１三に成ると必至、成らないと詰めろ */
const HISSHI: Pos = {
  pieces: [opp('ou', '2a'), opp('kei', '3b'), me('kaku', '2d')],
  hand: { kin: 1 },
  range: TOP_RIGHT,
}
/** 必至をさがす: ６三に銀を打つと必至、金だと詰めろ */
const HISSHI2: Pos = {
  pieces: [opp('ou', '6a'), opp('gin', '5a'), me('kaku', '9e')],
  hand: { kin: 1, gin: 1 },
  range: TOP_LEFT,
}
/** 自玉の詰めろ: 相手が６八に金を打つと、自分の玉が詰む */
const UKE: Pos = {
  pieces: [
    opp('ou', '2a'),
    opp('kei', '3a'),
    me('gin', '3c'),
    me('gin', '4e'),
    me('kei', '1e'),
    opp('kei', '7f'),
    me('ou', '6i'),
  ],
  goteHand: { kin: 1, fu: 1 },
}
/** 自玉の詰めろ（かかっていない）: ６八をささえる相手の駒がない */
const UKE_SAFE: Pos = { ...UKE, pieces: UKE.pieces.filter((p) => p.square !== '7f') }
/** 速いほうが勝つ: 自分の玉に詰めろがかかっているが、１二に銀を打てば詰み */
const JIGYOKU: Pos = {
  pieces: [opp('ou', '2a'), opp('gin', '3a'), me('ryu', '4b'), opp('gin', '7g'), me('ou', '6i')],
  hand: { gin: 1 },
  goteHand: { kin: 1 },
}
/** 3手詰め（逃げた玉）: ▲９三龍 △８一玉 ▲８二金 */
const NIGE: Pos = { pieces: [opp('ou', '9a'), me('ryu', '6c')], hand: { kin: 1 }, range: TOP_LEFT }
/** 3手詰め（逃げた玉）: ▲８二銀 △９二玉 ▲９三龍 */
const NIGE2: Pos = { pieces: [opp('ou', '8a'), me('ryu', '7c')], hand: { gin: 1 }, range: TOP_LEFT }
/** 3手詰め（捨て駒）: ▲３一金 △同玉 ▲３二金 */
const SUTE: Pos = {
  pieces: [opp('ou', '4a'), opp('kin', '5a'), me('ryu', '1b')],
  hand: { kin: 2 },
  range: TOP_RIGHT,
}
/** 3手詰め（捨て駒で守りの駒をどかす）: ▲８三桂 △同香 ▲８二銀 */
const SUTE2: Pos = {
  pieces: [opp('ou', '9a'), opp('kyo', '8a'), opp('kyo', '9b'), me('to', '7c')],
  hand: { gin: 1, kei: 1 },
  range: TOP_LEFT,
}
/** 3手詰め（成って王手）: ▲２三飛成 △３一玉 ▲３二金 */
const NARI: Pos = { pieces: [opp('ou', '2a'), me('hi', '1c')], hand: { kin: 1 }, range: TOP_RIGHT }

/** 手の種類の名前（lectureFactCheck.ts の YOSE_LABEL と同じ） */
const MATE = '詰み'
const CHECK = '王手'
const TSUME = '詰めろ'
const HISSHI_L = '必至'

// =============================================================================
// ユニット「寄せの考え方」
// =============================================================================

/** レッスン1: 終盤は速さ */
export const hayasaIntro: FactStep[] = [
  talk(
    '終盤は速さが大事',
    '終盤は、相手の玉を先に詰ませたほうが勝ちにゃ。駒をたくさん取っても、先に詰まされたら負けにゃ。駒の得より、速さが大事にゃ。',
  ),
  quiz(
    '終盤で、いちばん大事なのはどれかにゃ？',
    ['相手の玉を早く詰ませる', '駒をたくさん取る', '自分の駒を全部守る'],
    0,
    '終盤は速さの勝負にゃ。駒を取っても、玉を詰ませなければ勝てないにゃ。',
  ),
  quiz(
    '駒をたくさん取ったのに、先に自分の玉を詰まされたら、どうなるかにゃ？',
    ['負け', '勝ち', '引き分け'],
    0,
    '玉を詰まされたら負けにゃ。取った駒の数は関係ないにゃ。',
  ),
]

export const hayasaMate: FactStep[] = [
  show(
    '駒を取るより詰ませる',
    '相手の飛車がタダで取れるにゃ。でも、５二に金を打てば詰みにゃ。詰みがあるときは、駒を取るより先に詰ませるにゃ。',
    HAYASA,
    'G*5b',
    { kind: 'yose-kind', move: 'G*5b' },
  ),
  choiceQuiz(
    'どちらの手を指すかにゃ？',
    HAYASA,
    ['G*5b', '7f8e'],
    ['５二に金を打つ', '８五の飛車を取る'],
    0,
    '５二に金を打てば詰みにゃ。飛車を取っているあいだに、相手は玉を逃がしてしまうにゃ。',
    'mate',
  ),
  choiceQuiz(
    'どの手を指すかにゃ？',
    HAYASA2,
    ['G*8b', '4f4e', 'G*8a'],
    ['８二に金を打つ', '４五の角を取る', '８一に金を打つ'],
    0,
    '８二に金を打てば、銀がささえていて詰みにゃ。８一に打つと玉に取られるし、角を取るより詰ませるほうが速いにゃ。',
    'mate',
  ),
]

/** レッスン2: 玉は下から攻める */
export const shitaIntro: FactStep[] = [
  show(
    '玉は下から攻める',
    '「下」は、玉から見た下（玉のうしろ）のことにゃ。前から王手をすると、玉は逃げてしまうにゃ。横やうしろ（上の段）から王手をすると、前の駒と挟み撃ちになって詰みにゃ。',
    SHITA,
    '5e5a',
    { kind: 'yose-kind', move: '5e5a' },
  ),
  kindQuiz(
    '銀を２二に上がる手（矢印）は、どれかにゃ？',
    SHITA,
    '2c2b',
    [MATE, CHECK],
    CHECK,
    '王手だけど、銀をささえる駒がないので、玉に取られてしまうにゃ。前からの王手では詰まないにゃ。',
  ),
  choiceQuiz(
    '詰むのはどれかにゃ？',
    SHITA,
    ['5e5a', 'L*2b', '2c3b'],
    ['飛車を５一に動かす', '２二に香を打つ', '銀を３二に動かす'],
    0,
    '飛車で横から王手をすると、銀と挟み撃ちになって詰みにゃ。香や銀で前から王手しても、玉に逃げられるにゃ。',
    'mate',
  ),
  quiz(
    '相手の玉の「うしろ」は、盤のどちら側かにゃ？',
    ['上の段（相手の陣の奥）', '下の段（自分の陣のほう）'],
    0,
    '相手の玉のうしろは、上の段にゃ。玉は自分の陣のほうへ逃げたがるから、上の段や横からせまって挟み撃ちにするにゃ。',
  ),
]

export const shitaAfter: FactStep[] = [
  wrap(
    '挟み撃ちを覚えた',
    '前から追うと、玉は広いほうへ逃げてしまうにゃ。横やうしろから攻めて、前の駒と挟むのが寄せのコツにゃ。',
  ),
]

/** レッスン3: 王手より逃げ道をふさぐ */
export const outeBakari: FactStep[] = [
  show(
    '王手ばかりしない',
    '王手をしても、玉に逃げられると攻めがとぎれてしまうにゃ。王手で玉を追いかけるより、玉の逃げ道をふさぐほうが強いにゃ。',
    TSUMERO,
    '3c3b',
    { kind: 'yose-kind', move: '3c3b' },
  ),
  kindQuiz(
    '龍を３二に動かす手（矢印）は、どれかにゃ？',
    TSUMERO,
    '3c3b',
    [MATE, CHECK, TSUME],
    CHECK,
    '王手だけど、玉はまだ逃げられるにゃ。詰みではないにゃ。',
  ),
  escapeQuiz(
    'いま、相手の玉が動けるマスは何マスかにゃ？',
    TSUMERO,
    undefined,
    [2, 1, 3],
    0,
    '玉が動けるマスは2マスにゃ。この逃げ道をふさげば、玉はつかまるにゃ。',
  ),
]

export const tsumeroIntro: FactStep[] = [
  show(
    '詰めろ',
    '王手ではないけれど、相手が何もしなければ次に詰む形を「詰めろ」というにゃ。龍を４三に寄ると、玉の逃げ道がふさがって詰めろにゃ。',
    TSUMERO,
    '3c4c',
    { kind: 'yose-kind', move: '3c4c' },
  ),
  escapeQuiz(
    '龍を４三に寄ると、相手の玉が動けるマスは何マスになるかにゃ？',
    TSUMERO,
    '3c4c',
    [1, 2, 0],
    0,
    '1マスだけになるにゃ。逃げ道が少ないほど、玉は詰ませやすいにゃ。',
  ),
  kindQuiz(
    '５三に金を打つ手は、どれかにゃ？',
    TSUMERO,
    'G*5c',
    [CHECK, TSUME, 'どれでもない'],
    TSUME,
    '王手ではないけど、次に詰ませる手ができるので詰めろにゃ。王手をしなくても、相手を追いつめられるにゃ。',
  ),
]

/** レッスン4: 詰めろと必至 */
export const hisshiIntro: FactStep[] = [
  show(
    '必至',
    '相手がどう受けても、次に必ず詰む形を「必至」というにゃ。角を１三に成って馬を作ると、どの受けでも次に詰むので必至にゃ。',
    HISSHI,
    '2d1c+',
    { kind: 'yose-kind', move: '2d1c+' },
  ),
  kindQuiz(
    '角を１三に、成らずに動かす手は、どれかにゃ？',
    HISSHI,
    '2d1c',
    [HISSHI_L, TSUME],
    TSUME,
    '成らない角は、たて横に利かないにゃ。相手に受ける手があるから、必至ではなく詰めろにゃ。',
  ),
  quiz(
    '詰めろと必至のちがいはどれかにゃ？',
    ['必至は、どう受けても次に詰む', '詰めろは、どう受けても次に詰む', 'どちらも王手のこと'],
    0,
    '詰めろは受ければ助かることがあるけど、必至はどう受けても詰むにゃ。どちらも王手ではないにゃ。',
  ),
]

export const hisshiChoice: FactStep[] = [
  show(
    '必至をさがす',
    '詰めろの中から、相手の受けを全部考えて、どれでも詰むものをさがすにゃ。６三に銀を打つと必至、金を打つと受けがあって詰めろにゃ。',
    HISSHI2,
    'S*6c',
    { kind: 'yose-kind', move: 'S*6c' },
  ),
  choiceQuiz(
    '必至になるのはどれかにゃ？',
    HISSHI2,
    ['S*6c', 'G*6c', '9e5a'],
    ['６三に銀を打つ', '６三に金を打つ', '５一の銀を角で取る'],
    0,
    '銀を打つと金が残り、△７一玉にも▲７二金で詰むにゃ。先に金を打つと残りは銀だけで、△７一玉に▲７二銀では８二が空いて詰まないにゃ。「金はとどめに残せ」にゃ。',
    'hisshi',
  ),
  kindQuiz(
    '６三に金を打つ手は、どれかにゃ？',
    HISSHI2,
    'G*6c',
    [HISSHI_L, TSUME, CHECK],
    TSUME,
    '次に詰ませる手はあるけど、相手に受ける手もあるにゃ。だから必至ではなく詰めろにゃ。',
  ),
]

/** レッスン5: 自玉の安全度 */
export const anzendoIntro: FactStep[] = [
  show(
    '自玉の安全度',
    '攻める前に、自分の玉が安全かを数えるにゃ。相手の番なら自分の玉が1手で詰む形を「自玉に詰めろがかかっている」というにゃ。',
    UKE,
    undefined,
    { kind: 'threat', threatened: true },
  ),
  threatQuiz(
    UKE,
    true,
    '相手が６八に金を打つと、桂がささえていて詰みにゃ。だから詰めろがかかっているにゃ。',
  ),
  threatQuiz(
    UKE_SAFE,
    false,
    '６八に金を打たれても、ささえる駒がないので玉で取れるにゃ。まだ詰めろはかかっていないにゃ。',
  ),
]

export const hayaiHou: FactStep[] = [
  show(
    '速いほうが勝つ',
    '自分の玉と相手の玉、どちらが先に詰むかを数えるにゃ。自分の玉に詰めろがかかっていても、１二に銀を打てば先に詰みにゃ。',
    JIGYOKU,
    'S*1b',
    { kind: 'yose-kind', move: 'S*1b' },
  ),
  choiceQuiz(
    'どの手を指すかにゃ？',
    JIGYOKU,
    ['S*1b', '6i5h', '4b3a'],
    ['１二に銀を打つ', '玉を５八に逃げる', '３一の銀を龍で取る'],
    0,
    '１二に銀を打てば詰みにゃ。相手より速いときは、受けなくていいにゃ。',
    'mate',
  ),
  choiceQuiz(
    'どの手を指すかにゃ？',
    UKE,
    ['6i5h', '1e2c+', '3c2b'],
    ['玉を５八に逃げる', '桂を２三に成る', '銀を２二に動かす'],
    0,
    '相手の玉はすぐには詰まないにゃ。詰めろをかけ返しても先に詰まされるので、まず玉を逃げて受けるにゃ。',
    'uke',
  ),
]

// =============================================================================
// ユニット「3手詰め入門」
// =============================================================================

/** レッスン1: 3手詰めとは */
export const mate3Intro: FactStep[] = [
  talk(
    '3手詰め',
    '3手詰めは、王手 → 相手が王手をかわす → もう一度王手して詰み、の3手で詰ませる問題にゃ。1手目も3手目も、必ず王手にゃ。',
  ),
  quiz(
    '3手詰めの1手目は、どんな手かにゃ？',
    ['王手', '詰めろ', '駒を取る手'],
    0,
    '3手詰めは、王手の連続で詰ませるにゃ。1手目も必ず王手にゃ。',
  ),
  quiz(
    '3手詰めで、相手はどう指してくるかにゃ？',
    ['いちばん詰みにくい手', 'わざと詰まされる手', 'パスする'],
    0,
    '相手は、いちばん詰みにくい手で応じてくるにゃ。だから、相手のどの応手にも詰むか確かめるにゃ。',
  ),
]

export const outeZenbu: FactStep[] = [
  show(
    '王手を全部さがす',
    '最初に、王手になる手を全部さがすにゃ。龍を９三に動かすと、玉は８一に逃げるしかないにゃ。そこへ８二に金を打てば詰みにゃ。',
    NIGE,
    '6c9c',
    { kind: 'mate3-line', moves: ['6c9c', '9a8a', 'G*8b'] },
  ),
  mate3Quiz(
    NIGE,
    ['6c9c', '6c6a', 'G*8b'],
    ['龍を９三に動かす', '龍を６一に動かす', '８二に金を打つ'],
    0,
    '９三の龍は、玉の逃げ道を８一だけにするにゃ。ほかの王手だと、玉は広いほうへ逃げてしまうにゃ。',
  ),
  quiz(
    '王手になる手を全部さがしたら、次に何を考えるかにゃ？',
    ['相手の応手を全部考える', 'すぐに指す', '駒を取る手をさがす'],
    0,
    '相手の応手（逃げる・取る・合駒）を全部考えるにゃ。どの応手にも詰ませられたら、それが正解にゃ。',
  ),
]

/** レッスン2: 捨て駒 */
export const suteIntro: FactStep[] = [
  show(
    '捨て駒',
    '駒をわざと取らせる手を「捨て駒」というにゃ。３一に金を捨てると、玉は取るしかないにゃ。そのあと３二に金を打てば詰みにゃ。',
    SUTE,
    'G*3a',
    { kind: 'mate3-line', moves: ['G*3a', '4a3a', 'G*3b'] },
  ),
  quiz(
    '捨て駒とは、どんな手かにゃ？',
    ['駒をわざと取らせる手', '駒を捨てて逃げる手', 'いらない駒を盤から出す手'],
    0,
    '捨て駒は、駒をわざと取らせる手にゃ。取らせたあとに詰みがあれば、駒を損しても勝ちにゃ。',
  ),
  mate3Quiz(
    SUTE,
    ['G*3a', 'G*3b', 'G*4b'],
    ['３一に金を打つ', '３二に金を打つ', '４二に金を打つ'],
    0,
    '３一に金を捨てて玉に取らせると、玉が３一に来て、３二の頭金で詰むにゃ。',
  ),
]

export const suteDokasu: FactStep[] = [
  show(
    '捨て駒で守りの駒をどかす',
    '８三に桂を捨てると、８一の香が取りに来て、８一が空くにゃ。そこへ８二に銀を打てば詰みにゃ。',
    SUTE2,
    'N*8c',
    { kind: 'mate3-line', moves: ['N*8c', '8a8c', 'S*8b'] },
  ),
  mate3Quiz(
    SUTE2,
    ['N*8c', 'S*8b', '7c8b'],
    ['８三に桂を打つ', '８二に銀を打つ', 'と金を８二に動かす'],
    0,
    '桂を捨てて香をどかすと、銀の詰みができるにゃ。いきなり８二に打つと、香に取られてしまうにゃ。',
  ),
  quiz(
    '捨て駒をすると、何がよいかにゃ？',
    ['玉や守りの駒を、詰みやすい所へ動かせる', '持ち駒が増える', '自分の玉が安全になる'],
    0,
    '取らせることで、玉や守りの駒を動かせるにゃ。詰みやすい形に変えるのが捨て駒のねらいにゃ。',
  ),
]

/** レッスン3: 逃げた玉を詰ます */
export const nigeIntro: FactStep[] = [
  show(
    '逃げた先を読む',
    '王手をしたら、玉がどこへ逃げるかを全部考えるにゃ。８二に銀を打つと、玉は９二に逃げるしかないにゃ。そこで龍を９三に動かせば詰みにゃ。',
    NIGE2,
    'S*8b',
    { kind: 'mate3-line', moves: ['S*8b', '8a9b', '7c9c'] },
  ),
  escapeQuiz(
    '８二に銀を打つと、相手の玉が動けるマスは何マスかにゃ？',
    NIGE2,
    'S*8b',
    [1, 2, 3],
    0,
    '玉が動けるのは９二の1マスだけにゃ。逃げ道が1つなら、その先で詰むかを読めばいいにゃ。',
  ),
  mate3Quiz(
    NIGE2,
    ['S*8b', 'S*9b', '7c8b'],
    ['８二に銀を打つ', '９二に銀を打つ', '龍を８二に動かす'],
    0,
    '８二の銀は、龍がささえているから取られないにゃ。ほかの王手は、玉に取られたり逃げられたりするにゃ。',
  ),
]

/** レッスン4: 3手詰めの見つけ方（おさらいのあと） */
export const mitsukekata: FactStep[] = [
  points(
    '3手詰めの見つけ方',
    '迷ったら、この順で考えるにゃ。',
    '王手 → 相手の応手 → 詰み、を全部読む',
    [
      { icon: 'check', title: 'どの駒で？', text: '王手になる手を全部さがす' },
      { icon: 'bolt', title: 'どのマスに？', text: '玉の逃げ道をふさぐマスをえらぶ' },
      { icon: 'shield', title: '相手の応手', text: '逃げる・取る・合駒を全部考える' },
    ],
  ),
  quiz(
    '3手詰めで、まず考えることはどれかにゃ？',
    ['王手になる手を全部さがす', 'いちばん高い駒を取る', '自分の玉を守る'],
    0,
    '最初に、王手になる手を全部さがすにゃ。そこから、逃げ道をふさぐ王手をえらぶにゃ。',
  ),
  quiz(
    '相手の応手は、どれを考えればいいかにゃ？',
    ['全部の応手', 'いちばん自然な応手', '王手をかわさない手'],
    0,
    '全部の応手を考えるにゃ。1つでも詰まない応手があれば、その王手は正解ではないにゃ。',
  ),
]

/** レッスン5: 3手詰めのまとめ */
export const nariOute: FactStep[] = [
  show(
    '成って王手する',
    '飛車を２三に成ると龍になって、斜めにも利くにゃ。玉が３一に逃げたら、３二に金を打って詰みにゃ。',
    NARI,
    '1c2c+',
    { kind: 'mate3-line', moves: ['1c2c+', '2a3a', 'G*3b'] },
  ),
  mate3Quiz(
    NARI,
    ['1c2c+', '1c2c', 'G*2b'],
    ['飛車を２三に成る', '飛車を２三に成らずに動かす', '２二に金を打つ'],
    0,
    '龍に成ると、斜めの１二・３二にも利いて、玉の逃げ道がへるにゃ。成らないと、玉に逃げられるにゃ。',
  ),
  quiz(
    '飛車で王手するとき、成ると何がよいかにゃ？',
    ['斜めにも利いて、逃げ道をふさげる', '持ち駒が増える', '相手の駒が取れる'],
    0,
    '龍は飛車の動きに、斜め1マスが加わるにゃ。逃げ道をふさぐ力が強くなるにゃ。',
  ),
]

export const tsumeshogiE: FactStep[] = [
  wrap(
    '詰将棋に挑戦',
    '3手詰めが解けたら、詰将棋の3手詰めにも挑戦してみるにゃ。たくさん解くほど、詰みが見えるようになるにゃ。',
  ),
]

// =============================================================================
// ユニット「寄せの手筋」（レビューの「足りない概念」: 何手すき・一間竜・腹銀・端玉には端歩・受けの手筋）
// =============================================================================

/** 一間竜: ６三の龍を６一へ（玉から1マスあけて王手）で詰み */
const IKKEN: Pos = {
  pieces: [
    opp('gin', '9a'),
    opp('ou', '8a'),
    opp('kyo', '7b'),
    me('kin', '9c'),
    me('ryu', '6c'),
    me('kei', '9d'),
  ],
  range: TOP_LEFT,
}
/** 腹銀: ８二に銀を打つと詰めろ（次に９三金で詰み） */
const HARA: Pos = {
  pieces: [opp('kin', '9a'), opp('ou', '9b'), opp('fu', '8c'), me('kei', '6d')],
  hand: { kin: 1, gin: 1 },
  range: TOP_LEFT,
}
/** 端玉には端歩: ９三に歩を打つと詰めろ（次に９二歩成で詰み） */
const HASHI: Pos = {
  pieces: [opp('ou', '9a'), opp('fu', '9b'), opp('gin', '8b'), me('hi', '9d'), me('gin', '7e')],
  hand: { fu: 1 },
  range: TOP_LEFT,
}

/** レッスン: 何手すき（速さの数え方） */
export const nanteSuki: FactStep[] = [
  talk(
    '何手すき',
    '相手があと何手続けて指せば玉が詰むかを「何手すき」というにゃ。詰めろは「1手すき」、その前の形は「2手すき」にゃ。',
  ),
  quiz(
    '詰めろ（受けないと、次に1手で詰む形）は、何手すきかにゃ？',
    ['1手すき', '2手すき', '0手すき'],
    0,
    '詰めろは、相手にあと1手指されると詰む形にゃ。だから「1手すき」にゃ。',
  ),
  quiz(
    '相手に2手続けて指されると詰む形は、何手すきかにゃ？',
    ['2手すき', '1手すき', '3手すき'],
    0,
    'あと2手で詰むから「2手すき」にゃ。数が大きいほど、玉は安全にゃ。',
  ),
  talk(
    '速さをくらべる',
    '自分の玉と相手の玉の「何手すき」をくらべるにゃ。自分の玉が詰めろなら、ふつうは先に受けるにゃ。自分の玉に余裕があれば、相手の玉に詰めろをかけるにゃ。',
  ),
  quiz(
    '自分の番にゃ。自分の玉は詰めろ、相手の玉は2手すき。どうするかにゃ？',
    ['先に受ける', '相手の玉に詰めろをかける', 'ほかの駒を取る'],
    0,
    '詰めろをかけても、相手は先にこちらの玉を詰ませてしまうにゃ。王手で攻められないなら、先に受けるにゃ。',
  ),
  quiz(
    '自分の番にゃ。自分の玉は2手すき、相手の玉も2手すき。どうするかにゃ？',
    ['相手の玉に詰めろをかける', '自分の玉を受ける', '歩を突いて様子を見る'],
    0,
    '相手の玉に詰めろをかければ、相手は受けるしかないにゃ。先に詰めろをかけたほうが速いにゃ。',
  ),
]

/** レッスン: 一間竜 */
export const ikkenRyuIntro: FactStep[] = [
  show(
    '一間竜',
    '龍を、玉と同じ段か筋の、1マスあけた所に置く形を「一間竜」というにゃ。玉は間のマスにも、龍のななめにも逃げられず、矢印の手で「詰み」にゃ。',
    IKKEN,
    '6c6a',
    { kind: 'yose-kind', move: '6c6a' },
  ),
  choiceQuiz(
    '詰むのはどれかにゃ？',
    IKKEN,
    ['6c6a', '6c7c', '9c8b'],
    ['龍を６一に動かす', '龍を７三に動かす', '金を８二に動かす'],
    0,
    '６一の龍は玉から1マスあいた一間竜にゃ。金を８二に動かしても、銀に取られてしまうにゃ。',
    'mate',
  ),
  kindQuiz(
    '金を８二に動かす手（矢印）は、どれかにゃ？',
    IKKEN,
    '9c8b',
    [MATE, CHECK],
    CHECK,
    '王手だけど、９一の銀に取られてしまうにゃ。となりにくっつける王手より、一間竜のほうが強いにゃ。',
  ),
]

/** レッスン: 腹銀 */
export const haraGinIntro: FactStep[] = [
  show(
    '腹銀',
    '玉の真横（腹）に銀を置く形を「腹銀」というにゃ。銀は横に利かないから王手ではないけど、玉の前とうしろのななめをふさいで、詰めろになりやすいにゃ。',
    HARA,
    'S*8b',
    { kind: 'yose-kind', move: 'S*8b' },
  ),
  kindQuiz(
    '８二に銀を打つ手は、どれかにゃ？',
    HARA,
    'S*8b',
    [MATE, CHECK, TSUME],
    TSUME,
    '王手ではないけど、次に９三に金を打てば詰む形にゃ。これが詰めろにゃ。',
  ),
  choiceQuiz(
    '詰めろになるのはどれかにゃ？',
    HARA,
    ['S*8b', 'G*9c', 'S*8a'],
    ['８二に銀を打つ', '９三に金を打つ', '８一に銀を打つ'],
    0,
    '８二の腹銀が詰めろにゃ。９三の金や８一の銀は王手だけど、玉に取られてしまうにゃ。',
    'tsumero',
  ),
]

/** レッスン: 端玉には端歩 */
export const hashiFuIntro: FactStep[] = [
  show(
    '端玉には端歩',
    '端にいる玉は、逃げ道が少ないにゃ。端の筋に歩を打ったり突いたりして、玉の頭をおさえると、詰めろになりやすいにゃ。',
    HASHI,
    'P*9c',
    { kind: 'yose-kind', move: 'P*9c' },
  ),
  kindQuiz(
    '９三に歩を打つ手は、どれかにゃ？',
    HASHI,
    'P*9c',
    [MATE, CHECK, TSUME],
    TSUME,
    '王手ではないけど、次に９二の歩を取って成れば詰む形にゃ。端玉には端歩にゃ。',
  ),
  choiceQuiz(
    '詰めろになるのはどれかにゃ？',
    HASHI,
    ['P*9c', '9d9b', '7e8d'],
    ['９三に歩を打つ', '飛車で９二の歩を取る', '銀を８四に上がる'],
    0,
    '９三の歩が詰めろにゃ。飛車で歩を取ると王手だけど、玉に取られてしまうにゃ。',
    'tsumero',
  ),
]

/** レッスン: 受けの手筋 */
export const ukeTesuji: FactStep[] = [
  talk(
    '受けの手筋',
    '詰めろをかけられたら受けるにゃ。受け方は、玉が先に逃げる「早逃げ」、攻めてくる駒を取る、駒を打って守る（金打ち・合駒）の3つにゃ。',
  ),
  quiz(
    '詰めろをかけられた玉が、詰まされる前に広いほうへ逃げる受けを、何というかにゃ？',
    ['早逃げ', '合駒', '腹銀'],
    0,
    '玉が先に逃げるのが「早逃げ」にゃ。「玉の早逃げ八手の得」という言葉もあるにゃ。',
  ),
  quiz(
    '受けの手を選ぶとき、いちばん大事なのはどれかにゃ？',
    ['受けたあと、次に詰まされないか読む', 'いちばん高い駒で守る', 'かならず王手をする'],
    0,
    '受けたつもりでも、次に詰まされたら意味がないにゃ。受けたあとの相手の手まで読むにゃ。',
  ),
]

/** テスト用: 図の局面（事実の確かめ方を壊すテストに使う） */
export const POSITIONS = { HAYASA, SHITA, TSUMERO, HISSHI, UKE, UKE_SAFE, NIGE, SUTE }
export const sfenOfPos = (p: Pos) => sfenWith(p.pieces, p.hand, p.goteHand)
export { stepWith }
