/**
 * 余詰があったので直した3手詰め（もとは packages/api/prisma/seed.ts の3手詰め 第3・4・9問）
 *
 * 駒を1つ動かして余詰を消し、作意（正解の手順）はそのまま。
 * 確かめ方は2通り（fixedProblems.test.ts）: 将棋エンジンの探索（verify.ts）と、総当たり（bruteForce.ts）。
 * 判定の表は docs/designs/tsumeshogi-admin.md の「余詰を直した3手詰め」。
 */

export interface FixedProblem {
  /** 3手詰めの何問目だったか */
  problemNumber: number
  before: string
  after: string
  /** 何を変えたか */
  change: string
  /** 作意（USI） */
  solution: string[]
  /** もとの余詰（初手） */
  removedAlternative: string
}

export const FIXED_MATE3: FixedProblem[] = [
  {
    problemNumber: 3,
    before: 'l5+R1l/4kS3/p4pnpp/2Pppb3/6p1P/P2s5/NP2+nPPR1/2+bS2GK1/L6NL b 3GSP4p',
    after: 'l4s+R1l/4kS3/p4pnpp/2Pppb3/6p1P/P8/NP2+nPPR1/2+bS2GK1/L6NL b 3GSP4p',
    change: '後手の銀を６六から４一へ（龍が５一へ行けなくなる。▲４一龍は銀を取る手になる）',
    solution: ['3a4a', '5b6c', 'G*7c'],
    removedAlternative: '3a5a',
  },
  {
    problemNumber: 4,
    before: 'lR5nl/5k1b1/2gp3p1/2s1p1P2/p4N2p/P3PpR2/1PPP1P2P/2G1K2s1/LN6L b GSN2Pbgs2p',
    after: 'lR5nl/5k1b1/2gp3p1/2s1p1P2/p4N2p/P3Pp1R1/1PPP1P2P/2G1K2s1/LN6L b GSN2Pbgs2p',
    change: '先手の飛車を３六から２六へ（▲５三銀打には△４三玉で逃れる）',
    solution: ['G*5c', '4b3b', 'S*4c'],
    removedAlternative: 'S*5c',
  },
  {
    problemNumber: 9,
    before: '3g2S1l/3s2k2/3ppplpp/2p3R2/rP7/1LP1P2P1/N2P1P2P/2GSG4/3KN2NL b BG4Pbsnp',
    after: '3g2S1l/3s2k2/3pppl1p/2p3Rp1/rP7/1LP1P2P1/N2P1P2P/2GSG4/3KN2NL b BG4Pbsnp',
    change: '後手の歩を２三から２四へ（▲２一角打には△２三玉で逃れる）',
    solution: ['B*4a', '3b4a', 'G*4b'],
    removedAlternative: 'B*2a',
  },
]
