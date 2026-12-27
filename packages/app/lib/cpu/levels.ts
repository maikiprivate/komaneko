/**
 * CPU の強さの段階（7段）
 *
 * どの段も同じ探索（engine/search.ts）と評価を使い、次のもので強さを変える。
 * 隣の段どうしは、上の段がだいたい7〜8割勝つように合わせてある（CPU 同士の対局で確かめた）。
 * - 読む深さ・読む局面の数（端末の速さで強さが変わらないよう、局面の数で区切る）
 * - 静止探索の手数（駒の取り合いをどこまで読むか）
 * - 気まぐれ（温度・候補の幅 margin）: 最善手からの点数の差に応じた重み付きの乱択。
 *   重みは exp(-(最善 - 点数) / 温度)。根で margin までの手の正確な点数を出すので、margin が広いほど読みは浅くなる。
 *   下の3段で使う。最善手以外の候補は「人間が考えそうな手」（駒を取る・逃げる・前に出る・王手など。engine/natural.ts）に絞る
 * - 評価のゆらぎ（noise）: 読みは最善手だけに絞り、局面の評価に小さなゆらぎを足す。
 *   大きいほど形の良し悪しの判断が甘くなる
 * - 見落とし（overlook）: 1手ごとにこの確率で、相手の駒打ちと、遠くから動く飛び駒（香・角・飛・馬・竜）の手を読まない。
 *   「そこに打たれるとは思わなかった」「角が効いていたのに気づかなかった」という人間らしい間違い。
 *   自分の手はいつもすべて読むので、取れる駒を続けて見逃したり、王手を放っておいたりはしない
 *
 * 局面の数の上限は、Expo Go（JIT なし）のシミュレータで1秒あたり約4万局面読めることから決めている。
 * 実際の手の選び方は chooseMove.ts。
 */

export type CpuLevelId =
  | 'hajimete'
  | 'yasashii'
  | 'futsuu'
  | 'chottotsuyoi'
  | 'tsuyoi'
  | 'totemotsuyoi'
  | 'honki'

export interface CpuLevel {
  id: CpuLevelId
  /** 表示名 */
  label: string
  /** 強さ選択の一覧に出す一言（どんな人に向いているか） */
  summary: string
  /** 選んだときに駒猫が話す説明 */
  description: string
  /** 強さの星（1〜7） */
  stars: number
  /** 読む深さの上限（手数。1 なら自分の手だけ） */
  maxDepth: number
  /** 読む局面の数の上限 */
  maxNodes: number
  /** 静止探索で読む手数の上限（0 なら駒の取り合いを読まない） */
  qsearchDepth: number
  /** 考える時間の上限（ミリ秒）。遅い端末でもこれ以上は待たせない */
  timeMs: number
  /**
   * 重み付きの乱択の温度（歩 = 90 の点数に対して）。大きいほど気まぐれ。0 なら最善手
   */
  temperature: number
  /** 最善からこの点数より悪い手は選ばない（0 なら最善手だけを読む。広いほど読みが浅くなる） */
  margin: number
  /** 評価に足すゆらぎの幅（毎局すこし違う手を指すため。強い段用） */
  noise: number
  /**
   * 見落とす確率（1手ごと、0〜1）。見落とすときは、相手の駒打ちと遠くからの飛び駒の利きを読まない
   * （「そこに打たれるとは思わなかった」「角が効いていたのに気づかなかった」）
   */
  overlook: number
  /** 見落とすときに読まない、飛び駒の動く距離（このマス数以上。0 なら駒打ちだけ見落とす） */
  overlookRange: number
}

export const CPU_LEVELS: readonly CpuLevel[] = [
  {
    id: 'hajimete',
    label: 'はじめて',
    summary: 'はじめての人に',
    description: 'はじめての人向けにゃ。ときどきうっかりするから、よく見て駒を取るにゃ',
    stars: 1,
    maxDepth: 2,
    maxNodes: 1_500,
    qsearchDepth: 3,
    timeMs: 500,
    temperature: 110,
    margin: 300,
    noise: 0,
    overlook: 0.75,
    overlookRange: 2,
  },
  {
    id: 'yasashii',
    label: 'やさしい',
    summary: '駒の動きを覚えた人に',
    description: '駒の動きを覚えた人向けにゃ。相手の駒打ちを見落とすことがあるにゃ',
    stars: 2,
    maxDepth: 2,
    maxNodes: 2_200,
    qsearchDepth: 3,
    timeMs: 500,
    temperature: 65,
    margin: 210,
    noise: 0,
    overlook: 0.6,
    overlookRange: 3,
  },
  {
    id: 'futsuu',
    label: 'ふつう',
    summary: 'ルールを覚えた人に',
    description:
      'ルールを覚えた人向けにゃ。駒をタダで取られないように気をつけるけど、ときどき見落とすにゃ',
    stars: 3,
    maxDepth: 2,
    maxNodes: 3_500,
    qsearchDepth: 4,
    timeMs: 600,
    temperature: 30,
    margin: 150,
    noise: 0,
    overlook: 0.44,
    overlookRange: 4,
  },
  {
    id: 'chottotsuyoi',
    label: 'ちょっとつよい',
    summary: '将棋を覚えたての大人に',
    description: '将棋を覚えたての大人向けにゃ。駒の取り合いをしっかり読むにゃ',
    stars: 4,
    maxDepth: 3,
    maxNodes: 5_000,
    qsearchDepth: 6,
    timeMs: 800,
    temperature: 0,
    margin: 0,
    noise: 75,
    overlook: 0.35,
    overlookRange: 4,
  },
  {
    id: 'tsuyoi',
    label: 'つよい',
    summary: '何局か指して慣れた人に',
    description: '将棋に慣れてきた人向けにゃ。数手先まで読んで、王手や詰みにも気づくにゃ',
    stars: 5,
    maxDepth: 4,
    maxNodes: 7_500,
    qsearchDepth: 8,
    timeMs: 1000,
    temperature: 0,
    margin: 0,
    noise: 60,
    overlook: 0.21,
    overlookRange: 5,
  },
  {
    id: 'totemotsuyoi',
    label: 'とてもつよい',
    summary: '勝ち方が分かってきた人に',
    description: '勝ち方が分かってきた人向けにゃ。見落としはほとんどしないにゃ',
    stars: 6,
    maxDepth: 4,
    maxNodes: 14_000,
    qsearchDepth: 8,
    timeMs: 1000,
    temperature: 0,
    margin: 0,
    noise: 50,
    overlook: 0.1,
    overlookRange: 6,
  },
  {
    id: 'honki',
    label: 'ほんき',
    summary: '級を持っている人に',
    description: '級を持っている人向けにゃ。いちばん深く読むにゃ。手加減なしにゃ',
    stars: 7,
    maxDepth: 8,
    maxNodes: 24_000,
    qsearchDepth: 10,
    timeMs: 1500,
    temperature: 0,
    margin: 0,
    noise: 30,
    overlook: 0,
    overlookRange: 0,
  },
]

export const DEFAULT_CPU_LEVEL: CpuLevelId = 'hajimete'

export function getCpuLevel(id: string | undefined): CpuLevel {
  return CPU_LEVELS.find((level) => level.id === id) ?? CPU_LEVELS[0]
}

export function isCpuLevelId(id: string | undefined): id is CpuLevelId {
  return CPU_LEVELS.some((level) => level.id === id)
}
