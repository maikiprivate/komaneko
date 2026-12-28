/**
 * 生成した問題を、アプリを起動せずに見るためのファイルを作る
 *
 *   pnpm exec tsx scripts/lesson-autogen/render-viewer.ts --seed 42
 *
 *   pnpm exec tsx scripts/lesson-autogen/render-viewer.ts --seed 42 --course minimum --out scripts/lesson-autogen/output/viewer-minimum
 *
 *   pnpm exec tsx scripts/lesson-autogen/render-viewer.ts --seed 42 --course winning --out scripts/lesson-autogen/output/viewer-winning
 *
 *   pnpm exec tsx scripts/lesson-autogen/render-viewer.ts --seed 42 --course castle --out scripts/lesson-autogen/output/viewer-castle
 *
 * --course: all（既定。最小コース＋試作2コース）/ minimum（最小コースだけ）/ poc（試作2コースだけ）/ winning（応用コース「勝ち方の基本」だけ）/ castle（コース「囲いを覚えよう」だけ）
 *
 * 出力（scripts/lesson-autogen/output/viewer/）:
 *   index.html        … 全問題を1枚で見られる HTML（外部読み込みなし。駒の画像は埋め込み）
 *   png/*.png         … 問題ごとの盤面図（Google Chrome のヘッドレスモードで index.html と同じ盤面を撮る）
 *
 * PNG は Chrome が無い環境では作らない（HTML だけ出す）。
 */

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { applyMoveFromSfen } from '../../src/lib/lesson/moveTreeUtils'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Position } from '../../src/lib/shogi/types'
import { PIECE_NAMES } from '../../src/lib/shogi/types'
import {
  type BoardMarks,
  type GeneratedProblem,
  type Step,
  generateCourse,
  generateLesson,
  stepMove,
} from './generator'
import { advancedCourse } from './patterns/advanced'
import { castleCourse } from './patterns/castleCourse'
import { kinLesson } from './patterns/kin'
import { minimumCourse } from './patterns/minimum'
import { winningCourse } from './patterns/winning'
import { describeSequence } from './report'
import { createRng } from './rng'

const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    seed: { type: 'string', default: '42' },
    out: { type: 'string', default: 'scripts/lesson-autogen/output/viewer' },
    'no-png': { type: 'boolean', default: false },
    course: { type: 'string', default: 'all' },
  },
})
const seed = Number(values.seed)
const outDir = values.out as string
const EXPORTED_AT = '2026-01-01T00:00:00.000Z'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// =============================================================================
// 問題を集める
// =============================================================================

interface ViewProblem {
  key: string
  course: string
  section: string
  lesson: string
  order: number
  description: string
  problem: GeneratedProblem
}

const problems: ViewProblem[] = []
if (values.course === 'all' || values.course === 'minimum') {
  const { lessons } = generateCourse(minimumCourse, createRng(seed), EXPORTED_AT)
  lessons.forEach((l, li) =>
    l.problems.forEach((p, i) =>
      problems.push({
        key: `min${String(li + 1).padStart(2, '0')}-${i + 1}`,
        course: minimumCourse.courseTitle,
        section: l.sectionTitle,
        lesson: l.lessonTitle,
        order: i + 1,
        description: l.patterns[i].description,
        problem: p,
      }),
    ),
  )
}
if (values.course === 'castle') {
  const { lessons } = generateCourse(castleCourse, createRng(seed), EXPORTED_AT)
  lessons.forEach((l, li) =>
    l.problems.forEach((p, i) =>
      problems.push({
        key: `castle${String(li + 1).padStart(2, '0')}-${i + 1}`,
        course: castleCourse.courseTitle,
        section: l.sectionTitle,
        lesson: l.lessonTitle,
        order: i + 1,
        description: l.patterns[i].description,
        problem: p,
      }),
    ),
  )
}
if (values.course === 'winning') {
  const { lessons } = generateCourse(winningCourse, createRng(seed), EXPORTED_AT)
  lessons.forEach((l, li) =>
    l.problems.forEach((p, i) =>
      problems.push({
        key: `win${String(li + 1).padStart(2, '0')}-${i + 1}`,
        course: winningCourse.courseTitle,
        section: l.sectionTitle,
        lesson: l.lessonTitle,
        order: i + 1,
        description: l.patterns[i].description,
        problem: p,
      }),
    ),
  )
}
if (values.course === 'all' || values.course === 'poc') {
  const { problems: kin } = generateLesson(kinLesson, createRng(seed), EXPORTED_AT)
  kin.forEach((p, i) =>
    problems.push({
      key: `kin-${i + 1}`,
      course: kinLesson.courseTitle,
      section: kinLesson.sectionTitle,
      lesson: kinLesson.lessonTitle,
      order: i + 1,
      description: kinLesson.patterns[i].description,
      problem: p,
    }),
  )
  const { lessons } = generateCourse(advancedCourse, createRng(seed), EXPORTED_AT)
  const slug: Record<string, string> = {
    ふんどしの桂: 'kei',
    割り打ちの銀: 'gin',
    王手飛車: 'kaku',
    美濃囲い: 'mino',
    舟囲い: 'fune',
  }
  for (const l of lessons) {
    l.problems.forEach((p, i) =>
      problems.push({
        key: `${slug[l.lessonTitle] ?? l.lessonTitle}-${i + 1}`,
        course: advancedCourse.courseTitle,
        section: l.sectionTitle,
        lesson: l.lessonTitle,
        order: i + 1,
        description: l.patterns[i].description,
        problem: p,
      }),
    )
  }
}

