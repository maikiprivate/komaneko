/**
 * 選んだ詰将棋の問題を、アプリを起動せずに見るための HTML を作る
 *
 *   pnpm exec tsx scripts/tsumeshogi/render-viewer.ts
 *   pnpm exec tsx scripts/tsumeshogi/render-viewer.ts --moves 3,5,7 --per 20
 *
 * 手数ごとに --per 問（既定 20。簡単な順の 1〜10 番と、残りから等間隔に 10 問）の盤面と、
 * 本手順・アプリで玉方がアプリの応手をしたときの手順を1枚の HTML（外部読み込みなし）に書き出す。
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { appParseSfen } from './appBridge'
import type { SelectedProblem, SelectionFile } from './select'

const PIECE_CHARS: Record<string, string> = {
  fu: '歩',
  kyo: '香',
  kei: '桂',
  gin: '銀',
  kin: '金',
  kaku: '角',
  hi: '飛',
  ou: '玉',
  to: 'と',
  narikyo: '杏',
  narikei: '圭',
  narigin: '全',
  uma: '馬',
  ryu: '龍',
}
const HAND_ORDER = ['hi', 'kaku', 'kin', 'gin', 'kei', 'kyo', 'fu']
const PROMOTED = new Set(['to', 'narikyo', 'narikei', 'narigin', 'uma', 'ryu'])
const FILES = ['９', '８', '７', '６', '５', '４', '３', '２', '１']
const RANKS = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  )
}

function handText(hand: Partial<Record<string, number>>): string {
  const parts: string[] = []
  for (const t of HAND_ORDER) {
    const n = hand[t]
    if (!n) continue
    parts.push(n > 1 ? `${PIECE_CHARS[t]}${n}` : PIECE_CHARS[t]!)
  }
  return parts.length ? parts.join(' ') : 'なし'
}

/** 1手目の行き先（盤で印を付ける） */
function firstMoveSquares(usi: string): { from?: [number, number]; to: [number, number] } {
  const sq = (s: string): [number, number] => [s.charCodeAt(1) - 97, 9 - Number(s[0])]
  if (usi[1] === '*') return { to: sq(usi.slice(2, 4)) }
  return { from: sq(usi.slice(0, 2)), to: sq(usi.slice(2, 4)) }
}

function renderBoard(p: SelectedProblem): string {
  const state = appParseSfen(p.sfen)
  const first = firstMoveSquares(p.bookLine[0]!.usi)
  let cells = ''
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const piece = state.board[r]![c]
      const classes = ['cell']
      if (first.to[0] === r && first.to[1] === c) classes.push('to')
      if (first.from && first.from[0] === r && first.from[1] === c) classes.push('from')
      let inner = ''
      if (piece) {
        const pc = ['piece', piece.owner]
        if (PROMOTED.has(piece.type)) pc.push('promoted')
        if (piece.type === 'ou') pc.push('king')
        inner = `<span class="${pc.join(' ')}">${PIECE_CHARS[piece.type]}</span>`
      }
      cells += `<div class="${classes.join(' ')}">${inner}</div>`
    }
  }
  const fileLabels = FILES.map((f) => `<span>${f}</span>`).join('')
  const rankLabels = RANKS.map((r) => `<span>${r}</span>`).join('')
  return `
    <div class="board-wrap">
      <div class="hand gote-hand">☖ 玉方の持ち駒: ${handText(state.capturedPieces.gote)}</div>
      <div class="board-grid">
        <div class="files">${fileLabels}</div>
        <div class="board">${cells}</div>
        <div class="ranks">${rankLabels}</div>
      </div>
      <div class="hand sente-hand">☗ 攻め方の持ち駒: ${handText(state.capturedPieces.sente)}</div>
    </div>`
}

function renderLine(line: SelectedProblem['bookLine'], withAlternatives: boolean): string {
  return line
    .map((m) => {
      const alt =
        withAlternatives && m.alternatives !== undefined && m.alternatives > 1
          ? `<sup title="この手番で、ほかにも詰ませられる手がある">別${m.alternatives - 1}</sup>`
          : ''
      return `<span class="mv">${escapeHtml(m.kif)}${alt}</span>`
    })
    .join(' ')
}

