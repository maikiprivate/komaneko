/**
 * やねうら王の読み（read.ts）から、1問の判定を作る
 *
 * 判定の目安（点数は水匠5、歩 ≒ 100点。くわしくは docs/research/yaneuraou-lesson-check.md）:
 * - 詰み（7手以内・王手で詰ますもの）: 正解の手が詰ませるか。正解でない王手で、同じ速さ・より速く詰むか
 * - それ以外: 最善と正解の差。150点以内は問題なし、150〜300点は要確認、300点以上は直すべき
 * - 正解にしている手が2つ以上あるとき、その1つ1つも同じ目安で見る
 * - 正解でない手が、正解から 50点以内なら「同じくらいの手」（要確認）
 * - 相手の応手: 相手の最善との差。150〜300点は要確認、300点以上は直すべき
 * - 片方の玉を置いた局面は、置く場所を変えた読みでも出る指摘だけを残す
 * - 両方の玉がない局面は、点数をあてにせず「参考」にする（判定は自作の駒の損得の読み）
 */

import { goalOf } from '../auditCore'
import { encodeUsi, parseSfen, toJapanese, toPosition } from '../engine'
import type { EngineResult } from './read'
import { isMate, mateLen } from './usi'

const OK_DIFF = 150
const BAD_DIFF = 300
const SAME = 50
/** 詰みとして見る長さ */
const MATE_MAX = 7
/** 点数の上限（これより大きい差は同じに見る） */
const CAP = 3000
/** どちらも勝ち（負け）と見る点数 */
const SETTLED = 2000

export type Level = 'ok' | 'check' | 'fix'
export interface Finding {
  kind:
    | 'mate-missed' // 詰みがあるのに正解の手では詰まない
    | 'mate-faster' // 正解でない手のほうが速く詰む
    | 'mate-alt' // 正解でない手でも同じ速さで詰む
    | 'better' // 正解よりはっきりよい手（300点以上）
    | 'worse' // 正解が最善から150〜300点
    | 'equal' // 正解でない手が同じくらいよい
    | 'reply' // 相手の応手が最善でない
    | 'promo' // 成・不成のちがいだけで同じくらいよい
    | 'mate-drop' // 同じ駒を別のマスに打っても同じ速さで詰む
    | 'mate-quiet' // 王手でない手でも同じ速さで詰む（参考）
    | 'bad-correct' // 正解にしている手の中に、はっきり悪い手がある
  level: Level
  /** 何手目（0 = はじめの局面） */
  ply: number
  text: string
  best?: { move: string; ja: string; score: number }
  correct?: { move: string; ja: string; score: number }
}

export interface Verdict {
  id: string
  where: string
  origin: string
  chapter: string
  sfen: string
  readSfen: string
  addedKings: string[]
  kings: 'both' | 'one-added' | 'none'
  goal: string
  instruction: string
  moveTree: string[][]
  level: Level
  /** 両方の玉がない局面で、点数をあてにしないもの */
  referenceOnly: boolean
  findings: Finding[]
  selfFlags: string[]
  /** 自作の点検との比べ（both / engine-only / self-only / none） */
  compare: string
  /** 自作の点検の、正解のあとの駒の損得（いちばん悪い手順） */
  selfLineGain: number | null
}

const fmt = (s: number) => {
  const m = mateLen(s)
  if (m === null)
    return s >= CAP ? '+3000以上' : s <= -CAP ? '-3000以下' : `${s > 0 ? '+' : ''}${s}`
  return m > 0 ? `${m}手詰め` : `${-m}手で詰まされる`
}
export const scoreText = fmt

function jaOf(sfen: string, prefix: string[], usi: string): string {
  try {
    const pos = toPosition(parseSfen(sfen))
    for (const m of prefix) pos.doMove(encodeUsi(m))
    const from = usi.includes('*') ? '' : `(${usi[0]}${'abcdefghi'.indexOf(usi[1]) + 1})`
    return `${pos.side === 0 ? '▲' : '△'}${toJapanese(pos, encodeUsi(usi))}${from}`
  } catch {
    return usi
  }
}

