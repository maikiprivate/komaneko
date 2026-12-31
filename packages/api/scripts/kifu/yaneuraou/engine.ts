/**
 * やねうら王（USI エンジン）を子プロセスで動かす小さな部品
 *
 * - 実行ファイルと評価ファイル（nn.bin）はリポジトリに入れない（setup.sh で ~/.komaneko/yaneuraou に入れる）
 * - 1 つのエンジンは 1 スレッドで動かす（他の作業とぶつからないように）
 * - 定跡は使わない（go searchmoves は定跡の手を優先すると効かないため）
 */

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

export interface Candidate {
  multipv: number
  /** 手番の側から見た点数（詰みは ±(100000 - 手数)） */
  score: number
  move: string
  pv: string[]
}

export interface SearchResult {
  bestmove: string
  candidates: Candidate[]
}

export interface EngineOptions {
  bin: string
  evalDir: string
  /** 水匠5 は 24 */
  fvScale?: number
  hashMb?: number
  threads?: number
}

export class UsiEngine {
  private proc: ChildProcessWithoutNullStreams
  private waiters: Array<{ test: (line: string) => boolean; resolve: (line: string) => void }> = []
  private listeners: Array<(line: string) => void> = []

  constructor(private readonly opts: EngineOptions) {
    this.proc = spawn(opts.bin, [], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.proc.on('error', (e) => {
      throw new Error(
        `やねうら王を起動できません（${opts.bin}）: ${e.message}。setup.sh を動かしてください`,
      )
    })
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

  private waitFor(test: (line: string) => boolean): Promise<string> {
    return new Promise((resolve) => this.waiters.push({ test, resolve }))
  }

  async init() {
    this.send('usi')
    await this.waitFor((l) => l === 'usiok')
    const set = (name: string, value: string | number) =>
      this.send(`setoption name ${name} value ${value}`)
    set('EvalDir', this.opts.evalDir)
    set('FV_SCALE', this.opts.fvScale ?? 24)
    set('Threads', this.opts.threads ?? 1)
    set('USI_Hash', this.opts.hashMb ?? 128)
    // 定跡はエンジンに持たせない（序盤はこちらで決める）
    set('BookFile', 'no_book')
    set('USI_OwnBook', 'false')
    // 点数がこれより悪くなったら投了する（対局を短くする）
    set('ResignValue', 3000)
    set('NetworkDelay', 0)
    set('NetworkDelay2', 0)
    set('MinimumThinkingTime', 1)
    set('PvInterval', 0)
    this.send('isready')
    await this.waitFor((l) => l === 'readyok')
    this.send('usinewgame')
  }

  /**
   * position を送って考えさせる
   * @param moves これまでの指し手（USI）
   * @param searchmoves この手の中からだけ選ばせる（空なら全部）
   */
  async search(
    moves: readonly string[],
    opts: { nodes: number; multipv: number; searchmoves?: readonly string[] },
  ): Promise<SearchResult> {
    this.send(`setoption name MultiPV value ${opts.multipv}`)
    this.send(moves.length > 0 ? `position startpos moves ${moves.join(' ')}` : 'position startpos')
    const latest = new Map<number, Candidate>()
    const onLine = (line: string) => {
      if (!line.startsWith('info ') || !line.includes(' pv ')) return
      const t = line.split(/\s+/)
      const get = (k: string) => {
        const i = t.indexOf(k)
        return i >= 0 ? t[i + 1] : undefined
      }
      if (t.includes('lowerbound') || t.includes('upperbound')) return
      const multipv = Number(get('multipv') ?? 1)
      const si = t.indexOf('score')
      if (si < 0) return
      const kind = t[si + 1]
      const raw = t[si + 2] ?? '0'
      let score: number
      if (kind === 'mate') {
        const n = Number.parseInt(raw.replace('+', ''), 10)
        const neg = raw.startsWith('-')
        score = neg ? -(100000 - Math.abs(n || 0)) : 100000 - Math.abs(n || 0)
      } else score = Number(raw)
      const pv = t.slice(t.indexOf('pv') + 1)
      latest.set(multipv, { multipv, score, move: pv[0] ?? '', pv })
    }
    this.listeners.push(onLine)
    const sm =
      opts.searchmoves && opts.searchmoves.length > 0
        ? ` searchmoves ${opts.searchmoves.join(' ')}`
        : ''
    this.send(`go nodes ${opts.nodes}${sm}`)
    const line = await this.waitFor((l) => l.startsWith('bestmove'))
    this.listeners = this.listeners.filter((l) => l !== onLine)
    const bestmove = line.split(/\s+/)[1] ?? 'resign'
    const candidates = [...latest.values()].sort((a, b) => a.multipv - b.multipv)
    return { bestmove, candidates }
  }

  async quit() {
    this.send('quit')
    await new Promise((r) => this.proc.once('exit', r))
  }
}