function renderProblem(p: SelectedProblem): string {
  const sameAsApp = p.bookLine.map((m) => m.usi).join(' ') === p.appLine.map((m) => m.usi).join(' ')
  const m = p.metrics
  return `
  <section class="problem">
    <h3>${p.moveCount}手詰め　${p.rank}番目に簡単（目安 ${p.score}）</h3>
    <div class="body">
      ${renderBoard(p)}
      <div class="info">
        <p class="label">正解手順（本手順。玉方はいちばん長く粘る手）</p>
        <p class="line">${renderLine(p.bookLine, true)}</p>
        <p class="label">アプリで玉方がアプリの応手をしたとき</p>
        <p class="line">${sameAsApp ? '本手順と同じ' : renderLine(p.appLine, false)}</p>
        <table class="metrics">
          <tr><th>盤上の駒</th><td>${m.boardPieces}</td><th>玉のまわり（2マス）</th><td>${m.nearKing}</td></tr>
          <tr><th>攻め方の持ち駒</th><td>${m.attackerHand}</td><th>玉方の持ち駒</th><td>${m.defenderHand}</td></tr>
          <tr><th>初手の王手の数</th><td>${m.rootChecks}</td><th>読んだ局面の数</th><td>${m.nodes}</td></tr>
        </table>
        <p class="sfen">SFEN: <code>${escapeHtml(p.sfen)}</code></p>
        <p class="sfen">元データ: mate${p.moveCount}.sfen の ${p.sourceLine + 1} 行目${p.sourceSfen.split(' ')[1] === 'w' ? '（後手番だったものを先手番にそろえた）' : ''}</p>
      </div>
    </div>
  </section>`
}

/** 簡単な順の前から per の半分と、残りから等間隔に（最後の問題を含む） */
export function pickForViewer<T extends { rank: number }>(items: T[], per: number): T[] {
  const head = Math.ceil(per / 2)
  const picked = items.filter((i) => i.rank <= head)
  const rest = per - picked.length
  const step = rest > 0 ? Math.floor((items.length - head) / rest) : 0
  for (let k = 1; k <= rest && step > 0; k++) {
    const target = head + k * step
    const item = items.find((i) => i.rank === target)
    if (item) picked.push(item)
  }
  return picked
}

const CSS = `
body { font-family: -apple-system, "Hiragino Sans", sans-serif; margin: 24px; color: #333; background: #faf7f0; }
h1 { font-size: 22px; } h2 { margin-top: 40px; border-bottom: 2px solid #c9a96e; padding-bottom: 4px; }
.summary { background: #fff; border: 1px solid #e3d9c6; padding: 12px 16px; border-radius: 8px; font-size: 14px; }
.summary td, .summary th { padding: 2px 10px; text-align: left; }
.problem { background: #fff; border: 1px solid #e3d9c6; border-radius: 8px; margin: 16px 0; padding: 12px 16px; }
.problem h3 { margin: 0 0 8px; font-size: 16px; }
.body { display: flex; gap: 24px; flex-wrap: wrap; }
.board-wrap { width: 330px; }
.board-grid { display: grid; grid-template-columns: 297px 20px; grid-template-rows: 18px 297px; }
.files { grid-column: 1; display: grid; grid-template-columns: repeat(9, 33px); font-size: 11px; text-align: center; color: #777; }
.ranks { grid-column: 2; grid-row: 2; display: grid; grid-template-rows: repeat(9, 33px); font-size: 11px; align-items: center; color: #777; padding-left: 4px; }
.board { grid-column: 1; grid-row: 2; display: grid; grid-template-columns: repeat(9, 33px); grid-template-rows: repeat(9, 33px); background: #e8c98a; border: 2px solid #5a4020; }
.cell { border: 0.5px solid #8a6a3a; display: flex; align-items: center; justify-content: center; box-sizing: border-box; }
.cell.to { background: #f5a27a; } .cell.from { background: #f6d6a8; }
.piece { font-size: 19px; line-height: 1; font-family: "Hiragino Mincho ProN", serif; font-weight: 600; }
.piece.gote { transform: rotate(180deg); }
.piece.promoted { color: #c0201c; }
.piece.king.gote { color: #1d4ed8; }
.hand { font-size: 13px; margin: 4px 0; }
.info { flex: 1; min-width: 320px; font-size: 14px; }
.label { font-weight: bold; margin: 8px 0 2px; color: #6b4e1e; }
.line { margin: 0 0 6px; line-height: 1.9; }
.mv { display: inline-block; margin-right: 6px; } sup { color: #c0201c; font-size: 10px; margin-left: 1px; }
.metrics { border-collapse: collapse; font-size: 12px; margin-top: 8px; }
.metrics th { text-align: left; font-weight: normal; color: #777; padding: 1px 6px 1px 0; }
.metrics td { padding: 1px 16px 1px 0; }
.sfen { font-size: 11px; color: #777; margin: 4px 0 0; word-break: break-all; }
`