/** その手が王手か（詰将棋のルールでは、詰ます側の手はすべて王手） */
function givesCheck(sfen: string, prefix: string[], usi: string): boolean {
  try {
    const pos = toPosition(parseSfen(sfen))
    for (const m of prefix) pos.doMove(encodeUsi(m))
    const me = pos.side
    pos.doMove(encodeUsi(usi))
    return pos.inCheck(me ^ 1)
  } catch {
    return false
  }
}

/** 読み筋の、詰ます側の手がすべて王手か（玉が動けなくなるだけの「詰み」を除く） */
function pvAllChecks(sfen: string, prefix: string[], pv: string[]): boolean {
  try {
    const pos = toPosition(parseSfen(sfen))
    for (const m of prefix) pos.doMove(encodeUsi(m))
    const me = pos.side
    for (const m of pv) {
      const mover = pos.side
      pos.doMove(encodeUsi(m))
      if (mover === me && !pos.inCheck(me ^ 1)) return false
    }
    return true
  } catch {
    return false
  }
}

const samePieceMove = (a: string, b: string) => a.replace('+', '') === b.replace('+', '') && a !== b

/**
 * 指示文が手の種類を決めているか。「王手をかける」なら王手の中で、「王手をしないで」なら王手でない手の中で比べる
 * （はじめの局面の手だけ。指示にない種類の手がよくても、その問題の答えにはならない）
 */
export function moveKindOf(instruction: string): 'check' | 'quiet' | null {
  if (/王手[」』]?をしない|王手をせず|王手でない/.test(instruction)) return 'quiet'
  if (/王手[」』]?を(かけ|する)/.test(instruction)) return 'check'
  return null
}

