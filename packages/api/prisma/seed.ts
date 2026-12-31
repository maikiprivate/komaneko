/**
 * シードデータ投入スクリプト
 */
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/shared/utils/password.js'

const prisma = new PrismaClient()

// 環境変数から管理者情報を取得
const ADMIN_EMAIL = process.env.ADMIN_EMAIL
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD

/**
 * パスワードがルールに従っているかチェック
 * - 8文字以上
 * - 小文字を含む
 * - 大文字を含む
 * - 数字を含む
 */
function validatePassword(password: string): boolean {
  if (password.length < 8) return false
  if (!/[a-z]/.test(password)) return false
  if (!/[A-Z]/.test(password)) return false
  if (!/[0-9]/.test(password)) return false
  return true
}

// データソース: /Users/maikishinbo/Documents/ソースコード/mate3_5_7_9_11
// 先手番（b）のみを選択
// solution は直した問題だけ（ほかは空。管理画面の確かめでは将棋エンジンの手順に沿って調べる）
const tsumeshogiProblems: { sfen: string; moveCount: number; status: string; solution?: string[] }[] = [
  // 3手詰め（10問）
  { sfen: 'lns+R4l/1p1p5/p1pkppB1p/6p2/1R7/6P1P/P1PPnPS2/2+b1G1g2/L3K1sNL b 2GS3Pnp', moveCount: 3, status: 'published' },
  { sfen: 'lnsG5/4g4/prpp1p1pp/1p4p2/4+B3k/2P1P4/P+b1PSP1LP/4K2SL/2G2G1r1 b SP3nl3p', moveCount: 3, status: 'published' },
  // 余詰（初手 ▲５一龍）があったので、後手の銀を６六から４一へ動かした（もと: l5+R1l/4kS3/p4pnpp/2Pppb3/6p1P/P2s5/NP2+nPPR1/2+bS2GK1/L6NL b 3GSP4p）
  { sfen: 'l4s+R1l/4kS3/p4pnpp/2Pppb3/6p1P/P8/NP2+nPPR1/2+bS2GK1/L6NL b 3GSP4p', moveCount: 3, status: 'published', solution: ['3a4a', '5b6c', 'G*7c'] },
  // 余詰（初手 ▲５三銀打）があったので、先手の飛車を３六から２六へ動かした（もと: lR5nl/5k1b1/2gp3p1/2s1p1P2/p4N2p/P3PpR2/1PPP1P2P/2G1K2s1/LN6L b GSN2Pbgs2p）
  { sfen: 'lR5nl/5k1b1/2gp3p1/2s1p1P2/p4N2p/P3Pp1R1/1PPP1P2P/2G1K2s1/LN6L b GSN2Pbgs2p', moveCount: 3, status: 'published', solution: ['G*5c', '4b3b', 'S*4c'] },
  // 1手目に余詰（▲７二龍）があったので、後手の歩を９三から８三へ動かした（もと: l1+R5l/2pS5/p2pp+P1pp/2k3p2/2N4P1/PP2R1P1P/2+pPP1N2/2GSG1bs1/LN1K4L b 2GSNPbp）
  { sfen: 'l1+R5l/2pS5/1p1pp+P1pp/2k3p2/2N4P1/PP2R1P1P/2+pPP1N2/2GSG1bs1/LN1K4L b 2GSNPbp', moveCount: 3, status: 'published', solution: ['G*8e', '7d6e', 'G*5e'] },
  { sfen: 'lnsg4l/1r1b5/p1pp1+N1+R1/4p3p/9/P3SSk2/NpPPPPg1P/2GK5/L1S4NL b 2Pbg4p', moveCount: 3, status: 'published' },
  { sfen: 'l3k2G1/1+B4gPl/n2+Nppsp1/pP2R2bp/9/Pps1P1N1P/2GG1P3/3S5/LNK5L b R6Ps', moveCount: 3, status: 'published' },
  { sfen: 'lnkgp1+R1l/1rs4+P1/p1ppG2p1/4N3p/3S5/P7P/2+lPP4/2G1KP3/L1S4+b1 b BN2Pgsn4p', moveCount: 3, status: 'published' },
  // 余詰（初手 ▲２一角打）があったので、後手の歩を２三から２四へ動かした（もと: 3g2S1l/3s2k2/3ppplpp/2p3R2/rP7/1LP1P2P1/N2P1P2P/2GSG4/3KN2NL b BG4Pbsnp）
  { sfen: '3g2S1l/3s2k2/3pppl1p/2p3Rp1/rP7/1LP1P2P1/N2P1P2P/2GSG4/3KN2NL b BG4Pbsnp', moveCount: 3, status: 'published', solution: ['B*4a', '3b4a', 'G*4b'] },
  { sfen: 'l1G1k2nl/2Rs2+R2/pp2bp2p/4p1p2/1n1p1N2P/4P1P2/PPG1SP3/2p1G4/LN1K1s2L b 3Pbgsp', moveCount: 3, status: 'published' },

  // 5手詰め（10問）
  { sfen: 'ln5+Pl/3s1kg+R1/p2ppl2p/2ps1Bp2/P8/2P3P1P/N2gP4/5KS2/L+r3G1N+b b GS3Pn3p', moveCount: 5, status: 'published' },
  { sfen: 'l3k3l/1r1sg1B2/3p2+R1p/2p1pN2P/9/pPP1PP3/3PK1P2/2G1sg3/LNS2+n1NL b 5Pbgsp', moveCount: 5, status: 'published' },
  // 3手目に余詰（▲４二角成・▲４四金打）があったので、別の問題に差し替え（簡単さの目安 16.07 → 16.07。元データ mate5.sfen の 265841 行目）（もと: ln1+P1GBnl/s8/p1p1p1kpp/3P2p2/5p3/Pp3PPP1/1P1SP3P/2R6/1N1GKG1NL b BGLr2sp）
  { sfen: 'l2g4l/4s1+R+B1/2k1+Bp3/p1ppp1p1p/3n5/PPP1PPP1P/2GPG1N2/2K2+n3/LN4s1L b RGSPs2p', moveCount: 5, status: 'published', solution: ['S*8d', '7c8d', 'R*8e', '8d7c', 'G*8c'] },
  // 1手目に余詰（▲５四飛打・▲５四金打・▲４四金打 ほか1手）があったので、後手の桂を８一から６二へ動かした（もと: ln1s3nl/1+S4+B2/p1p1k2pp/3p2P2/7P1/P1Pnpp1R1/1P1P+lP2P/2G1G4/L1SKP2N+b b R2GPsp）
  { sfen: 'l2s3nl/1+S1n2+B2/p1p1k2pp/3p2P2/7P1/P1Pnpp1R1/1P1P+lP2P/2G1G4/L1SKP2N+b b R2GPsp', moveCount: 5, status: 'published', solution: ['R*4c', '5c5d', 'G*4e', '5d6e', 'G*7e'] },
  // 1手目に余詰（▲７二角打・▲７二金打・▲７二銀打 ほか10手）、3手目に余詰（▲７二馬・▲６一金打・▲５一角打 ほか4手）があったので、別の問題に差し替え（簡単さの目安 18.16 → 18.37。元データ mate5.sfen の 909142 行目）（もと: ln1k1g3/5s3/p1p1pp1pp/3p5/5+Bp2/2P2PPP1/P3S+n2P/2G3+l2/+p3K3L b RBG2SNL2Prgnp）
  { sfen: '1p6l/p1bsgk3/3p3Np/2+RlppPp1/9/2P2S2P/1PSP+nP1n1/2G6/1NKG2+l1L b RBGS5p', moveCount: 5, status: 'published', solution: ['G*3c', '4b5c', 'B*3a', '5b4b', '3a4b+'] },
  // 1手目に余詰（▲８五飛打）があったので、後手の角を１五から７四へ動かした（もと: ln1G3nl/1ks1n+PR2/p1pp4p/5ppp1/8b/1P2p4/PGPPP+s2P/1B7/LNSK1G2L b RGSP2p）
  { sfen: 'ln1G3nl/1ks1n+PR2/p1pp4p/2b2ppp1/9/1P2p4/PGPPP+s2P/1B7/LNSK1G2L b RGSP2p', moveCount: 5, status: 'published', solution: ['R*8d', '7b8c', 'S*7a', '8b7b', '6a6b'] },
  { sfen: 'l5g1+R/3g1s3/p2p1p1k1/1r2p1Npp/3P+bPL2/1b4P1P/P+n2PS3/4GGL2/LN3K1P1 b SN3Ps2p', moveCount: 5, status: 'published' },
  // 3手目に余詰（▲９二銀打・▲７二銀打・▲９五桂打）があったので、別の問題に差し替え（簡単さの目安 15.08 → 15.06。元データ mate5.sfen の 763630 行目）（もと: 1n4R1l/2k3GR1/p1sp1pg2/1p2+B1p1p/2P6/P1pL5/1PNsPPP1P/4g1S2/Lb3GKNL b SN4P）
  { sfen: 'n7l/1Kn6/2p1l3p/2N1l2+R1/nGP2Pp2/1P1PP+rk1S/P2GG3P/1+p3g1p1/8L b S2P2b2s4p', moveCount: 5, status: 'published', solution: ['P*3g', '3f4e', 'S*3d', '4e4d', '2d3c'] },
  { sfen: 'lnr2k1nl/6gp1/pl2S3p/2p1p1p2/1P1N1P1N1/P2S1pP1P/3P5/1+p1SG2B1/L1PK5 b BGPrgs2p', moveCount: 5, status: 'published' },
  // 1手目に余詰（▲６四馬・▲８三銀打・▲６三銀打 ほか2手）、3手目に余詰（▲６四金打）があったので、後手の桂を４二から６二へ動かした（もと: ln1+R3+Pl/5n3/4pp3/p1k5p/bp7/7p1/PP+pPPP+B1P/5K3/LN1G1G2L b R2G2S3P2snp）
  { sfen: 'ln1+R3+Pl/3n5/4pp3/p1k5p/bp7/7p1/PP+pPPP+B1P/5K3/LN1G1G2L b R2G2S3P2snp', moveCount: 5, status: 'published', solution: ['6a7b', '8a7c', 'R*6d', '7d7e', 'G*6f'] },

  // 7手詰め（10問）
  // 第10問は局面はそのままで、正解手順を入れた（アプリの将棋エンジンは △３三玉 と △４三玉 を同じ長さと読むが、
  // △３三玉 の筋は無駄合があるので、詰将棋のルールでは △４三玉 がいちばん長く粘る）
  // 無駄合を数えないと5手で詰む（▲２二角成 △２四玉 ▲３二馬 △１三玉 ▲２二龍）ので、別の問題に差し替え（簡単さの目安 16.09 → 16.08。元データ mate7.sfen の 255262 行目）（もと: ln1g2B+Rl/2s6/pPppppk2/6p1p/9/4P1P1P/P1PPSP3/3+psK3/L+r3G1NL b SNb2gn2p）
  { sfen: 'lk2+P3l/1+rp+R5/2np5/p1N1s3p/9/3P1pS1P/P1P1P1N2/2+bSKG3/LN6L b BG2P2gs5p', moveCount: 7, status: 'published', solution: ['G*7a', '8a9b', '7d8b+', '9b8b', '6b7b', '8b9c', 'R*8c'] },
  // 3手目に余詰（▲６二金打）があったので、後手の香を９一から５二へ動かした（もと: l6nl/3k2+B2/p1n1g2pp/2G1ppp2/2P2N1P1/3P2P1P/Ps1GP4/1+rSK2R2/LN6L b G3Pb2s2p）
  { sfen: '7nl/3kl1+B2/p1n1g2pp/2G1ppp2/2P2N1P1/3P2P1P/Ps1GP4/1+rSK2R2/LN6L b G3Pb2s2p', moveCount: 7, status: 'published', solution: ['4e5c+', '6b7a', '5c6b', '7a6b', 'G*6c', '6b5a', 'G*6b'] },
  { sfen: '3g4l/+R1sg2S2/p1npk1s+Rp/2pb2p2/4g2N1/1p7/P1PP1PP1P/1P1S5/LNK2G1+lL b N3Pb2p', moveCount: 7, status: 'published' },
  // 1手目に余詰（▲７二銀打）、5手目に余詰（▲８三銀打・▲８四桂打）があったので、別の問題に差し替え（簡単さの目安 16.11 → 16.11。元データ mate7.sfen の 161554 行目）（もと: l1gks1gnl/3s5/p1S1pp3/2+Bp4p/1p2P4/P1PP1P1P1/1P6P/1BKG5/LN4+rNL b GSN4Pr）
  { sfen: 'lns2k3/4r4/p1ppp+BP1l/7p1/5p2p/PPP4P1/2N1PPG1P/1SG1K2b1/L4G1NL b GSNrs3p', moveCount: 7, status: 'published', solution: ['S*4b', '5b4b', '3c3b+', '4b3b', 'N*3c', '3b3c', 'G*4b'] },
  { sfen: 'ln2+Rg1nl/5g1k1/p2+B1p1gp/4p2R1/2pK2p2/P3P1P1P/3+b1PN2/5S3/L7L b 2SN7Pgs', moveCount: 7, status: 'published' },
  { sfen: 'lnsg1+R2l/k3+P4/pP1p4p/1G2p1p2/1N+B6/P1P1lg3/2+bP1PP1P/1p3S3/K4G1NL b 3Pr2snp', moveCount: 7, status: 'published' },
  // 1手目に余詰（▲６三銀打）があったので、後手の歩を５三から５四へ動かした（もと: 1ng2p1S1/4kg2+R/pBp1psnpp/3P2p2/9/2n1PPPP1/PP2l3P/1+p3LG2/6KNL b RGSPbslp）
  { sfen: '1ng2p1S1/4kg2+R/pBp2snpp/3Pp1p2/9/2n1PPPP1/PP2l3P/1+p3LG2/6KNL b RGSPbslp', moveCount: 7, status: 'published', solution: ['G*6c', '5b5a', 'R*6a', '7a6a', '8c6a+', '5a6a', 'G*6b'] },
  // 5手目に余詰（▲７三桂打）があったので、別の問題に差し替え（簡単さの目安 11.46 → 11.46。元データ mate7.sfen の 752117 行目）（もと: 2s1kg2l/1p3g1P1/+R1Npps+B1p/3l1lp2/p8/2P1P1P2/PPNP1SN1P/1+bS1G2R1/1+p1K4L b GN3P）
  { sfen: '2G2s2l/3s3gk/5p1Pp/3pS1Pp1/l3K1p2/4P4/P1P1bP2P/+p2P5/2r2G1+nL b S2NPrbgnl3p', moveCount: 7, status: 'published', solution: ['2c2b+', '1b2b', 'G*3c', '2b1b', 'S*2c', '1b2a', '3c2b'] },
  // 3手目に余詰（▲８二飛打・▲７二飛打）があったので、後手の歩を６三から８三へ動かした（もと: ln1B1k3/5r3/p2pp+Pgs1/2ps3pl/P4+bp2/1PP2n3/1G1PP2R1/2SK5/LN7 b GLgsn6p）
  { sfen: 'ln1B1k3/5r3/pp2p+Pgs1/2ps3pl/P4+bp2/1PP2n3/1G1PP2R1/2SK5/LN7 b GLgsn6p', moveCount: 7, status: 'published', solution: ['4c4b', '4a4b', 'R*6b', '4b3a', 'G*2b', '3a4a', '6a5b+'] },
  { sfen: 'l2+R4l/6ks1/3sg2pp/p1pbp1p2/3pbp1P1/2P2PN2/P3G1P1P/4GKSR1/LN5NL b GSPn3p', moveCount: 7, status: 'published', solution: ['S*2a', '3b4c', '6a4a', 'N*4b', 'G*3c', '2b3c', '2a3b'] },
]

