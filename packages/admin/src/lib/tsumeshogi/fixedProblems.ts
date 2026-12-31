/**
 * 余詰・無駄合があったので直した詰将棋の初期データ（packages/api/prisma/seed.ts の各手数の第1〜10問）
 *
 * - moved: 駒を1つ動かして余詰を消した。作意（正解の手順）はそのまま
 * - replaced: 駒を1つ動かすだけでは直せなかったので、元データから同じ手数・同じくらいの簡単さの問題に差し替えた
 * - solution: 局面はそのままで、正解手順を詰将棋のルールどおりの手順にした
 *
 * 確かめ方は2通り（fixedProblems.test.ts）: 管理画面の確かめ（verify.ts。アプリの将棋エンジンと、
 * 無駄合を数えない読み ruleSolver.ts）と、総当たり（bruteForce.ts の analyzeRuleBrute）。
 * 本番に入れるときの取り込みファイルは packages/api/scripts/tsumeshogi/output/fixes/seed-fixes-2026-12-31.json。
 * 判定の表は docs/designs/tsumeshogi-admin.md の「余詰・無駄合の見直し」。
 */

export interface FixedProblem {
  moveCount: number
  /** 手数ごとの何問目か */
  problemNumber: number
  kind: 'moved' | 'replaced' | 'solution'
  /** 直す前の問題（詰将棋のルールで見たとき） */
  reason: string
  /** 何を変えたか */
  change: string
  before: string
  /** 直す前の手順（将棋エンジンの手順） */
  beforeLine: string[]
  after: string
  /** 直したあとの正解手順（USI） */
  solution: string[]
}