/** 1つの読み（玉を置いた場所ごと）から、指摘を作る */
export function findingsOf(
  r: EngineResult,
  goal: string,
  kind: 'check' | 'quiet' | null = null,
): Finding[] {
  const v = { findings: [] as Finding[] }
  for (const n of r.nodes) {
    const ply = n.prefix.length
    // 点数をそろえる: 詰みは、詰まされる玉がもとからある玉で、7手以内のときだけ詰みとして見る。
    // それ以外（置いた玉の詰み・長い詰み）と大きな点数は ±CAP にする
    const placedK = r.addedKings.some((k) => k.startsWith('先玉'))
    const placedk = r.addedKings.some((k) => k.startsWith('後玉'))
    const norm = (sc: number) => {
      const m = mateLen(sc)
      if (m !== null) {
        const matedIsGote = (n.side === 'sente') === m > 0
        const placed = matedIsGote ? placedk : placedK
        if (Math.abs(m) <= MATE_MAX && !placed) return sc
        return m > 0 ? CAP : -CAP
      }
      return Math.max(-CAP, Math.min(CAP, sc))
    }
    // 置いた玉に王手をかける手を除いて読み直した結果があれば、そちらを使う（read.ts の noCheck）
    const n2 = n as typeof n & { noCheck?: typeof n.top; checking?: string[] }
    const chk = new Set(n2.checking ?? [])
    const top = n2.noCheck ? n2.noCheck : n.top
    const all = new Map<string, number>()
    const pvOf = new Map<string, string[]>()
    for (const c of [...top, ...n.extra, ...n.top.filter((c) => !chk.has(c.move))])
      if (!all.has(c.move)) {
        all.set(c.move, norm(c.score))
        pvOf.set(c.move, c.pv)
      }
    // 詰み（7手以内）は、読み筋の詰ます側の手がすべて王手のときだけ詰みとして見る。
    // やねうら王は「指せる手がなくなった」ら詰みと数えるが、駒塾の詰みは王手で詰ませること
    const tsume = (m: string) => pvAllChecks(r.readSfen, n.prefix, pvOf.get(m) ?? [m])
    if (n.side === 'sente')
      for (const [m, sc] of all) if (isMate(sc) && sc > 0 && !tsume(m)) all.set(m, CAP)
    // 指示文が決めた種類の手だけで比べる（正解にしている手は残す）
    if (kind && ply === 0)
      for (const m of [...all.keys()])
        if (!n.listed.includes(m) && givesCheck(r.readSfen, n.prefix, m) !== (kind === 'check'))
          all.delete(m)
    const best0 = [...all.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([move, score]) => ({ move, score }))[0]
    if (!best0) continue
    const best = best0
    const ja = (m: string) => jaOf(r.readSfen, n.prefix, m)
    const listedScores = n.listed.map((m) => ({ m, s: all.get(m) ?? Number.NEGATIVE_INFINITY }))
    const bc = listedScores.reduce((a, b) => (b.s > a.s ? b : a))
    const bestObj = { move: best.move, ja: ja(best.move), score: best.score }
    const corrObj = { move: bc.m, ja: ja(bc.m), score: bc.s }
    // どちらも大きく勝ち・どちらも大きく負けなら、差は問わない
    const settled = (x: number) => !isMate(x) && Math.abs(x) >= SETTLED
    const bothSettled =
      settled(best.score) && settled(bc.s) && Math.sign(best.score) === Math.sign(bc.s)
    if (bothSettled && n.side === 'gote') continue
    if (n.side === 'gote') {
      // 相手の応手（moveTree にあるのは1つのことが多い。いちばんよいものを見る）
      const diff = best.score - bc.s
      if (isMate(best.score) && best.score > 0 && !(isMate(bc.s) && bc.s > 0)) {
        v.findings.push({
          kind: 'reply',
          level: 'fix',
          ply,
          text: `相手に詰みがあるのに、応手は詰ませない（相手の最善 ${ja(best.move)} ${fmt(best.score)}、応手 ${ja(bc.m)} ${fmt(bc.s)}）`,
          best: bestObj,
          correct: corrObj,
        })
      } else if (isMate(bc.s) && bc.s < 0 && !(isMate(best.score) && best.score < 0)) {
        v.findings.push({
          kind: 'reply',
          level: 'fix',
          ply,
          text: `相手の応手 ${ja(bc.m)} は詰まされる手。最善の ${ja(best.move)} なら ${fmt(best.score)}（相手から見て）`,
          best: bestObj,
          correct: corrObj,
        })
      } else if (!isMate(best.score) && diff >= OK_DIFF) {
        v.findings.push({
          kind: 'reply',
          level: diff >= BAD_DIFF ? 'fix' : 'check',
          ply,
          text: `相手の応手 ${ja(bc.m)}（${fmt(bc.s)}）より、${ja(best.move)}（${fmt(best.score)}）が ${diff}点よい（相手から見て）`,
          best: bestObj,
          correct: corrObj,
        })
      }
      continue
    }
    // 自分の番
    // 正解にしている手（2つ以上あるとき）の中に、はっきり悪い手がないか
    for (const { m, s: sc } of listedScores) {
      if (
        m === bc.m ||
        !Number.isFinite(sc) ||
        n.listed.some((x) => samePieceMove(x, m) && x === bc.m)
      )
        continue
      const bestMates = isMate(best.score) && best.score > 0
      const mated = isMate(sc) && sc < 0
      const d = best.score - sc
      let level: Level | null = null
      // 詰みがあっても、詰ませる問題でなく、その手でも大きく勝ち（1000点以上）なら問わない（王手をかける・詰めろの問題）
      if (bestMates)
        level = (mateLen(sc) ?? 0) > 0 || (goal !== 'mate' && sc >= 1000) ? null : 'fix'
      // どの手でも負け（最善でも -1500 点以下）なら、詰まされる手でも要確認にとどめる
      else if (mated) level = best.score <= -1500 ? 'check' : 'fix'
      else if (!isMate(best.score) && d >= OK_DIFF) level = d >= BAD_DIFF ? 'fix' : 'check'
      if (!level) continue
      if (settled(best.score) && settled(sc) && Math.sign(best.score) === Math.sign(sc)) continue
      v.findings.push({
        kind: 'bad-correct',
        level,
        ply,
        text: `正解に入っている ${ja(m)}（${fmt(sc)}）は、最善 ${ja(best.move)}（${fmt(best.score)}）より悪い${Number.isFinite(d) && !bestMates && !mated ? `（${d >= 2 * CAP - 1 ? '大差' : `${d}点`}）` : ''}`,
        best: bestObj,
        correct: { move: m, ja: ja(m), score: sc },
      })
    }
    const wrong = [...all.entries()].filter(([m]) => !n.listed.includes(m))
    if (bothSettled) continue
    if (isMate(best.score) && best.score > 0) {
      const cm = mateLen(bc.s)
      if (cm === null || cm < 0) {
        v.findings.push({
          kind: 'mate-missed',
          level: goal === 'mate' ? 'fix' : 'check',
          ply,
          text: `${fmt(best.score)}があるのに（${ja(best.move)}）、正解 ${ja(bc.m)} では詰まない（${fmt(bc.s)}）`,
          best: bestObj,
          correct: corrObj,
        })
      } else {
        const faster = wrong.filter(
          ([m, sc]) =>
            (mateLen(sc) ?? 0) > 0 &&
            (mateLen(sc) as number) < cm &&
            givesCheck(r.readSfen, n.prefix, m),
        )
        const alt = wrong.filter(([, sc]) => mateLen(sc) === cm)
        if (faster.length > 0)
          v.findings.push({
            kind: 'mate-faster',
            level: 'fix',
            ply,
            text: `正解 ${ja(bc.m)}（${fmt(bc.s)}）より速い詰み: ${faster.map(([m, sc]) => `${ja(m)} ${fmt(sc)}`).join('、')}`,
            best: bestObj,
            correct: corrObj,
          })
        // 正解と同じ駒を、別のマスに打つだけの詰み（遠くから打つ・近くに打つ）は軽く見る
        const dropKind = (m: string) => (m.includes('*') ? m[0] : null)
        const sameDrop = ([m]: [string, number]) =>
          dropKind(m) !== null && n.listed.some((x) => dropKind(x) === dropKind(m))
        // 王手でない手からの詰み（詰めろ・必至）は、詰将棋のルールでは別の詰みにならないので数えない
        const checks = alt.filter(([m]) => givesCheck(r.readSfen, n.prefix, m))
        const quiet = alt.filter(([m]) => !givesCheck(r.readSfen, n.prefix, m))
        const other = checks.filter((x) => !sameDrop(x))
        const drops = checks.filter(sameDrop)
        if (quiet.length > 0)
          v.findings.push({
            kind: 'mate-quiet',
            level: 'ok',
            ply,
            text: `王手でない手でも ${cm}手で詰む（詰めろ）: ${quiet.map(([m]) => ja(m)).join('、')}`,
            best: bestObj,
            correct: corrObj,
          })
        if (other.length > 0)
          v.findings.push({
            kind: 'mate-alt',
            level: goal === 'mate' ? 'fix' : 'check',
            ply,
            text: `正解でない手でも同じ ${cm}手で詰む: ${other.map(([m]) => ja(m)).join('、')}`,
            best: bestObj,
            correct: corrObj,
          })
        if (drops.length > 0)
          v.findings.push({
            kind: 'mate-drop',
            level: 'check',
            ply,
            text: `同じ駒を別のマスに打っても ${cm}手で詰む: ${drops.map(([m]) => ja(m)).join('、')}`,
            best: bestObj,
            correct: corrObj,
          })
      }
      continue
    }
    if (isMate(bc.s) && bc.s > 0) continue // 正解が詰み（エンジンの上位より良い）
    const diff = best.score - bc.s
    if (diff >= OK_DIFF && best.move !== bc.m) {
      const promoOnly = n.listed.some((m) => samePieceMove(m, best.move))
      v.findings.push({
        kind: promoOnly ? 'promo' : diff >= BAD_DIFF ? 'better' : 'worse',
        level: diff >= BAD_DIFF ? 'fix' : 'check',
        ply,
        text: `最善 ${ja(best.move)}（${fmt(best.score)}）が、正解 ${ja(bc.m)}（${fmt(bc.s)}）より ${Number.isFinite(diff) ? diff : '?'}点よい${promoOnly ? '（成・不成のちがい）' : ''}`,
        best: bestObj,
        correct: corrObj,
      })
    }
    const near = wrong.filter(([, sc]) => sc >= bc.s - SAME && !(isMate(sc) && sc < 0))
    if (near.length > 0 && diff < OK_DIFF) {
      const promoOnly = near.every(([m]) => n.listed.some((x) => samePieceMove(x, m)))
      v.findings.push({
        kind: promoOnly ? 'promo' : 'equal',
        level: 'check',
        ply,
        text: `正解 ${ja(bc.m)}（${fmt(bc.s)}）と同じくらいの手: ${near
          .slice(0, 4)
          .map(([m, sc]) => `${ja(m)} ${fmt(sc)}`)
          .join('、')}${near.length > 4 ? ` ほか${near.length - 4}` : ''}`,
        best: bestObj,
        correct: corrObj,
      })
    }
  }
  return v.findings
}