async function main() {
  console.log('Seeding database...')

  // ========== 管理者アカウント ==========
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    if (!validatePassword(ADMIN_PASSWORD)) {
      console.error('ADMIN_PASSWORD does not meet requirements:')
      console.error('  - At least 8 characters')
      console.error('  - At least one lowercase letter')
      console.error('  - At least one uppercase letter')
      console.error('  - At least one number')
      process.exit(1)
    }

    const existingAdmin = await prisma.user.findUnique({
      where: { email: ADMIN_EMAIL },
    })

    if (existingAdmin) {
      // 既存のアカウントを管理者に更新
      await prisma.user.update({
        where: { email: ADMIN_EMAIL },
        data: { role: 'admin' },
      })
      console.log(`Updated existing user to admin: ${ADMIN_EMAIL}`)
    } else {
      // 新規作成
      const passwordHash = await hashPassword(ADMIN_PASSWORD)
      await prisma.user.create({
        data: {
          email: ADMIN_EMAIL,
          username: 'admin',
          passwordHash,
          isAnonymous: false,
          role: 'admin',
        },
      })
      console.log(`Created admin user: ${ADMIN_EMAIL}`)
    }
  } else {
    console.log('Skipping admin creation (ADMIN_EMAIL or ADMIN_PASSWORD not set)')
  }

  // ========== 詰将棋データ ==========
  // SFEN照合でupsert（既存IDを保持し、学習記録との整合性を維持）
  // 注意: 3手詰めの第3・4・5・9問、5手詰めの第3・4・5・6・8・10問、7手詰めの第1・2・4・7・8・9問は
  // SFEN を直した（余詰・無駄合。コメントの「もと」が前の SFEN）。前の SFEN が入っている DB でこのまま流すと、
  // 直した問題が別の問題として足される。先に直しておくこと（docs/designs/tsumeshogi-admin.md の「本番の直し方」）
  let created = 0
  let skipped = 0

  // 手数ごとの現在の最大問題番号を取得
  const maxNumbers = await prisma.tsumeshogi.groupBy({
    by: ['moveCount'],
    _max: { problemNumber: true },
  })
  const maxNumberByMoveCount = new Map(
    maxNumbers.map((m) => [m.moveCount, m._max.problemNumber ?? 0])
  )

  for (const problem of tsumeshogiProblems) {
    const existing = await prisma.tsumeshogi.findUnique({
      where: { sfen: problem.sfen },
    })

    if (existing) {
      skipped++
    } else {
      // 次の問題番号を採番
      const currentMax = maxNumberByMoveCount.get(problem.moveCount) ?? 0
      const nextNumber = currentMax + 1
      maxNumberByMoveCount.set(problem.moveCount, nextNumber)

      await prisma.tsumeshogi.create({
        data: {
          ...problem,
          problemNumber: nextNumber,
        },
      })
      created++
    }
  }

  console.log(`Tsumeshogi: ${created} created, ${skipped} skipped (already exist)`)

  // 投入結果を確認
  const counts = await prisma.tsumeshogi.groupBy({
    by: ['moveCount'],
    _count: true,
  })
  console.log('Problems by moveCount:')
  for (const c of counts) {
    console.log(`  ${c.moveCount}手詰め: ${c._count}問`)
  }

  console.log('Seeding completed!')
}

main()
  .catch((e) => {
    console.error('Seeding failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
