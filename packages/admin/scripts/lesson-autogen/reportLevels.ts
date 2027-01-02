/**
 * 生成の報告（output/*.md）から、問題の段階（【応用】【実戦】）を読む
 */

/** 報告（.md）から、セクション/レッスン/ステップ番号 → 【応用】【実戦】 */
export function levelsFromReport(md: string): Map<string, string> {
  const out = new Map<string, string>()
  let section = ''
  let lesson = ''
  for (const line of md.split('\n')) {
    const s = /^## (.+)$/.exec(line)
    if (s) section = s[1].trim()
    const l = /^### (.+?)（\d+ステップ）/.exec(line)
    if (l) lesson = l[1].trim()
    const p = /^#### (\d+)\. .*?(【応用】|【実戦】)/.exec(line)
    if (p) out.set(`${section}/${lesson}/${p[1]}`, p[2])
  }
  return out
}
