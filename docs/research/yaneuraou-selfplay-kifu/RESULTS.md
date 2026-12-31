# 結果の表（analyze.ts が作った）

## 組み合わせ・やり方ごと

| 組み合わせ | やり方 | 局数 | 1局の秒数（平均） | 手数（平均） | 勝敗（先・後・引） | 戦型が合った | 囲いが合った | 囲いができた手数 | 囲いが崩れた手数 | 飛車の筋が変わった手数 | 序盤が終わった手数 | 外れた手（合計） | 同じ棋譜 | はじめて違う手になった手数 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 先手 四間飛車・美濃 vs 後手 居飛車・棒銀（急戦） | A | 5 | 14 | 94 | 5・0・0 | 5/5 | 5/5 | 14〜15 | 28〜75 | 37〜72 | 22〜22 | 0 | 0 | 25〜42 |
| 先手 四間飛車・美濃 vs 後手 居飛車・棒銀（急戦） | B | 5 | 29 | 132 | 4・0・1 | 5/5 | 5/5 | 14〜21 | 28〜87 | 41〜97 | 25〜27 | 7 | 0 | 2〜6 |
| 先手 四間飛車・美濃 vs 後手 居飛車・棒銀（急戦） | C | 5 | 30 | 142 | 2・3・0 | 5/5 | 5/5 | 14〜21 | 27〜137 | 30〜85 | 25〜25 | 6 | 0 | 6〜12 |
| 先手 中飛車・片美濃 vs 後手 居飛車・舟囲い | A | 5 | 23 | 143 | 3・2・0 | 5/5 | 5/5 | 14〜17 | 28〜67 | 51〜119 | 20〜20 | 0 | 0 | 21〜28 |
| 先手 中飛車・片美濃 vs 後手 居飛車・舟囲い | B | 5 | 23 | 103 | 5・0・0 | 2/5 | 2/5 | 14〜20 | 36〜94 | 21〜143 | 21〜51 | 41 | 0 | 2〜8 |
| 先手 中飛車・片美濃 vs 後手 居飛車・舟囲い | C | 5 | 26 | 136 | 2・2・1 | 5/5 | 5/5 | 16〜20 | 26〜62 | 50〜96 | 21〜21 | 4 | 0 | 5〜12 |
| 相居飛車 矢倉（先手・後手とも金矢倉をめざす） | A | 5 | 18 | 125 | 2・3・0 | 5/5 | 5/5 | 29〜32 | 45〜99 | 47〜81 | 32〜32 | 0 | 0 | 33〜47 |
| 相居飛車 矢倉（先手・後手とも金矢倉をめざす） | B | 5 | 31 | 142 | 2・3・0 | 5/5 | 5/5 | 31〜32 | 40〜84 | 49〜128 | 33〜33 | 0 | 0 | 1〜6 |
| 相居飛車 矢倉（先手・後手とも金矢倉をめざす） | C | 5 | 25 | 130 | 0・4・1 | 5/5 | 5/5 | 31〜32 | 44〜95 | 61〜125 | 33〜33 | 0 | 0 | 8〜15 |

## 1局ずつ