function main() {
  const { values } = parseArgs({
    options: {
      dir: { type: 'string', default: 'scripts/tsumeshogi/output/selected' },
      moves: { type: 'string', default: '3,5,7' },
      per: { type: 'string', default: '20' },
      out: { type: 'string', default: 'scripts/tsumeshogi/output/viewer/index.html' },
    },
  })
  const moves = values.moves!.split(',').map(Number)
  const per = Number(values.per)
  const sections: string[] = []
  const summaryRows: string[] = []
  for (const moveCount of moves) {
    const file = path.join(values.dir!, `mate${moveCount}.json`)
    if (!existsSync(file)) throw new Error(`ファイルが見つかりません: ${file}`)
    const data = JSON.parse(readFileSync(file, 'utf8')) as SelectionFile
    const meta = data.meta
    summaryRows.push(
      `<tr><td>${moveCount}手詰め</td><td>${meta.pool.toLocaleString()}</td><td>${meta.prefiltered.toLocaleString()}</td><td>${meta.accepted.toLocaleString()}</td><td>${data.items.length}</td></tr>`,
    )
    const picked = pickForViewer(data.items, per)
    sections.push(
      `<h2>${moveCount}手詰め（${data.items.length} 問のうち ${picked.length} 問）</h2>`,
    )
    sections.push(...picked.map(renderProblem))
  }
  const criteria = (() => {
    const file = path.join(values.dir!, `mate${moves[0]}.json`)
    return (JSON.parse(readFileSync(file, 'utf8')) as SelectionFile).meta.criteria
  })()
  const html = `<!DOCTYPE html>
<html lang="ja">
<head><meta charset="utf-8"><title>駒猫 詰将棋の問題の確認</title><style>${CSS}</style></head>
<body>
<h1>駒猫 詰将棋の問題の確認（ローカルに取り込んだもの）</h1>
<div class="summary">
  <p>元データ（mate{N}.sfen、実戦の終盤の局面）から無作為に取り、ソルバーで確かめて、簡単な順に並べたもの。盤は攻め方（先手）から見た向き。オレンジは初手の行き先、薄いオレンジは初手で動かす駒。</p>
  <p>合格の条件: ちょうどその手数で詰む（無駄合も1手と数える）／本手順の攻め方の手が、最後の1手を除いて1通り／アプリの玉方の応手でも、ちょうどその手数かかる／攻め方の持ち駒 ${criteria.maxAttackerHand} 枚以下・玉方の持ち駒 ${criteria.maxDefenderHand} 枚以下。</p>
  <p>手順の「別N」は、その手番でほかにも詰ませられる手が N 個あること（最後の1手だけ）。</p>
  <table><tr><th>手数</th><th>無作為に取った数</th><th>持ち駒でふるった後</th><th>合格</th><th>選んだ</th></tr>${summaryRows.join('')}</table>
</div>
${sections.join('\n')}
</body></html>
`
  mkdirSync(path.dirname(values.out!), { recursive: true })
  writeFileSync(values.out!, html)
  console.log(`書き出し: ${values.out}`)
}

const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isMain) main()
