/**
 * KIF の何手目かの局面を、盤面の図（SVG）にする
 *
 *   npx tsx board-svg.ts <kif> <手数> <out.svg> [見出し]
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { Color, PieceType, Square, importKIF } from 'tsshogi'

const [kifPath, plyArg, outPath, title = ''] = process.argv.slice(2)
if (!kifPath || !plyArg || !outPath) {
  console.error('使い方: board-svg.ts <kif> <手数> <out.svg> [見出し]')
  process.exit(1)
}
const record = importKIF(readFileSync(kifPath, 'utf8'))
if (record instanceof Error) throw record
record.goto(Number(plyArg))
const pos = record.position
const last = record.current.move
const lastTo = last && 'to' in last ? last.to : null

const NAME: Record<string, string> = {
  [PieceType.PAWN]: '歩',
  [PieceType.LANCE]: '香',
  [PieceType.KNIGHT]: '桂',
  [PieceType.SILVER]: '銀',
  [PieceType.GOLD]: '金',
  [PieceType.BISHOP]: '角',
  [PieceType.ROOK]: '飛',
  [PieceType.KING]: '玉',
  [PieceType.PROM_PAWN]: 'と',
  [PieceType.PROM_LANCE]: '杏',
  [PieceType.PROM_KNIGHT]: '圭',
  [PieceType.PROM_SILVER]: '全',
  [PieceType.HORSE]: '馬',
  [PieceType.DRAGON]: '龍',
}
const HAND_ORDER = [
  PieceType.ROOK,
  PieceType.BISHOP,
  PieceType.GOLD,
  PieceType.SILVER,
  PieceType.KNIGHT,
  PieceType.LANCE,
  PieceType.PAWN,
]
const KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九']

const C = 44
const X0 = 90
const Y0 = 70
const W = X0 * 2 + C * 9
const H = Y0 + C * 9 + 40
const parts: string[] = []
parts.push(`<rect width="${W}" height="${H}" fill="#fff"/>`)
parts.push(`<text x="${W / 2}" y="24" font-size="16" text-anchor="middle">${title}</text>`)
parts.push(`<text x="${W / 2}" y="44" font-size="13" text-anchor="middle" fill="#555">${record.current.ply}手目 ${record.current.displayText.replace('☗', '▲').replace('☖', '△')}</text>`)
parts.push(`<rect x="${X0}" y="${Y0}" width="${C * 9}" height="${C * 9}" fill="#f3d9a4" stroke="#333" stroke-width="2"/>`)
for (let i = 1; i < 9; i++) {
  parts.push(`<line x1="${X0 + C * i}" y1="${Y0}" x2="${X0 + C * i}" y2="${Y0 + C * 9}" stroke="#333"/>`)
  parts.push(`<line x1="${X0}" y1="${Y0 + C * i}" x2="${X0 + C * 9}" y2="${Y0 + C * i}" stroke="#333"/>`)
}
for (let f = 1; f <= 9; f++)
  parts.push(`<text x="${X0 + C * (9 - f) + C / 2}" y="${Y0 - 6}" font-size="12" text-anchor="middle">${f}</text>`)
for (let r = 1; r <= 9; r++)
  parts.push(`<text x="${X0 + C * 9 + 10}" y="${Y0 + C * (r - 1) + C / 2 + 4}" font-size="12">${KANJI[r]}</text>`)
for (const sq of Square.all) {
  const p = pos.board.at(sq)
  const x = X0 + C * (9 - sq.file)
  const y = Y0 + C * (sq.rank - 1)
  if (lastTo && lastTo.file === sq.file && lastTo.rank === sq.rank)
    parts.push(`<rect x="${x + 1}" y="${y + 1}" width="${C - 2}" height="${C - 2}" fill="#f7b267"/>`)
  if (!p) continue
  const name = NAME[p.type] ?? '?'
  const cx = x + C / 2
  const cy = y + C / 2
  const promoted = [PieceType.PROM_PAWN, PieceType.PROM_LANCE, PieceType.PROM_KNIGHT, PieceType.PROM_SILVER, PieceType.HORSE, PieceType.DRAGON].includes(p.type)
  const fill = promoted ? '#c0392b' : '#111'
  const rot = p.color === Color.WHITE ? ` transform="rotate(180 ${cx} ${cy - 1})"` : ''
  parts.push(`<text x="${cx}" y="${cy + 9}" font-size="28" text-anchor="middle" fill="${fill}"${rot}>${name}</text>`)
}
const hand = (color: Color) =>
  HAND_ORDER.map((t) => {
    const n = pos.hand(color).count(t)
    return n === 0 ? '' : `${NAME[t]}${n > 1 ? n : ''}`
  }).join('') || 'なし'
const vertical = (s: string, x: number, y: number, label: string) => {
  const chars = [...label, ...s]
  return chars.map((ch, i) => `<text x="${x}" y="${y + i * 20}" font-size="16" text-anchor="middle">${ch}</text>`).join('')
}
parts.push(vertical(hand(Color.BLACK), X0 + C * 9 + 50, Y0 + C * 4, '▲持駒'))
parts.push(vertical(hand(Color.WHITE), 40, Y0 + 10, '△持駒'))
writeFileSync(
  outPath,
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="Hiragino Mincho ProN, serif">${parts.join('')}</svg>\n`,
)