| 棋譜 | 手数 | 結果 | 秒 | 判定（戦型 先/後） | 判定（囲い 先/後） | 先手: 飛車 成立→変化 | 先手: 囲い 成立→崩れ | 後手: 飛車 成立→変化 | 後手: 囲い 成立→崩れ | 棒銀に出た手数 | 外れた手 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| shiken-vs-bougin/A-01.kif | 81 | 先手の勝ち（投了） | 11.6 | shiken/ibisha | hon_mino/fune | 5→37 | 15→75 | 0→51 | 14→28 | 22 | - |
| shiken-vs-bougin/A-02.kif | 107 | 先手の勝ち（投了） | 17.1 | shiken/ibisha | hon_mino/fune | 5→39 | 15→71 | 0→- | 14→44 | 22 | - |
| shiken-vs-bougin/A-03.kif | 91 | 先手の勝ち（投了） | 13.7 | shiken/ibisha | hon_mino/fune | 5→59 | 15→- | 0→72 | 14→47 | 22 | - |
| shiken-vs-bougin/A-04.kif | 65 | 先手の勝ち（投了） | 8.3 | shiken/ibisha | hon_mino/fune | 5→37 | 15→- | 0→44 | 14→28 | 22 | - |
| shiken-vs-bougin/A-05.kif | 127 | 先手の勝ち（投了） | 19.3 | shiken/ibisha | taka_mino/fune | 5→43 | 15→61 | 0→- | 14→34 | 22 | - |
| shiken-vs-bougin/B-01.kif | 107 | 先手の勝ち（投了） | 23.4 | shiken/ibisha | gin_kanmuri/fune | 11→45 | 21→37 | 0→97 | 14→32 | 24 | 22(235) |
| shiken-vs-bougin/B-02.kif | 141 | 先手の勝ち（投了） | 31.3 | shiken/ibisha | taka_mino/fune | 11→57 | 21→81 | 0→68 | 14→28 | 24 | 22(191) |
| shiken-vs-bougin/B-03.kif | 131 | 先手の勝ち（投了） | 29.6 | shiken/ibisha | hon_mino/fune | 11→67 | 21→61 | 0→54 | 16→56 | 24 | 22(296) |
| shiken-vs-bougin/B-04.kif | 101 | 千日手 | 22.4 | shiken/ibisha | hon_mino/fune | 9→41 | 21→87 | 0→85 | 16→40 | - | 22(280) 24(325) |
| shiken-vs-bougin/B-05.kif | 179 | 先手の勝ち（投了） | 37.7 | shiken/ibisha | taka_mino/fune | 11→41 | 19→60 | 0→55 | 18→30 | 26 | 22(273) 24(466) |
| shiken-vs-bougin/C-01.kif | 141 | 先手の勝ち（投了） | 32.9 | shiken/ibisha | hon_mino/fune | 5→30 | 21→137 | 0→49 | 16→38 | - | 22(250) 24(466) |
| shiken-vs-bougin/C-02.kif | 108 | 後手の勝ち（投了） | 25.1 | shiken/ibisha | taka_mino/fune | 5→61 | 21→35 | 0→78 | 16→40 | 24 | 22(297) |
| shiken-vs-bougin/C-03.kif | 162 | 後手の勝ち（投了） | 35 | shiken/ibisha | gin_kanmuri/fune | 5→37 | 21→35 | 0→75 | 16→36 | 24 | 22(300) |
| shiken-vs-bougin/C-04.kif | 117 | 先手の勝ち（投了） | 24.7 | shiken/ibisha | hon_mino/fune | 5→85 | 21→27 | 0→84 | 16→32 | 24 | 22(329) |
| shiken-vs-bougin/C-05.kif | 182 | 後手の勝ち（投了） | 34.5 | shiken/ibisha | hon_mino/fune | 5→31 | 21→67 | 0→62 | 14→28 | 24 | 22(290) |
| naka-vs-ibisha/A-01.kif | 142 | 後手の勝ち（投了） | 22.6 | naka/ibisha | kimura_mino/fune | 3→95 | 17→33 | 0→104 | 14→28 | - | - |
| naka-vs-ibisha/A-02.kif | 143 | 先手の勝ち（投了） | 23.9 | naka/ibisha | kimura_mino/fune | 3→78 | 17→31 | 0→84 | 14→46 | - | - |
| naka-vs-ibisha/A-03.kif | 157 | 先手の勝ち（投了） | 26.1 | naka/ibisha | gin_kanmuri/fune | 3→92 | 17→29 | 0→119 | 14→32 | - | - |
| naka-vs-ibisha/A-04.kif | 112 | 後手の勝ち（投了） | 17.2 | naka/ibisha | kata_mino/fune | 3→78 | 17→67 | 0→- | 14→48 | - | - |
| naka-vs-ibisha/A-05.kif | 163 | 先手の勝ち（投了） | 25.6 | naka/ibisha | gin_kanmuri/fune | 3→51 | 17→31 | 0→113 | 14→36 | - | - |
| naka-vs-ibisha/B-01.kif | 103 | 先手の勝ち（投了） | 22.3 | naka/ibisha | kata_mino/fune | 11→47 | 19→77 | 0→62 | 14→36 | - | - |
| naka-vs-ibisha/B-02.kif | 85 | 先手の勝ち（投了） | 18 | ibisha/ibisha | null/fune | -→- | -→- | 0→61 | 20→66 | - | 7(179) 13(158) 15(173) |
| naka-vs-ibisha/B-03.kif | 151 | 先手の勝ち（投了） | 30.4 | naka/ibisha | hon_mino/fune | 11→39 | 19→71 | 0→143 | 16→94 | - | - |
| naka-vs-ibisha/B-04.kif | 107 | 先手の勝ち（投了） | 24.3 | ibisha/ibisha | null/null | 75→77 | -→- | 0→70 | -→- | - | 7(174) 9(160) 11(183) 13(199) 15(221) 16(2155) 17(330) 18(248) 19(338) 21(223) 23(310) 25(2169) 27(1826) 31(344) |
| naka-vs-ibisha/B-05.kif | 71 | 先手の勝ち（投了） | 19.2 | ibisha/ibisha | null/null | -→- | -→- | 0→21 | -→- | - | 7(179) 9(163) 13(251) 14(2165) 15(642) 16(240) 17(243) 18(2679) 19(1013) 20(1614) 22(2079) 24(260) 26(189) 28(241) 30(706) 32(2673) 36(827) 38(2667) 40(3326) 42(1073) 44(3000) 46(806) 48(162) 50(489) |
| naka-vs-ibisha/C-01.kif | 107 | 先手の勝ち（投了） | 19.4 | naka/ibisha | kimura_mino/yagura | 3→- | 19→37 | 0→89 | 16→46 | - | - |
| naka-vs-ibisha/C-02.kif | 95 | 先手の勝ち（投了） | 18.2 | naka/ibisha | kata_mino/fune | 3→50 | 19→51 | 0→95 | 20→62 | - | 7(154) |
| naka-vs-ibisha/C-03.kif | 110 | 後手の勝ち（投了） | 20.3 | naka/ibisha | kata_mino/fune | 3→51 | 19→33 | 0→65 | 16→26 | - | 7(154) |
| naka-vs-ibisha/C-04.kif | 256 | 最大手数 | 49.2 | naka/ibisha | gin_kanmuri/fune | 3→67 | 19→33 | 0→84 | 16→28 | - | 7(154) |
| naka-vs-ibisha/C-05.kif | 110 | 後手の勝ち（投了） | 22.8 | naka/ibisha | kata_mino/fune | 3→57 | 19→- | 0→96 | 16→34 | - | 7(154) |
| yagura/A-01.kif | 105 | 先手の勝ち（投了） | 14.7 | ibisha/ibisha | yagura/yagura | 0→48 | 29→79 | 0→47 | 32→64 | - | - |
| yagura/A-02.kif | 94 | 後手の勝ち（投了） | 11.8 | ibisha/ibisha | yagura/yagura | 0→70 | 29→63 | 0→77 | 32→46 | - | - |
| yagura/A-03.kif | 157 | 先手の勝ち（投了） | 25.8 | ibisha/ibisha | yagura/yagura | 0→72 | 29→99 | 0→80 | 32→64 | - | - |
| yagura/A-04.kif | 104 | 後手の勝ち（投了） | 13.3 | ibisha/ibisha | yagura/yagura | 0→- | 29→60 | 0→- | 32→46 | - | - |
| yagura/A-05.kif | 164 | 後手の勝ち（投了） | 24.6 | ibisha/ibisha | yagura/yagura | 0→81 | 29→45 | 0→- | 32→93 | - | - |
| yagura/B-01.kif | 135 | 先手の勝ち（投了） | 30.5 | ibisha/ibisha | yagura/yagura | 0→- | 31→84 | 0→86 | 32→42 | - | - |
| yagura/B-02.kif | 153 | 先手の勝ち（投了） | 34.2 | ibisha/ibisha | yagura/yagura | 0→49 | 31→79 | 0→125 | 32→68 | - | - |
| yagura/B-03.kif | 150 | 後手の勝ち（投了） | 33.1 | ibisha/ibisha | yagura/yagura | 0→125 | 31→47 | 0→80 | 32→40 | - | - |
| yagura/B-04.kif | 128 | 後手の勝ち（投了） | 28.9 | ibisha/ibisha | yagura/yagura | 0→- | 31→61 | 0→128 | 32→52 | - | - |
| yagura/B-05.kif | 142 | 後手の勝ち（投了） | 28.7 | ibisha/ibisha | yagura/yagura | 0→- | 31→60 | 0→114 | 32→40 | - | - |
| yagura/C-01.kif | 108 | 後手の勝ち（投了） | 22.6 | ibisha/ibisha | yagura/yagura | 0→83 | 31→95 | 0→90 | 32→50 | - | - |
| yagura/C-02.kif | 132 | 後手の勝ち（投了） | 27.4 | ibisha/ibisha | yagura/yagura | 0→125 | 31→55 | 0→98 | 32→48 | - | - |
| yagura/C-03.kif | 88 | 後手の勝ち（投了） | 16.4 | ibisha/ibisha | yagura/yagura | 0→- | 31→51 | 0→- | 32→44 | - | - |
| yagura/C-04.kif | 180 | 後手の勝ち（投了） | 34.3 | ibisha/ibisha | yagura/yagura | 0→61 | 31→49 | 0→117 | 32→91 | - | - |
| yagura/C-05.kif | 140 | 千日手 | 25 | ibisha/ibisha | yagura/yagura | 0→91 | 31→63 | 0→- | 32→44 | - | - |