// =============================================================================
// 盤面の HTML
// =============================================================================

const PIECE_DIR = fileURLToPath(new URL('../../../app/assets/images/pieces', import.meta.url))
/** 駒の画像は CSS に1回だけ埋め込み、盤面ではクラス名で参照する（HTML を軽くするため） */
const PIECE_TYPES: PieceType[] = [
  'fu',
  'kyo',
  'kei',
  'gin',
  'kin',
  'kaku',
  'hi',
  'ou',
  'to',
  'narikyo',
  'narikei',
  'narigin',
  'uma',
  'ryu',
]
const PIECE_CSS = PIECE_TYPES.map((t) => {
  const data = readFileSync(join(PIECE_DIR, `${t}.png`)).toString('base64')
  return `.p-${t}{background-image:url(data:image/png;base64,${data})}`
}).join('\n')

function pieceTag(type: PieceType, owner: 'sente' | 'gote'): string {
  const name = `${owner === 'gote' ? '相手の' : ''}${PIECE_NAMES[type]}`
  return `<i class="pc p-${type}${owner === 'gote' ? ' gote' : ''}" role="img" aria-label="${name}" title="${name}"></i>`
}

const FILES = ['９', '８', '７', '６', '５', '４', '３', '２', '１']
const RANKS = ['一', '二', '三', '四', '五', '六', '七', '八', '九']
const has = (list: Position[], row: number, col: number) =>
  list.some((p) => p.row === row && p.col === col)

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function handHtml(state: BoardState, owner: 'sente' | 'gote'): string {
  const items = Object.entries(state.capturedPieces[owner]).filter(([, n]) => (n ?? 0) > 0)
  const label = owner === 'sente' ? '自分の持ち駒' : '相手の持ち駒'
  if (items.length === 0) return `<div class="hand"><span>${label}:</span> なし</div>`
  const pieces = items
    .map(
      ([t, n]) =>
        `<span class="hand-piece">${pieceTag(t as PieceType, owner)}${(n ?? 0) > 1 ? `×${n}` : ''}</span>`,
    )
    .join('')
  return `<div class="hand"><span>${label}:</span> ${pieces}</div>`
}

/** 相手の応手の印（動いた元・動いた先） */
interface ReplyMark {
  from?: Position
  to: Position
}

function boardHtml(
  state: BoardState,
  marks: BoardMarks,
  size: 'large' | 'small' = 'large',
  reply?: ReplyMark,
): string {
  const cells: string[] = []
  cells.push('<div class="corner"></div>')
  for (const f of FILES) cells.push(`<div class="file">${f}</div>`)
  cells.push('<div class="corner"></div>')
  for (let row = 0; row < 9; row++) {
    cells.push('<div class="corner"></div>')
    for (let col = 0; col < 9; col++) {
      const piece = state.board[row][col]
      const cls = ['cell']
      const isFrom = has(marks.from, row, col)
      const isTo = has(marks.to, row, col)
      if (has(marks.targets, row, col)) cls.push('m-target')
      else if (isFrom && isTo)
        cls.push('m-both') // 動かす駒がいて、別の駒の行き先にもなる（囲い）
      else if (isTo) cls.push('m-to')
      else if (isFrom) cls.push('m-from')
      else if (reply?.to && reply.to.row === row && reply.to.col === col) cls.push('m-reply-to')
      else if (reply?.from && reply.from.row === row && reply.from.col === col)
        cls.push('m-reply-from')
      if (piece?.owner === 'gote') cls.push('gote-cell')
      const img = piece ? pieceTag(piece.type, piece.owner) : ''
      cells.push(`<div class="${cls.join(' ')}">${img}</div>`)
    }
    cells.push(`<div class="rank">${RANKS[row]}</div>`)
  }
  return `<div class="board ${size}">${cells.join('')}</div>`
}

