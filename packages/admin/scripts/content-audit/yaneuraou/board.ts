/** SFEN を、KIF の盤面図（BOD）のような文字の図にする。v は後手の駒 */

const NAME: Record<string, string> = {
  P: '歩',
  L: '香',
  N: '桂',
  S: '銀',
  G: '金',
  B: '角',
  R: '飛',
  K: '玉',
  '+P': 'と',
  '+L': '杏',
  '+N': '圭',
  '+S': '全',
  '+B': '馬',
  '+R': '龍',
}
const KAN = '一二三四五六七八九'
const HAND_ORDER = 'RBGSNLP'

function hands(h: string, gote: boolean): string {
  if (h === '-') return 'なし'
  const out: string[] = []
  const re = /(\d*)([A-Za-z])/g
  const got = new Map<string, number>()
  for (const m of h.matchAll(re)) {
    const isGote = m[2] === m[2].toLowerCase()
    if (isGote !== gote) continue
    got.set(m[2].toUpperCase(), (got.get(m[2].toUpperCase()) ?? 0) + (m[1] ? Number(m[1]) : 1))
  }
  for (const p of HAND_ORDER) {
    const n = got.get(p)
    if (n) out.push(n > 1 ? `${NAME[p]}${n}` : NAME[p])
  }
  return out.length ? out.join(' ') : 'なし'
}

export function boardText(sfen: string): string {
  const [board, , hand = '-'] = sfen.trim().split(/\s+/)
  const lines: string[] = []
  lines.push(`後手の持駒：${hands(hand, true)}`)
  lines.push('  ９ ８ ７ ６ ５ ４ ３ ２ １')
  lines.push('+---------------------------+')
  board.split('/').forEach((row, r) => {
    let s = ''
    let promo = ''
    for (const ch of row) {
      if (/\d/.test(ch)) s += ' ・'.repeat(Number(ch))
      else if (ch === '+') promo = '+'
      else {
        const gote = ch === ch.toLowerCase()
        s += (gote ? 'v' : ' ') + NAME[promo + ch.toUpperCase()]
        promo = ''
      }
    }
    lines.push(`|${s}|${KAN[r]}`)
  })
  lines.push('+---------------------------+')
  lines.push(`先手の持駒：${hands(hand, false)}`)
  return lines.join('\n')
}
