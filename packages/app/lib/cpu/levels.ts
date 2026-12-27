/**
 * CPU の強さの段階
 *
 * どの段も同じ探索（engine/search.ts）を使い、次の4つで強さを変える。
 * - 読む深さ・読む局面の数（端末の速さで強さが変わらないよう、局面の数で区切る）
 * - 静止探索の手数（駒の取り合いをどこまで読むか）
 * - 気まぐれ（温度）: 最善手からの点数の差に応じた重み付きの乱択。重みは exp(-(最善 - 点数) / 温度)
 * - 候補の幅（margin）: 最善からこの点数より悪い手は選ばない
 *
 * 弱い段は、点数の差が小さい手ほど選ばれやすいので「ときどき少し損な手を指す」自然な弱さになる。
 * 大きく損な手（駒をタダで取られる手）は重みがとても小さいので、めったに選ばない。
 * Stockfish の Skill Level（候補手から重み付きで選ぶ）や Lichess の段（深さを浅くする）と同じ考え方。
 *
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
  /** 最善からこの点数より悪い手は選ばない */
  margin: number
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
  },
  {
    id: 'yasashii',
    label: 'やさしい',
    description: 'ルールが分かってきた人向けにゃ。駒をタダで取られないように気をつけるにゃ',
    stars: 2,
    maxDepth: 1,
    maxNodes: 30_000,
    qsearchDepth: 6,
    timeMs: 400,
    temperature: 90,
    margin: 400,
  },
  {
    id: 'futsuu',
    label: 'ふつう',
    description: '何局か指したことがある人向けにゃ。相手の手も読んで、王手や詰みにも気づくにゃ',
    stars: 3,
    maxDepth: 2,
    maxNodes: 20_000,
    qsearchDepth: 8,
    timeMs: 600,
    temperature: 45,
    margin: 250,
  },
  {
    id: 'tsuyome',
    label: 'つよい',
    description: '将棋になれてきた人向けにゃ。3〜4手先まで読むにゃ。本気でいくにゃ',
    stars: 4,
    maxDepth: 4,
    maxNodes: 40_000,
    qsearchDepth: 10,
    timeMs: 900,
    temperature: 10,
    margin: 50,
  },
  {
    id: 'honki',
    label: 'ほんき',
    description: '将棋を知っている大人向けにゃ。考える時間いっぱいまで深く読むにゃ。手加減なしにゃ',
    stars: 5,
    maxDepth: 12,
    maxNodes: 90_000,
    qsearchDepth: 10,
    timeMs: 1000,
    // 毎回同じ将棋にならないよう、ほぼ同じ点数の手からだけ選ぶ
    temperature: 4,
    margin: 12,
  },
]

export const DEFAULT_CPU_LEVEL: CpuLevelId = 'hajimete'

export function getCpuLevel(id: string | undefined): CpuLevel {
  return CPU_LEVELS.find((level) => level.id === id) ?? CPU_LEVELS[0]
}

export function isCpuLevelId(id: string | undefined): id is CpuLevelId {
  return CPU_LEVELS.some((level) => level.id === id)
}
