/**
 * 比較用: 以前の CPU（559fe2b「ねこと対局」を追加した時点）。アプリからは使わない
 * lib/cpu/strength.test.ts で、新しい段と勝率を比べるためだけに残している
 */

/**
 * CPU の強さの段階
 *
 * 段階ごとの「考え方」と「どれくらい気まぐれに選ぶか」をここにまとめる。
 * 実際の手の選び方は chooseMove.ts。
 */

/** 考え方 */
export type CpuThinking =
  /** ほぼ乱択。タダで取れる駒があれば取る */
  | 'random'
  /** 1手読み＋動かした駒がタダで取られないかだけ確かめる */
  | 'safe'
  /** 2手読み: 相手のいちばん得な応手（駒取り・成り・詰み）まで見る */
  | 'twoPly'

export type CpuLevelId = 'hajimete' | 'yasashii' | 'futsuu' | 'tsuyome'

export interface CpuLevel {
  id: CpuLevelId
  /** 表示名 */
  label: string
  /** 強さ選択に出す説明 */
  description: string
  /** 強さの星（1〜4） */
  stars: number
  thinking: CpuThinking
  /**
   * 重み付きの乱択の温度（歩 = 100 の点数に対して）。大きいほど気まぐれ
   * 重みは exp((点数 - 最善の点数) / 温度)
   */
  temperature: number
  /** 最善からこの点数より悪い手は選ばない（null なら制限なし） */
  margin: number | null
  /** 1手で詰ませられるときは必ず詰ませる */
  findsMateInOne: boolean
}

export const CPU_LEVELS: readonly CpuLevel[] = [
  {
    id: 'hajimete',
    label: 'はじめて',
    description: 'ほとんど気まぐれに指すにゃ。駒がタダで取れるときだけ取るにゃ',
    stars: 1,
    thinking: 'random',
    temperature: 0,
    margin: null,
    findsMateInOne: false,
  },
  {
    id: 'yasashii',
    label: 'やさしい',
    description: '駒をタダで取られないようにするけど、けっこう気まぐれにゃ',
    stars: 2,
    thinking: 'safe',
    temperature: 150,
    margin: null,
    findsMateInOne: true,
  },
  {
    id: 'futsuu',
    label: 'ふつう',
    description: '動かした駒をタダで取られないように、ちゃんと考えて指すにゃ',
    stars: 3,
    thinking: 'safe',
    temperature: 40,
    margin: 300,
    findsMateInOne: true,
  },
  {
    id: 'tsuyome',
    label: 'つよめ',
    description: '相手の次の手まで読むにゃ。本気でいくにゃ',
    stars: 4,
    thinking: 'twoPly',
    temperature: 20,
    margin: 150,
    findsMateInOne: true,
  },
]

export const DEFAULT_CPU_LEVEL: CpuLevelId = 'hajimete'

export function getCpuLevel(id: string | undefined): CpuLevel {
  return CPU_LEVELS.find((level) => level.id === id) ?? CPU_LEVELS[0]
}

export function isCpuLevelId(id: string | undefined): id is CpuLevelId {
  return CPU_LEVELS.some((level) => level.id === id)
}
