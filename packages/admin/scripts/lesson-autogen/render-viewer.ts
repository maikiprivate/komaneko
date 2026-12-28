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
import {
  type BoardDiagram,
  DEFAULT_CHART_NOTE,
  type SlideStepContent,
  parseDiagramSquare,
  resolveDiagramRange,
  resolveSlideLayout,
} from '@komaneko/shared'
import { applyMoveFromSfen } from '../../src/lib/lesson/moveTreeUtils'
import { parseSfen } from '../../src/lib/shogi/sfen'
import type { BoardState, PieceType, Position } from '../../src/lib/shogi/types'
import { PIECE_NAMES } from '../../src/lib/shogi/types'
import {
  type BoardMarks,
  type GeneratedProblem,
  type LectureStep,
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
/** 座学のステップ（説明・クイズ）。castle のときだけ。指す問題と同じレッスンの見出しの下に、前に並べる */
interface ViewLecture {
  key: string
  course: string
  section: string
  lesson: string
  /** レッスンの中での順番（1から。指す問題も含めた通し番号） */
  order: number
  step: LectureStep
}
const lectures: ViewLecture[] = []
/** レッスンの見出しの並び（座学だけのレッスンも出すため） */
const lessonOrder: string[] = []

if (values.course === 'castle') {
  const { lessons } = generateCourse(castleCourse, createRng(seed), EXPORTED_AT)
  lessons.forEach((l, li) => {
    const n = String(li + 1).padStart(2, '0')
    lessonOrder.push(`${castleCourse.courseTitle} ／ ${l.sectionTitle} ／ ${l.lessonTitle}`)
    l.lecture.forEach((step, i) =>
      lectures.push({
        key: `castle${n}-s${i + 1}`,
        course: castleCourse.courseTitle,
        section: l.sectionTitle,
        lesson: l.lessonTitle,
        order: i + 1,
        step,
      }),
    )
    l.problems.forEach((p, i) =>
      problems.push({
        key: `castle${n}-${i + 1}`,
        course: castleCourse.courseTitle,
        section: l.sectionTitle,
        lesson: l.lessonTitle,
        order: i + 1,
        description: l.patterns[i].description,
        problem: p,
      }),
    )
  })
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
.kind{display:inline-block;font-size:.75rem;padding:1px 8px;border-radius:999px;vertical-align:2px;color:#fff}
.kind.slide{background:#7a4b12}.kind.quiz{background:#c9851a}
.diagram{max-width:330px}
.dg-files{display:grid;margin-right:18px;font-size:11px;text-align:center;color:#5a3c12}
.dg-body{display:flex}
.dg-board{position:relative;flex:1;background:#e8c27a;border:2px solid #6b4a1e;padding:2px}
.dg-cells{display:grid}
.dg-cells .cell{aspect-ratio:1/1.08;border:.5px solid #8a6a32;display:flex;align-items:center;justify-content:center;position:relative}
.dg-ranks{display:grid;width:18px;font-size:11px;color:#5a3c12;align-items:center;text-align:center}
.arrows{position:absolute;inset:2px;width:calc(100% - 4px);height:calc(100% - 4px);pointer-events:none}
.h-strong{background:#f0a050}
.h-soft{background:#f7d3a4}
.choices{margin:0;padding-left:1.4rem}
.layout-name{font-size:.75rem;font-weight:700;color:#8a3d0a;background:#ffe7d1;border-radius:999px;padding:1px 8px;margin-left:4px}
.lcard{background:#fff;border:2px solid #f0e0c8;border-radius:18px;padding:14px;max-width:330px;box-shadow:0 3px 0 #ebd5b5}
.lcard hr{border:none;height:2px;background:#f5e8d6;margin:10px 0}
.pt-label{font-size:.75rem;font-weight:700;color:#8a3d0a;background:#ffe7d1;border-radius:999px;padding:2px 10px}
.pt-head{font-size:1.1rem;font-weight:800;margin:.5rem 0 0}
.pt-row{display:flex;gap:8px;margin:6px 0;font-size:.9rem}
.pt-icon{font-size:.7rem;color:#b4520f;background:#fff0dc;border-radius:999px;padding:2px 6px;height:fit-content}
.ch-head{display:flex;justify-content:space-between;margin-bottom:8px}
.bar-row{display:grid;grid-template-columns:72px 1fr 28px;gap:8px;align-items:center;margin:6px 0;font-size:.85rem}
.bar-track{height:16px;background:#f5e8d6;border-radius:999px;overflow:hidden;display:block}
.bar-fill{display:block;height:100%;background:#e8691e;border-radius:999px}
.ch-scale{display:flex;justify-content:space-between;padding:0 36px 0 80px;font-size:.75rem;color:#7d7464}
.choices li.correct{font-weight:700;color:#2f6b2a}
summary{cursor:pointer;color:#7a4b12}
`

// =============================================================================
// 座学（説明・クイズ）の HTML
// =============================================================================

/** 盤の図（範囲だけを切り出し、強調と矢印をつける。アプリの BoardDiagram と同じ見せ方） */
function diagramHtml(d: BoardDiagram): string {
  const state = parseSfen(d.sfen)
  const r = resolveDiagramRange(d.range)
  const files: number[] = []
  for (let f = r.fileMax; f >= r.fileMin; f--) files.push(f)
  const ranks: number[] = []
  for (let k = r.rankMin; k <= r.rankMax; k++) ranks.push(k)
  const tone = new Map((d.highlights ?? []).map((h) => [h.square, h.tone]))
  const cells: string[] = []
  for (const rank of ranks) {
    for (const file of files) {
      const piece = state.board[rank - 1][9 - file]
      const t = tone.get(`${file}${String.fromCharCode(96 + rank)}`)
      const cls = ['cell', t ? `h-${t}` : '', piece?.owner === 'gote' ? 'gote-cell' : '']
      cells.push(
        `<div class="${cls.join(' ').trim()}">${piece ? pieceTag(piece.type, piece.owner) : ''}</div>`,
      )
    }
  }
  const w = files.length
  const h = ranks.length
  // 矢印: マスの中心どうしを結ぶ（座標はマス単位）
  const center = (sq: string) => {
    const p = parseDiagramSquare(sq)
    if (!p) return { x: 0, y: 0 }
    return { x: r.fileMax - p.file + 0.5, y: p.rank - r.rankMin + 0.5 }
  }
  const arrows = (d.arrows ?? [])
    .map((a) => {
      const f = center(a.from)
      const t = center(a.to)
      return `<line x1="${f.x}" y1="${f.y}" x2="${t.x}" y2="${t.y}" />`
    })
    .join('')
  const svg = arrows
    ? `<svg class="arrows" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><defs><marker id="ah" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#e07a1f"/></marker></defs><g stroke="#e07a1f" stroke-width="0.12" stroke-linecap="round" marker-end="url(#ah)">${arrows}</g></svg>`
    : ''
  const fileLabels = files.map((f) => `<div class="file">${FILES[9 - f]}</div>`).join('')
  const rankLabels = ranks.map((k) => `<div class="rank">${RANKS[k - 1]}</div>`).join('')
  const range = d.range
    ? `筋${d.range.fileMax}〜${d.range.fileMin}・段${d.range.rankMin}〜${d.range.rankMax}`
    : '盤全体'
  return `<div class="diagram" style="--w:${w};--h:${h}">
<div class="dg-files" style="grid-template-columns:repeat(${w},1fr)">${fileLabels}</div>
<div class="dg-body"><div class="dg-board"><div class="dg-cells" style="grid-template-columns:repeat(${w},1fr)">${cells.join('')}</div>${svg}</div><div class="dg-ranks" style="grid-template-rows:repeat(${h},1fr)">${rankLabels}</div></div>
<p class="muted">範囲: ${range} ／ SFEN: <code>${esc(d.sfen)}</code></p>
</div>`
}

const LAYOUT_NAMES = {
  character: '案A 駒猫が主役',
  points: '案B ポイントカード',
  chart: '案C 図解つき',
} as const

/** 図のない説明（見せ方ごとに、アプリと同じ並びで出す） */
function noDiagramSlideHtml(key: string, c: SlideStepContent): string {
  const layout = resolveSlideLayout(c) ?? 'character'
  let card = ''
  if (layout === 'points' && c.points) {
    const items = c.points.items
      .map(
        (i) =>
          `<div class="pt-row"><span class="pt-icon">${esc(i.icon ?? 'check')}</span><div><b>${esc(i.title)}</b><br>${esc(i.text)}</div></div>`,
      )
      .join('')
    card = `<div class="lcard"><span class="pt-label">ポイント</span><p class="pt-head">${esc(c.points.headline)}</p><hr>${items}</div>`
  } else if (layout === 'chart' && c.chart) {
    const bars = c.chart.bars
      .map(
        (b) =>
          `<div class="bar-row"><span class="bar-label">${esc(b.label)}</span><span class="bar-track"><span class="bar-fill" style="width:${b.value}%"></span></span><span class="muted">${b.value}</span></div>`,
      )
      .join('')
    card = `<div class="lcard"><div class="ch-head"><b>${esc(c.chart.title)}</b><span class="muted">${esc(c.chart.note ?? DEFAULT_CHART_NOTE)}</span></div>${bars}<div class="ch-scale"><span>${esc(c.chart.minLabel)}</span><span>${esc(c.chart.maxLabel)}</span></div></div>`
  }
  return `<section class="problem lecture" id="${key}">
<h3><span class="kind slide">説明</span> ${esc(c.title)} <span class="layout-name">${LAYOUT_NAMES[layout]}</span></h3>
<div class="layout"><div>${card || '<p class="muted">盤の図なし（大きな駒猫と吹き出し）</p>'}</div><div class="text"><p class="label">駒猫</p><p class="bubble">${esc(c.body)}</p><p class="muted">${c.body.length}字</p></div></div>
</section>`
}

function lectureHtml(v: ViewLecture): string {
  const { step } = v
  const diagram = step.content.diagram
    ? diagramHtml(step.content.diagram)
    : '<p class="muted">盤の図なし</p>'
  if (step.type === 'slide' && !step.content.diagram) {
    return noDiagramSlideHtml(v.key, step.content)
  }
  if (step.type === 'slide') {
    return `<section class="problem lecture" id="${v.key}">
<h3><span class="kind slide">説明</span> ${esc(step.content.title)}</h3>
<div class="layout"><div>${diagram}</div><div class="text"><p class="label">駒猫</p><p class="bubble">${esc(step.content.body)}</p><p class="muted">${step.content.body.length}字</p></div></div>
</section>`
  }
  const choices = step.content.choices
    .map(
      (c, i) =>
        `<li class="${i === step.content.answerIndex ? 'correct' : ''}">${i === step.content.answerIndex ? '◯ ' : ''}${esc(c)}</li>`,
    )
    .join('')
  return `<section class="problem lecture" id="${v.key}">
<h3><span class="kind quiz">クイズ</span> ${esc(step.content.question)}</h3>
<div class="layout"><div>${diagram}</div><div class="text"><p class="label">選択肢（◯ が正解）</p><ol class="choices">${choices}</ol><p class="label">答えたあとの解説</p><p class="bubble">${esc(step.content.explanation)}</p></div></div>
</section>`
}

function pageHtml(): string {
  const groups = new Map<string, { lectures: ViewLecture[]; problems: ViewProblem[] }>()
  for (const k of lessonOrder) groups.set(k, { lectures: [], problems: [] })
  const groupOf = (v: { course: string; section: string; lesson: string }) => {
    const k = `${v.course} ／ ${v.section} ／ ${v.lesson}`
    const g = groups.get(k) ?? { lectures: [], problems: [] }
    groups.set(k, g)
    return g
  }
  for (const v of lectures) groupOf(v).lectures.push(v)
  for (const v of problems) groupOf(v).problems.push(v)
  const firstKey = (g: { lectures: ViewLecture[]; problems: ViewProblem[] }) =>
    (g.lectures[0] ?? g.problems[0])?.key ?? ''
  const nav = [...groups.entries()]
    .map(([k, g]) => `<a href="#${firstKey(g)}">${esc(k.split(' ／ ').pop() as string)}</a>`)
    .join('')
  const body = [...groups.entries()]
    .map(([k, g]) => {
      const counts =
        g.lectures.length > 0
          ? `<p class="muted">説明${g.lectures.filter((x) => x.step.type === 'slide').length}・クイズ${g.lectures.filter((x) => x.step.type === 'quiz').length}・指す問題${g.problems.length}${g.problems.length === 0 ? '（座学だけ。ハートを使わない）' : ''}</p>`
          : ''
      return `<h2>${esc(k)}</h2>${counts}${g.lectures.map(lectureHtml).join('')}${g.problems.map(problemHtml).join('')}`
    })
    .join('')
  const lectureNote =
    lectures.length > 0 ? `座学のステップ（説明・クイズ）${lectures.length}個と、` : ''
  return `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>駒塾 自動生成レッスン 問題一覧</title><style>${CSS}
${PIECE_CSS}</style></head>
<body><main>
<h1>駒塾 自動生成レッスン 問題一覧</h1>
<p class="muted">seed=${seed} で生成した${lectureNote}全${problems.length}問。指す問題の盤面・正解・解説は生成スクリプトが計算したもの（手では書いていない）。座学の文と図は patterns/castleLecture.ts に手で書いたもの。</p>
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
console.log(`${join(outDir, 'index.html')}（座学${lectures.length}・${problems.length}問）`)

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
