/**
 * CPU の強さの段階
 *
 * どの段も同じ探索（engine/search.ts）を使い、次のもので強さを変える。
 * - 読む深さ・読む局面の数（端末の速さで強さが変わらないよう、局面の数で区切る）
 * - 静止探索の手数（駒の取り合いをどこまで読むか）
 * - 気まぐれ（温度・候補の幅 margin）: 最善手からの点数の差に応じた重み付きの乱択。
 *   重みは exp(-(最善 - 点数) / 温度)。根で margin までの手の正確な点数を出すので、margin が広いほど読みは浅くなる。
 *   下の2段で使う（Stockfish の Skill Level と同じ考え方）
 * - 評価のゆらぎ（noise）: 読みは最善手だけに絞り（深く読める）、局面の評価に小さなゆらぎを足す。
 *   駒損や詰みは見落とさないが、形の良し悪しの判断が少し甘くなる。上の3段で使う
 *
 * 局面の数の上限は、Expo Go（JIT なし）のシミュレータで1秒あたり約4万局面読めることから決めている。
 * 実際の手の選び方は chooseMove.ts。
 */

export type CpuLevelId = 'hajimete' | 'yasashii' | 'futsuu' | 'tsuyome' | 'honki'

export interface CpuLevel {
  id: CpuLevelId
  /** 表示名 */
  label: string
  /** 強さ選択に出す説明 */
  description: string
  /** 強さの星（1〜5） */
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
}

export const CPU_LEVELS: readonly CpuLevel[] = [
  {
    id: 'hajimete',
    label: 'はじめて',
    description:
      '駒の動かし方を覚えたばかりの人向けにゃ。気まぐれに指すけど、取れる駒はだいたい取るにゃ',
    stars: 1,
    maxDepth: 1,
    maxNodes: 20_000,
    qsearchDepth: 1,
    timeMs: 300,
    temperature: 300,
    margin: 1000,
    noise: 0,
  },
  {
    id: 'yasashii',
    label: 'やさしい',
    description: 'ルールが分かってきた人向けにゃ。駒をタダで取られないように気をつけるにゃ',
    stars: 2,
    maxDepth: 2,
    maxNodes: 20_000,
    qsearchDepth: 6,
    timeMs: 800,
    temperature: 35,
    margin: 150,
    noise: 0,
  },
  {
    id: 'futsuu',
    label: 'ふつう',
    description: '将棋を覚えたての大人向けにゃ。数手先まで読んで、王手や詰みにも気づくにゃ',
    stars: 3,
    maxDepth: 4,
    maxNodes: 20_000,
    qsearchDepth: 8,
    timeMs: 1000,
    temperature: 0,
    margin: 0,
    noise: 40,
  },
  {
    id: 'tsuyome',
    label: 'つよい',
    description: '将棋になれてきた人向けにゃ。先の先まで読むにゃ。本気でいくにゃ',
    stars: 4,
    maxDepth: 12,
    maxNodes: 35_000,
    qsearchDepth: 10,
    timeMs: 1500,
    temperature: 0,
    margin: 0,
    noise: 25,
  },
  {
    id: 'honki',
    label: 'ほんき',
    description: '級位者向けにゃ。考える時間いっぱいまで深く読むにゃ。手加減なしにゃ',
    stars: 5,
    maxDepth: 16,
    maxNodes: 80_000,
    qsearchDepth: 10,
    timeMs: 2000,
    temperature: 0,
    margin: 0,
    noise: 6,
  },
]

export const DEFAULT_CPU_LEVEL: CpuLevelId = 'hajimete'

export function getCpuLevel(id: string | undefined): CpuLevel {
  return CPU_LEVELS.find((level) => level.id === id) ?? CPU_LEVELS[0]
}

export function isCpuLevelId(id: string | undefined): id is CpuLevelId {
  return CPU_LEVELS.some((level) => level.id === id)
}