const LEGEND = `<div class="legend">
<span><i class="sw m-from"></i>動かす駒</span>
<span><i class="sw m-to"></i>正解の行き先</span>
<span><i class="sw m-target"></i>ねらう／取る相手の駒</span>
<span><i class="sw m-both"></i>動かす駒がいて、別の駒の行き先でもある</span>
<span><b class="gote-mark">▼</b>相手の駒（逆さ向き）</span>
<span><i class="sw m-reply-from"></i><i class="sw m-reply-to"></i>相手の応手（元・先）</span>
</div>`

/**
 * 何手も続く問題: 正解の1つ目の手順で、最後の相手の手（アプリが自動で指す）の後の局面。
 * 相手の手の印と、そこからの正解（最後の自分の手）の行き先・取る駒の印をつける
 * （3手の問題なら「相手の応手の後」の局面と3手目）
 */
function replyView(
  p: GeneratedProblem,
): { state: BoardState; marks: BoardMarks; reply: ReplyMark; text: string } | null {
  const seq = p.moveTree[0]
  if (seq.length < 3) return null
  const last = seq.length - 1
  const state = finalState(p.sfen, seq.slice(0, last))
  const r = stepMove(seq[last - 1])
  const to = { row: r.charCodeAt(3) - 97, col: 9 - Number(r[2]) }
  const reply: ReplyMark =
    r[1] === '*' ? { to } : { from: { row: r.charCodeAt(1) - 97, col: 9 - Number(r[0]) }, to }
  // 同じ手順（最後の自分の手の前まで）に続く、最後の手の正解
  const prefix = seq.slice(0, last).map(stepMove).join(' ')
  const thirds = p.moveTree
    .filter((x) => x.length === seq.length && x.slice(0, last).map(stepMove).join(' ') === prefix)
    .map((x) => stepMove(x[last]))
  const pos = (m: string, k: 0 | 2) => ({ row: m.charCodeAt(k + 1) - 97, col: 9 - Number(m[k]) })
  const marks: BoardMarks = {
    from: thirds.filter((m) => m[1] !== '*').map((m) => pos(m, 0)),
    to: thirds.filter((m) => !state.board[pos(m, 2).row][pos(m, 2).col]).map((m) => pos(m, 2)),
    targets: thirds.filter((m) => state.board[pos(m, 2).row][pos(m, 2).col]).map((m) => pos(m, 2)),
  }
  const third = seq[last]
  const text = typeof third !== 'string' ? (third.instruction ?? '') : ''
  return { state, marks, reply, text }
}

function replyBoard(p: GeneratedProblem, size: 'large' | 'small'): string {
  const v = replyView(p)
  if (!v) return ''
  const label =
    p.moveTree[0].length > 3
      ? '△最後の相手の手の後（ここから自分が最後の手を指す）'
      : '△相手の応手の後（ここから自分が指す）'
  return `<div class="reply"><p class="label">${label}</p>${handHtml(v.state, 'gote')}${boardHtml(v.state, v.marks, size, v.reply)}${handHtml(v.state, 'sente')}<p class="bubble">${esc(v.text)}</p></div>`
}

function finalState(sfen: string, sequence: Step[]): BoardState {
  let s = parseSfen(sfen)
  for (const m of sequence) s = applyMoveFromSfen(s, stepMove(m)) ?? s
  return s
}

/** 難しさの星（★ やさしい / ★★ ふつう / ★★★ むずかしい） */
function stars(d: number | undefined): string {
  if (!d) return ''
  const label = ['', 'やさしい', 'ふつう', 'むずかしい'][d]
  return `<span class="stars s${d}" title="${label}">${'★'.repeat(d)}${'☆'.repeat(3 - d)} ${label}</span>`
}

