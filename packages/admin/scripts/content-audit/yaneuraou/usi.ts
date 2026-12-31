/**
 * やねうら王（USI エンジン）を子プロセスで動かす小さな部品
 * （ribboneel の scripts/yaneuraou-selfplay/engine.ts をもとに、sfen の局面と searchmoves を渡せるようにした）
 *
 * 実行ファイルと評価ファイルはリポジトリに入れない。場所は環境変数で渡す。
 *   YANEURAOU_BIN（既定 ~/.komaneko/yaneuraou/YaneuraOu）
 *   YANEURAOU_EVAL_DIR（nn.bin のあるフォルダ。既定 ~/.komaneko/yaneuraou/eval）
 */

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

export interface Candidate {
  /** 手番の側から見た点数。詰みは ±(100000 - 手数) */
  score: number
  move: string
  pv: string[]
}

export const MATE = 100000
export const isMate = (s: number) => Math.abs(s) >= MATE - 1000
/** 詰ませる手数（正）・詰まされる手数（負）。詰みでなければ null */
export const mateLen = (s: number) =>
  s >= MATE - 1000 ? MATE - s : s <= -(MATE - 1000) ? -(MATE + s) : null

/** 実行ファイルと評価ファイルの場所（環境変数がなければ既定の場所） */
export function enginePaths(): { bin: string; evalDir: string } {
  return {
    bin: process.env.YANEURAOU_BIN ?? join(homedir(), '.komaneko/yaneuraou/YaneuraOu'),
    evalDir: process.env.YANEURAOU_EVAL_DIR ?? join(homedir(), '.komaneko/yaneuraou/eval'),
  }
}

/** やねうら王が使えるか。使えないときは、足りないものの説明 */
export function engineMissing(): string | null {
  const { bin, evalDir } = enginePaths()
  if (!existsSync(bin)) return `実行ファイルがない: ${bin}`
  if (!existsSync(join(evalDir, 'nn.bin'))) return `評価ファイルがない: ${join(evalDir, 'nn.bin')}`
  return null
}

export class UsiEngine {
  private proc: ChildProcessWithoutNullStreams
  private waiters: Array<{
    test: (line: string) => boolean
    resolve: (line: string) => void
    reject: (e: Error) => void
  }> = []
  dead: string | null = null
  private listeners: Array<(line: string) => void> = []

  constructor() {
    this.proc = spawn(enginePaths().bin, [], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.proc.on('exit', (code, sig) => {
      this.dead = `やねうら王が止まった（${code ?? sig}）`
      for (const w of this.waiters.splice(0)) w.reject(new Error(this.dead))
    })
    this.proc.stdin.on('error', () => {})
    const rl = createInterface({ input: this.proc.stdout })
    rl.on('line', (line) => {
      for (const l of this.listeners) l(line)
      const i = this.waiters.findIndex((w) => w.test(line))
      if (i >= 0) {
        const [w] = this.waiters.splice(i, 1)
        w?.resolve(line)
      }
    })
  }

  send(cmd: string) {
    this.proc.stdin.write(`${cmd}\n`)
  }

  private waitFor(test: (line: string) => boolean, timeoutMs = 120_000): Promise<string> {
    if (this.dead) return Promise.reject(new Error(this.dead))
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.test !== test)
        reject(new Error('やねうら王の答えが来ない（時間切れ）'))
      }, timeoutMs)
      this.waiters.push({
        test,
        resolve: (l) => {
          clearTimeout(timer)
          resolve(l)
        },
        reject: (e) => {
          clearTimeout(timer)
          reject(e)
        },
      })
    })
  }

  async init() {
    this.send('usi')
    await this.waitFor((l) => l === 'usiok')
    const set = (name: string, value: string | number) =>
      this.send(`setoption name ${name} value ${value}`)
    set('EvalDir', enginePaths().evalDir)
    set('FV_SCALE', 24)
    set('Threads', 1)
    set('USI_Hash', 256)
    set('BookFile', 'no_book')
    set('USI_OwnBook', 'false')
    // 角・飛・歩の不成も読む（問題の正解が不成のことがある）
    set('GenerateAllLegalMoves', 'true')
    set('NetworkDelay', 0)
    set('NetworkDelay2', 0)
    set('MinimumThinkingTime', 1)
    set('PvInterval', 0)
    this.send('isready')
    await this.waitFor((l) => l === 'readyok')
  }

  /** 局面（sfen ... moves ...）を読む。searchmoves を渡すと、その手の中だけ */
  async search(
    sfen: string,
    moves: readonly string[],
    opts: { nodes: number; multipv: number; searchmoves?: readonly string[] },
  ): Promise<Candidate[]> {
    this.send('usinewgame')
    this.send(`setoption name MultiPV value ${opts.multipv}`)
    this.send(`position sfen ${sfen}${moves.length > 0 ? ` moves ${moves.join(' ')}` : ''}`)
    const latest = new Map<number, Candidate>()
    const onLine = (line: string) => {
      if (!line.startsWith('info ') || !line.includes(' pv ')) return
      const t = line.split(/\s+/)
      if (t.includes('lowerbound') || t.includes('upperbound')) return
      const mi = t.indexOf('multipv')
      const multipv = mi >= 0 ? Number(t[mi + 1]) : 1
      const si = t.indexOf('score')
      if (si < 0) return
      const kind = t[si + 1]
      const raw = t[si + 2] ?? '0'
      let score: number
      if (kind === 'mate') {
        const neg = raw.startsWith('-')
        const n = Number.parseInt(raw.replace(/[+-]/, ''), 10)
        const len = Number.isFinite(n) ? n : 999
        score = neg ? -(MATE - len) : MATE - len
      } else score = Number(raw)
      const pv = t.slice(t.indexOf('pv') + 1)
      latest.set(multipv, { score, move: pv[0] ?? '', pv })
    }
    this.listeners.push(onLine)
    const sm =
      opts.searchmoves && opts.searchmoves.length > 0
        ? ` searchmoves ${opts.searchmoves.join(' ')}`
        : ''
    this.send(`go nodes ${opts.nodes}${sm}`)
    const line = await this.waitFor((l) => l.startsWith('bestmove'))
    this.listeners = this.listeners.filter((l) => l !== onLine)
    const best = line.split(/\s+/)[1]
    const out = [...latest.entries()].sort((a, b) => a[0] - b[0]).map(([, c]) => c)
    // 詰み・投了の局面（指せる手がない）
    if (out.length === 0 && best && best !== 'resign' && best !== 'win')
      out.push({ score: 0, move: best, pv: [best] })
    return out
  }

  async quit() {
    if (this.dead) return
    this.send('quit')
    await new Promise((r) => this.proc.once('exit', r))
  }
}