export interface Judgement {
  level: Level
  kings: 'both' | 'one-added' | 'none'
  /** 両方の玉がない局面で、点数をあてにしないもの */
  referenceOnly: boolean
  findings: Finding[]
}

/**
 * 1問の判定。readings[0] はいちばん遠い所に玉を置いた読み、readings[1..] は置く場所を変えた読み（片方の玉がないときだけ）
 */
export function judge(readings: EngineResult[], instruction: string): Judgement {
  const [r] = readings
  const goal = goalOf(instruction)
  const nKings = r.addedKings.length
  const v: Judgement = {
    level: 'ok',
    kings: nKings === 0 ? 'both' : nKings === 1 ? 'one-added' : 'none',
    referenceOnly: false,
    findings: [],
  }
  if (r.error) {
    v.findings.push({ kind: 'better', level: 'check', ply: 0, text: `読めなかった: ${r.error}` })
    v.level = 'check'
    return v
  }
  v.findings = findingsOf(r, goal, moveKindOf(instruction))
  // 片方の玉を置いた局面は、置く場所を変えた読み（alt・mid）でも同じ指摘が出るときだけ残す。差は小さいほうを使う
  for (const other of readings.slice(1)) {
    if (!other || other.error || v.kings !== 'one-added') continue
    const fs2 = findingsOf(other, goal, moveKindOf(instruction))
    v.findings = v.findings.flatMap((f) => {
      if (f.level === 'ok') return [f]
      const g = fs2.find((x) => x.kind === f.kind && x.ply === f.ply)
      if (!g)
        return [{ ...f, level: 'ok' as Level, text: `${f.text}（玉を置く場所を変えると出ない）` }]
      const gap = (x: Finding) => (x.best && x.correct ? x.best.score - x.correct.score : 0)
      const rank = { ok: 0, check: 1, fix: 2 }
      const pick = gap(g) < gap(f) ? g : f
      return [{ ...pick, level: rank[g.level] < rank[f.level] ? g.level : f.level }]
    })
  }
  // 両方の玉がない局面: 玉を置いた点数は、玉どうしの競争（と金づくり・入玉）が大きく入ってあてにならない。
  // やねうら王の結果は「参考」にして、判定は自作の駒の損得の読み（self）で見る
  if (v.kings === 'none') v.referenceOnly = true
  // 「その他」のねらい（駒の動かし方を教えるだけ）の「同じくらいの手」は数えない
  // 指示文が棋譜の手（「▲４八飛」など）を言う問題は、手が1つに決まっているので、点数の差は問わない
  const kifu = /[「『][▲△]/.test(instruction)
  for (const f of v.findings) {
    if ((f.kind === 'equal' || f.kind === 'promo') && goal === 'other') f.level = 'ok'
    if (kifu && ['better', 'worse', 'equal', 'promo', 'bad-correct'].includes(f.kind))
      f.level = 'ok'
    // 「成る」と指示している問題の成・不成
    if (f.kind === 'promo' && /成る|成って|成り/.test(instruction)) f.level = 'ok'
    // 片方の玉を置いた局面は駒が少なく、同じ点（0 など）が並びやすいので「同じくらいの手」は数えない
    if (f.kind === 'equal' && v.kings === 'one-added') f.level = 'ok'
    if (v.referenceOnly && f.level !== 'ok') f.level = 'ok'
  }
  // どちらも 1500 点以上の負け（勝ち）の局面は、差が大きくても要確認にとどめる
  for (const f of v.findings)
    if (
      f.level === 'fix' &&
      f.best &&
      f.correct &&
      !isMate(f.best.score) &&
      !isMate(f.correct.score)
    ) {
      const a = f.best.score
      const b = f.correct.score
      if (Math.sign(a) === Math.sign(b) && Math.min(Math.abs(a), Math.abs(b)) >= 1500)
        f.level = 'check'
    }
  const lv = v.findings.map((f) => f.level)
  v.level = lv.includes('fix') ? 'fix' : lv.includes('check') ? 'check' : 'ok'
  return v
}