function problemHtml(v: ViewProblem): string {
  const p = v.problem
  const state = parseSfen(p.sfen)
  const seqs = p.moveTree
    .map(
      (seq) =>
        `<li>${esc(describeSequence(p.sfen, seq))} <code>${esc(seq.map(stepMove).join(' '))}</code>${seq
          .map((step, k) =>
            typeof step !== 'string' && step.instruction
              ? `<br><span class="muted">${k + 1}手目の前の指示文: ${esc(step.instruction)}</span>`
              : '',
          )
          .join('')}</li>`,
    )
    .join('')
  const multi = p.moveTree[0].length > 1
  const after = multi
    ? `<details><summary>正解の手順（1つ目）を指した後の盤面</summary>${boardHtml(finalState(p.sfen, p.moveTree[0]), { from: [], to: [], targets: [] }, 'small')}${handHtml(finalState(p.sfen, p.moveTree[0]), 'sente')}</details>`
    : ''
  const rej = p.rejectedExample
  const rejected = rej
    ? `<details><summary>捨てた候補の例: ${esc(rej.reason)}</summary>${boardHtml(parseSfen(rej.sfen), rej.marks, 'small')}${handHtml(parseSfen(rej.sfen), 'sente')}<p class="muted">SFEN: <code>${esc(rej.sfen)}</code></p></details>`
    : '<p class="muted">捨てた候補: なし（1回目で採用）</p>'
  return `<section class="problem" id="${v.key}">
<h3>${esc(v.lesson)} 問${v.order} ${stars(p.difficulty)}</h3>
<p class="muted">${esc(v.section)} ／ 型 <code>${esc(p.patternId)}</code>: ${esc(v.description)}</p>
<div class="layout">
<div>${handHtml(state, 'gote')}${boardHtml(state, p.marks)}${handHtml(state, 'sente')}${replyBoard(p, 'small')}</div>
<div class="text">
<p class="label">指示文</p><p class="bubble">${esc(p.instruction)}</p>
<p class="label">正解（${p.moveTree.length}通り）${multi ? '<span class="muted">　▲自分 △相手（アプリが自動で指す）</span>' : ''}</p><ul class="answers">${seqs}</ul>
<p class="label">正解後の解説</p><p class="bubble">${esc(p.explanation)}</p>
${after}
${rejected}
<p class="muted">SFEN: <code>${esc(p.sfen)}</code> ／ 採用までの試行 ${p.attempts}回</p>
</div>
</div>
</section>`
}

const CSS = `
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Noto Sans JP",sans-serif;background:#f7f3ea;color:#2b2418;line-height:1.6}
main{max-width:1000px;margin:0 auto;padding:16px}
h1{font-size:1.4rem;margin:.5rem 0}
h2{font-size:1.15rem;margin:2rem 0 .5rem;padding-bottom:.25rem;border-bottom:2px solid #c9a96b}
h3{font-size:1.05rem;margin:0 0 .25rem}
nav a{display:inline-block;margin:0 .5rem .25rem 0;color:#7a4b12}
.problem{background:#fff;border-radius:12px;padding:14px;margin:12px 0;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.layout{display:grid;grid-template-columns:minmax(0,380px) 1fr;gap:16px;align-items:start}
@media (max-width:720px){.layout{grid-template-columns:1fr}}
.board{display:grid;grid-template-columns:14px repeat(9,1fr) 18px;width:100%;max-width:380px;background:#e8c27a;border:2px solid #6b4a1e;padding:2px}
.board.small{max-width:260px}
.board .file,.board .rank{font-size:11px;text-align:center;color:#5a3c12;display:flex;align-items:center;justify-content:center}
.board .cell{aspect-ratio:1/1.08;border:.5px solid #8a6a32;display:flex;align-items:center;justify-content:center;position:relative}
.pc{display:block;width:86%;aspect-ratio:140/148;background-size:contain;background-repeat:no-repeat;background-position:center}
.pc.gote{transform:rotate(180deg)}
/* 相手の駒の目印（「王」は逆さにしても同じ字に見えるため、向きだけでは分かりにくい） */
.gote-cell::after{content:"";position:absolute;top:2px;left:2px;width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-top:9px solid #b3261e}
.m-from{background:#9cc7ff}
.m-to{background:#9fe0a0}
.m-target{background:#ff9f9f}
.m-both{background:linear-gradient(135deg,#9cc7ff 50%,#9fe0a0 50%)}
.m-reply-from{background:#ffe2b8}
.m-reply-to{background:#ffbe6b}
.reply{margin-top:10px}
.cards{display:flex;gap:16px;align-items:flex-start}.cards>div{width:400px}
.legend{display:flex;flex-wrap:wrap;gap:10px;font-size:.85rem;margin:6px 0}
.legend .gote-mark{color:#b3261e;margin-right:4px}
.legend .sw{display:inline-block;width:14px;height:14px;border:1px solid #888;vertical-align:-2px;margin-right:4px}
.hand{font-size:.85rem;margin:4px 0;display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.hand .pc{width:26px;display:inline-block;vertical-align:middle}
.label{font-weight:700;margin:.6rem 0 .2rem;font-size:.9rem}
.bubble{background:#fff7e0;border:1px solid #ecd59a;border-radius:10px;padding:8px 10px;margin:0}
.answers{margin:0;padding-left:1.2rem;font-size:.9rem}
code{font-size:.8rem;background:#f1ece0;padding:0 3px;border-radius:3px;word-break:break-all}
.muted{color:#7d7464;font-size:.8rem;margin:.3rem 0}
.stars{font-size:.85rem;font-weight:700;margin-left:.4rem;color:#c9851a;white-space:nowrap}
.stars.s3{color:#b3261e}
.stars.s1{color:#4b8a3a}
details{margin:.6rem 0;font-size:.9rem}
summary{cursor:pointer;color:#7a4b12}
`

