/**
 * 戦法の一覧（1戦法1ファイル。足したらここにも並べる）
 * 並びは、入門 第7章・初級「急戦と受け」で使うものを先に
 */

import type { StrategyDef } from '../strategy.js'
import aifuriSanken from './aifuri-sanken.js'
import aigakari from './aigakari.js'
import gokigenVsIbisha from './gokigen-vs-ibisha.js'
import ibishaAnagumaVsShiken from './ibisha-anaguma-vs-shiken.js'
import ibishaBouginVsShiken from './ibisha-bougin-vs-shiken.js'
import ibishaHayashikakeVsShiken from './ibisha-hayashikake-vs-shiken.js'
import ibishaNanameVsShiken from './ibisha-naname-vs-shiken.js'
import kakugawari from './kakugawari.js'
import mukaiVsIbisha from './mukai-vs-ibisha.js'
import nakaVsIbisha from './naka-vs-ibisha.js'
import sankenVsIbisha from './sanken-vs-ibisha.js'
import shikenVsIbisha from './shiken-vs-ibisha.js'
import yagura from './yagura.js'
import yokofu from './yokofu.js'

export const STRATEGIES: StrategyDef[] = [
  shikenVsIbisha,
  nakaVsIbisha,
  ibishaBouginVsShiken,
  ibishaNanameVsShiken,
  ibishaHayashikakeVsShiken,
  ibishaAnagumaVsShiken,
  gokigenVsIbisha,
  sankenVsIbisha,
  mukaiVsIbisha,
  yagura,
  kakugawari,
  aigakari,
  yokofu,
  aifuriSanken,
]

export function findStrategy(key: string): StrategyDef {
  const s = STRATEGIES.find((x) => x.key === key)
  if (!s) {
    throw new Error(`戦法が見つかりません: ${key}（${STRATEGIES.map((x) => x.key).join(', ')}）`)
  }
  return s
}