export const FIXED_SEED_PROBLEMS: FixedProblem[] = [
  {
    moveCount: 3,
    problemNumber: 3,
    kind: 'moved',
    reason: '1手目に余詰（▲５一龍）',
    change: '後手の銀を６六から４一へ（龍が５一へ行けなくなる。▲４一龍は銀を取る手になる）',
    before: 'l5+R1l/4kS3/p4pnpp/2Pppb3/6p1P/P2s5/NP2+nPPR1/2+bS2GK1/L6NL b 3GSP4p',
    beforeLine: ['3a4a', '5b6c', 'G*7c'],
    after: 'l4s+R1l/4kS3/p4pnpp/2Pppb3/6p1P/P8/NP2+nPPR1/2+bS2GK1/L6NL b 3GSP4p',
    solution: ['3a4a', '5b6c', 'G*7c'],
  },
  {
    moveCount: 3,
    problemNumber: 4,
    kind: 'moved',
    reason: '1手目に余詰（▲５三銀打）',
    change: '先手の飛車を３六から２六へ（▲５三銀打には△４三玉で逃れる）',
    before: 'lR5nl/5k1b1/2gp3p1/2s1p1P2/p4N2p/P3PpR2/1PPP1P2P/2G1K2s1/LN6L b GSN2Pbgs2p',
    beforeLine: ['G*5c', '4b3b', 'S*4c'],
    after: 'lR5nl/5k1b1/2gp3p1/2s1p1P2/p4N2p/P3Pp1R1/1PPP1P2P/2G1K2s1/LN6L b GSN2Pbgs2p',
    solution: ['G*5c', '4b3b', 'S*4c'],
  },
  {
    moveCount: 3,
    problemNumber: 5,
    kind: 'moved',
    reason: '1手目に余詰（▲７二龍）',
    change: '後手の歩を９三から８三へ',
    before: 'l1+R5l/2pS5/p2pp+P1pp/2k3p2/2N4P1/PP2R1P1P/2+pPP1N2/2GSG1bs1/LN1K4L b 2GSNPbp',
    beforeLine: ['G*8e', '7d6e', 'G*5e'],
    after: 'l1+R5l/2pS5/1p1pp+P1pp/2k3p2/2N4P1/PP2R1P1P/2+pPP1N2/2GSG1bs1/LN1K4L b 2GSNPbp',
    solution: ['G*8e', '7d6e', 'G*5e'],
  },
  {
    moveCount: 3,
    problemNumber: 9,
    kind: 'moved',
    reason: '1手目に余詰（▲２一角打）',
    change: '後手の歩を２三から２四へ（▲２一角打には△２三玉で逃れる）',
    before: '3g2S1l/3s2k2/3ppplpp/2p3R2/rP7/1LP1P2P1/N2P1P2P/2GSG4/3KN2NL b BG4Pbsnp',
    beforeLine: ['B*4a', '3b4a', 'G*4b'],
    after: '3g2S1l/3s2k2/3pppl1p/2p3Rp1/rP7/1LP1P2P1/N2P1P2P/2GSG4/3KN2NL b BG4Pbsnp',
    solution: ['B*4a', '3b4a', 'G*4b'],
  },
  {
    moveCount: 5,
    problemNumber: 3,
    kind: 'replaced',
    reason: '3手目に余詰（▲４二角成・▲４四金打）',
    change: '別の問題に差し替え（簡単さの目安 16.07 → 16.07。元データ mate5.sfen の 265841 行目）',
    before: 'ln1+P1GBnl/s8/p1p1p1kpp/3P2p2/5p3/Pp3PPP1/1P1SP3P/2R6/1N1GKG1NL b BGLr2sp',
    beforeLine: ['B*2b', '3c4c', '4a4b', '4c5d', 'G*5e'],
    after: 'l2g4l/4s1+R+B1/2k1+Bp3/p1ppp1p1p/3n5/PPP1PPP1P/2GPG1N2/2K2+n3/LN4s1L b RGSPs2p',
    solution: ['S*8d', '7c8d', 'R*8e', '8d7c', 'G*8c'],
  },
  {
    moveCount: 5,
    problemNumber: 4,
    kind: 'moved',
    reason: '1手目に余詰（▲５四飛打・▲５四金打・▲４四金打 ほか1手）',
    change: '後手の桂を８一から６二へ',
    before: 'ln1s3nl/1+S4+B2/p1p1k2pp/3p2P2/7P1/P1Pnpp1R1/1P1P+lP2P/2G1G4/L1SKP2N+b b R2GPsp',
    beforeLine: ['R*4c', '5c5d', 'G*4e', '5d6e', 'G*7e'],
    after: 'l2s3nl/1+S1n2+B2/p1p1k2pp/3p2P2/7P1/P1Pnpp1R1/1P1P+lP2P/2G1G4/L1SKP2N+b b R2GPsp',
    solution: ['R*4c', '5c5d', 'G*4e', '5d6e', 'G*7e'],
  },
  {
    moveCount: 5,
    problemNumber: 5,
    kind: 'replaced',
    reason:
      '1手目に余詰（▲７二角打・▲７二金打・▲７二銀打 ほか10手）、3手目に余詰（▲７二馬・▲６一金打・▲５一角打 ほか4手）',
    change: '別の問題に差し替え（簡単さの目安 18.16 → 18.37。元データ mate5.sfen の 909142 行目）',
    before: 'ln1k1g3/5s3/p1p1pp1pp/3p5/5+Bp2/2P2PPP1/P3S+n2P/2G3+l2/+p3K3L b RBG2SNL2Prgnp',
    beforeLine: ['R*7a', '6a6b', '7a7b+', '6b5a', 'G*6a'],
    after: '1p6l/p1bsgk3/3p3Np/2+RlppPp1/9/2P2S2P/1PSP+nP1n1/2G6/1NKG2+l1L b RBGS5p',
    solution: ['G*3c', '4b5c', 'B*3a', '5b4b', '3a4b+'],
  },
  {
    moveCount: 5,
    problemNumber: 6,
    kind: 'moved',
    reason: '1手目に余詰（▲８五飛打）',
    change: '後手の角を１五から７四へ',
    before: 'ln1G3nl/1ks1n+PR2/p1pp4p/5ppp1/8b/1P2p4/PGPPP+s2P/1B7/LNSK1G2L b RGSP2p',
    beforeLine: ['R*8d', '7b8c', 'S*7a', '8b7b', '6a6b'],
    after: 'ln1G3nl/1ks1n+PR2/p1pp4p/2b2ppp1/9/1P2p4/PGPPP+s2P/1B7/LNSK1G2L b RGSP2p',
    solution: ['R*8d', '7b8c', 'S*7a', '8b7b', '6a6b'],
  },
  {
    moveCount: 5,
    problemNumber: 8,
    kind: 'replaced',
    reason: '3手目に余詰（▲９二銀打・▲７二銀打・▲９五桂打）',
    change: '別の問題に差し替え（簡単さの目安 15.08 → 15.06。元データ mate5.sfen の 763630 行目）',
    before: '1n4R1l/2k3GR1/p1sp1pg2/1p2+B1p1p/2P6/P1pL5/1PNsPPP1P/4g1S2/Lb3GKNL b SN4P',
    beforeLine: ['5d6c', '7b8c', '3a8a+', '8c9d', '6c7b'],
    after: 'n7l/1Kn6/2p1l3p/2N1l2+R1/nGP2Pp2/1P1PP+rk1S/P2GG3P/1+p3g1p1/8L b S2P2b2s4p',
    solution: ['P*3g', '3f4e', 'S*3d', '4e4d', '2d3c'],
  },
  {
    moveCount: 5,
    problemNumber: 10,
    kind: 'moved',
    reason: '1手目に余詰（▲６四馬・▲８三銀打・▲６三銀打 ほか2手）、3手目に余詰（▲６四金打）',
    change: '後手の桂を４二から６二へ',
    before: 'ln1+R3+Pl/5n3/4pp3/p1k5p/bp7/7p1/PP+pPPP+B1P/5K3/LN1G1G2L b R2G2S3P2snp',
    beforeLine: ['6a7b', '8a7c', 'R*6d', '7d7e', 'G*6f'],
    after: 'ln1+R3+Pl/3n5/4pp3/p1k5p/bp7/7p1/PP+pPPP+B1P/5K3/LN1G1G2L b R2G2S3P2snp',
    solution: ['6a7b', '8a7c', 'R*6d', '7d7e', 'G*6f'],
  },
  {
    moveCount: 7,
    problemNumber: 1,
    kind: 'replaced',
    reason: '無駄合を数えないと5手で詰む（▲２二角成 △２四玉 ▲３二馬 △１三玉 ▲２二龍）',
    change: '別の問題に差し替え（簡単さの目安 16.09 → 16.08。元データ mate7.sfen の 255262 行目）',
    before: 'ln1g2B+Rl/2s6/pPppppk2/6p1p/9/4P1P1P/P1PPSP3/3+psK3/L+r3G1NL b SNb2gn2p',
    beforeLine: ['3a2b+', '3c2d', '2b3b', 'B*2b', '2a2b', 'G*2c', '2b2c'],
    after: 'lk2+P3l/1+rp+R5/2np5/p1N1s3p/9/3P1pS1P/P1P1P1N2/2+bSKG3/LN6L b BG2P2gs5p',
    solution: ['G*7a', '8a9b', '7d8b+', '9b8b', '6b7b', '8b9c', 'R*8c'],
  },
  {
    moveCount: 7,
    problemNumber: 2,
    kind: 'moved',
    reason: '3手目に余詰（▲６二金打）',
    change: '後手の香を９一から５二へ',
    before: 'l6nl/3k2+B2/p1n1g2pp/2G1ppp2/2P2N1P1/3P2P1P/Ps1GP4/1+rSK2R2/LN6L b G3Pb2s2p',
    beforeLine: ['4e5c+', '6b7a', '5c6b', '7a6b', 'G*6c', '6b5a', 'G*6b'],
    after: '7nl/3kl1+B2/p1n1g2pp/2G1ppp2/2P2N1P1/3P2P1P/Ps1GP4/1+rSK2R2/LN6L b G3Pb2s2p',
    solution: ['4e5c+', '6b7a', '5c6b', '7a6b', 'G*6c', '6b5a', 'G*6b'],
  },
  {
    moveCount: 7,
    problemNumber: 4,
    kind: 'replaced',
    reason: '1手目に余詰（▲７二銀打）、5手目に余詰（▲８三銀打・▲８四桂打）',
    change: '別の問題に差し替え（簡単さの目安 16.11 → 16.11。元データ mate7.sfen の 161554 行目）',
    before: 'l1gks1gnl/3s5/p1S1pp3/2+Bp4p/1p2P4/P1PP1P1P1/1P6P/1BKG5/LN4+rNL b GSN4Pr',
    beforeLine: ['G*7b', '7a7b', '7c7b+', '6a7b', 'G*8c', '7b6a', 'S*7b'],
    after: 'lns2k3/4r4/p1ppp+BP1l/7p1/5p2p/PPP4P1/2N1PPG1P/1SG1K2b1/L4G1NL b GSNrs3p',
    solution: ['S*4b', '5b4b', '3c3b+', '4b3b', 'N*3c', '3b3c', 'G*4b'],
  },
  {
    moveCount: 7,
    problemNumber: 7,
    kind: 'moved',
    reason: '1手目に余詰（▲６三銀打）',
    change: '後手の歩を５三から５四へ',
    before: '1ng2p1S1/4kg2+R/pBp1psnpp/3P2p2/9/2n1PPPP1/PP2l3P/1+p3LG2/6KNL b RGSPbslp',
    beforeLine: ['G*6c', '5b5a', 'R*6a', '7a6a', '8c6a+', '5a6a', 'G*6b'],
    after: '1ng2p1S1/4kg2+R/pBp2snpp/3Pp1p2/9/2n1PPPP1/PP2l3P/1+p3LG2/6KNL b RGSPbslp',
    solution: ['G*6c', '5b5a', 'R*6a', '7a6a', '8c6a+', '5a6a', 'G*6b'],
  },
  {
    moveCount: 7,
    problemNumber: 8,
    kind: 'replaced',
    reason: '5手目に余詰（▲７三桂打）',
    change: '別の問題に差し替え（簡単さの目安 11.46 → 11.46。元データ mate7.sfen の 752117 行目）',
    before: '2s1kg2l/1p3g1P1/+R1Npps+B1p/3l1lp2/p8/2P1P1P2/PPNP1SN1P/1+bS1G2R1/1+p1K4L b GN3P',
    beforeLine: ['7c6a+', '5a6a', '9c6c', '7a6b', 'G*7b', '6a5a', '7b6b'],
    after: '2G2s2l/3s3gk/5p1Pp/3pS1Pp1/l3K1p2/4P4/P1P1bP2P/+p2P5/2r2G1+nL b S2NPrbgnl3p',
    solution: ['2c2b+', '1b2b', 'G*3c', '2b1b', 'S*2c', '1b2a', '3c2b'],
  },
  {
    moveCount: 7,
    problemNumber: 9,
    kind: 'moved',
    reason: '3手目に余詰（▲８二飛打・▲７二飛打）',
    change: '後手の歩を６三から８三へ',
    before: 'ln1B1k3/5r3/p2pp+Pgs1/2ps3pl/P4+bp2/1PP2n3/1G1PP2R1/2SK5/LN7 b GLgsn6p',
    beforeLine: ['4c4b', '4a4b', 'R*6b', '4b3a', 'G*2b', '3a4a', '6a5b+'],
    after: 'ln1B1k3/5r3/pp2p+Pgs1/2ps3pl/P4+bp2/1PP2n3/1G1PP2R1/2SK5/LN7 b GLgsn6p',
    solution: ['4c4b', '4a4b', 'R*6b', '4b3a', 'G*2b', '3a4a', '6a5b+'],
  },
  {
    moveCount: 7,
    problemNumber: 10,
    kind: 'solution',
    reason: '2手目 △３三玉 より △４三玉 のほうが長く粘る（無駄合を数えないとき）',
    change: '局面はそのまま。正解手順をルールどおりの手順にする',
    before: 'l2+R4l/6ks1/3sg2pp/p1pbp1p2/3pbp1P1/2P2PN2/P3G1P1P/4GKSR1/LN5NL b GSPn3p',
    beforeLine: ['S*2a', '3b3c', 'G*3b', '3c4c', '6a4a', 'N*4b', '4a4b'],
    after: 'l2+R4l/6ks1/3sg2pp/p1pbp1p2/3pbp1P1/2P2PN2/P3G1P1P/4GKSR1/LN5NL b GSPn3p',
    solution: ['S*2a', '3b4c', '6a4a', 'N*4b', 'G*3c', '2b3c', '2a3b'],
  },
]