function pageHtml(): string {
  const groups = new Map<string, ViewProblem[]>()
  for (const v of problems) {
    const k = `${v.course} ／ ${v.section} ／ ${v.lesson}`
    groups.set(k, [...(groups.get(k) ?? []), v])
  }
  const nav = [...groups.entries()]
    .map(([k, list]) => `<a href="#${list[0].key}">${esc(k.split(' ／ ').pop() as string)}</a>`)
    .join('')
  const body = [...groups.entries()]
    .map(([k, list]) => `<h2>${esc(k)}</h2>${list.map(problemHtml).join('')}`)
    .join('')
  return `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>駒塾 自動生成レッスン 問題一覧</title><style>${CSS}
${PIECE_CSS}</style></head>
<body><main>
<h1>駒塾 自動生成レッスン 問題一覧</h1>
<p class="muted">seed=${seed} で生成した全${problems.length}問。盤面・正解・解説はすべて生成スクリプトが計算したもの（手では書いていない）。</p>
${LEGEND}
<nav>${nav}</nav>
${body}
</main></body></html>
`
}

/** PNG 用: 1問分の盤面だけのページ */
function cardHtml(v: ViewProblem): string {
  const state = parseSfen(v.problem.sfen)
  const multi = v.problem.moveTree[0].length > 2
  return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>${CSS}
${PIECE_CSS}
body{background:#fff;width:${multi ? 860 : 440}px}main{padding:14px 18px}.board{max-width:400px}</style></head>
<body><main><h3>${esc(v.lesson)} 問${v.order} ${stars(v.problem.difficulty)}</h3>
<div class="cards"><div>${handHtml(state, 'gote')}${boardHtml(state, v.problem.marks)}${handHtml(state, 'sente')}</div>${multi ? `<div>${replyBoard(v.problem, 'large')}</div>` : ''}</div>${LEGEND}
</main></body></html>`
}

// =============================================================================
// 出力
// =============================================================================

mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'index.html'), pageHtml())
console.log(`${join(outDir, 'index.html')}（${problems.length}問）`)

if (!values['no-png']) {
  if (!existsSync(CHROME)) {
    console.log('Google Chrome が見つからないため、PNG は作りませんでした')
  } else {
    const pngDir = join(outDir, 'png')
    mkdirSync(pngDir, { recursive: true })
    // 普段使いの Chrome のプロファイルに触れないよう、使い捨てのプロファイルで起動する
    const work = mkdtempSync(join(tmpdir(), 'lesson-viewer-'))
    try {
      for (const v of problems) {
        const html = join(work, `${v.key}.html`)
        writeFileSync(html, cardHtml(v))
        execFileSync(
          CHROME,
          [
            '--headless=new',
            '--disable-gpu',
            '--hide-scrollbars',
            `--user-data-dir=${join(work, 'profile')}`,
            `--window-size=${v.problem.moveTree[0].length > 2 ? 860 : 440},${v.problem.moveTree[0].length > 2 ? 760 : 620}`,
            '--force-device-scale-factor=2',
            `--screenshot=${join(pngDir, `${v.key}.png`)}`,
            `file://${html}`,
          ],
          { stdio: 'ignore' },
        )
      }
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
    console.log(`${pngDir}/*.png（${problems.length}枚）`)
  }
}
