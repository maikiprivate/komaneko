/**
 * USI エンジン（やねうら王）を子プロセスで動かす
 *
 * - 1つのプロセスを使い回す（起動と評価ファイルの読み込みに約0.5秒かかるため）
 * - 1手ごとに「読む局面の数」で止める（go nodes）。それとは別に時間でも止める（stop を送る）
 * - stop を送っても返事がなければ、プロセスを止めて失敗にする（呼んだ側は作り直す）
 * - プロセスが落ちたら isAlive が false になり、考えている途中の手は失敗になる
 *
 * 実行ファイル・評価ファイルはリポジトリに入れない（GPL。docs/designs/cpu-yaneuraou.md）。
 */

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

/** 詰みの点数（手番の側から見て）。詰みまでの手数を引く */
export const MATE_SCORE = 100_000

export interface UsiCandidate {
  /** MultiPV の順位（1 がいちばんよい） */
  rank: number
  /** 手番の側から見た点数（センチポーン。詰みは ±(MATE_SCORE - 手数)） */
  score: number
  /** 詰みが読めたとき、詰みまでの手数（勝ちは正、負けは負） */
  mate?: number
  move: string
  pv: string[]
  depth: number
}

export interface UsiSearchResult {
  /** 'resign'（指す手がない）・'win'（入玉宣言）もありうる */
  bestmove: string
  candidates: UsiCandidate[]
  nodes: number
  elapsedMs: number
  /** 時間で止めたか */
  stoppedByTime: boolean
}

export interface UsiEngineOptions {
  bin: string
  /** 評価ファイル（nn.bin）のあるフォルダ */
  evalDir: string
  /** 水匠5 は 24 */
  fvScale?: number
  hashMb?: number
  threads?: number
  /** 起動（usiok・readyok）を待つ時間 */
  startTimeoutMs?: number
  /** 追加で送る setoption（名前 → 値） */
  extraOptions?: Record<string, string | number>
}

export interface UsiSearchOptions {
  /** 'startpos' または 'sfen <sfen>' */
  position: string
  moves: readonly string[]
  /** 読む局面の数の上限 */
  nodes: number
  /** 考える時間の上限（ミリ秒）。過ぎたら stop を送る */
  timeMs: number
  multipv: number
  /** この手の中からだけ選ばせる（空なら全部） */
  searchmoves?: readonly string[]
}

export class UsiEngineError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UsiEngineError'
  }
}

/** stop を送ってから bestmove を待つ時間。過ぎたらプロセスを止める */
const STOP_GRACE_MS = 1_000

type Waiter = {
  test: (line: string) => boolean
  resolve: (line: string) => void
  reject: (err: Error) => void
}

export class UsiEngine {
  private proc: ChildProcessWithoutNullStreams
  private waiters: Waiter[] = []
  private lineListener: ((line: string) => void) | null = null
  private alive = true
  private searching = false
  private exitError: UsiEngineError | null = null
  private readonly exited: Promise<void>

  private constructor(private readonly opts: UsiEngineOptions) {
    this.proc = spawn(opts.bin, [], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.exited = new Promise((resolve) => {
      const onGone = (reason: string) => {
        if (!this.alive) return
        this.alive = false
        this.exitError = new UsiEngineError(`エンジンが止まりました（${reason}）`)
        for (const w of this.waiters.splice(0)) w.reject(this.exitError)
        resolve()
      }
      this.proc.once('exit', (code, signal) => onGone(`code=${code} signal=${signal}`))
      this.proc.once('error', (err) => onGone(err.message))
    })
    // 書き込み先が閉じていても落ちないように
    this.proc.stdin.on('error', () => {})
    this.proc.stderr.resume()
    const rl = createInterface({ input: this.proc.stdout })
    rl.on('line', (line) => {
      this.lineListener?.(line)
      const i = this.waiters.findIndex((w) => w.test(line))
      if (i >= 0) {
        const [w] = this.waiters.splice(i, 1)
        w?.resolve(line)
      }
    })
  }

  /** エンジンを起動して、指せる状態（readyok）まで待つ */
  static async start(opts: UsiEngineOptions): Promise<UsiEngine> {
    const engine = new UsiEngine(opts)
    try {
      await engine.init(opts.startTimeoutMs ?? 15_000)
      return engine
    } catch (err) {
      engine.kill()
      throw err
    }
  }

  get isAlive(): boolean {
    return this.alive
  }

  get pid(): number | undefined {
    return this.proc.pid
  }

  private send(cmd: string) {
    if (!this.alive) return
    this.proc.stdin.write(`${cmd}\n`)
  }

  private waitFor(test: (line: string) => boolean, timeoutMs: number, what: string) {
    if (!this.alive)
      return Promise.reject(this.exitError ?? new UsiEngineError('エンジンが止まっています'))
    return new Promise<string>((resolve, reject) => {
      const waiter: Waiter = {
        test,
        resolve: (line) => {
          clearTimeout(timer)
          resolve(line)
        },
        reject: (err) => {
          clearTimeout(timer)
          reject(err)
        },
      }
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter)
        reject(new UsiEngineError(`${what} の返事がありません（${timeoutMs}ms）`))
      }, timeoutMs)
      this.waiters.push(waiter)
    })
  }

  private async init(timeoutMs: number) {
    this.send('usi')
    await this.waitFor((l) => l === 'usiok', timeoutMs, 'usi')
    const set = (name: string, value: string | number) =>
      this.send(`setoption name ${name} value ${value}`)
    set('EvalDir', this.opts.evalDir)
    set('FV_SCALE', this.opts.fvScale ?? 24)
    set('Threads', this.opts.threads ?? 1)
    set('USI_Hash', this.opts.hashMb ?? 32)
    // 定跡はエンジンに持たせない（序盤も読んで指す。毎回同じ手にならないように）
    set('BookFile', 'no_book')
    set('USI_OwnBook', 'false')
    // 投了はこちらで決める（エンジンは最後まで指す）
    set('ResignValue', 99999)
    set('NetworkDelay', 0)
    set('NetworkDelay2', 0)
    set('MinimumThinkingTime', 1)
    set('PvInterval', 0)
    for (const [name, value] of Object.entries(this.opts.extraOptions ?? {})) set(name, value)
    this.send('isready')
    await this.waitFor((l) => l === 'readyok', timeoutMs, 'isready')
    this.send('usinewgame')
  }

  /**
   * 局面を送って考えさせる。同時に2つは考えられない（呼ぶ側で順番待ちにする）
   */
  async search(opts: UsiSearchOptions): Promise<UsiSearchResult> {
    if (!this.alive) throw this.exitError ?? new UsiEngineError('エンジンが止まっています')
    if (this.searching) throw new UsiEngineError('ほかの局面を考えている途中です')
    this.searching = true
    const started = Date.now()
    const latest = new Map<number, UsiCandidate>()
    let nodes = 0
    let stoppedByTime = false
    let stopTimer: NodeJS.Timeout | undefined
    this.lineListener = (line) => {
      if (!line.startsWith('info ')) return
      const info = parseInfo(line)
      if (info.nodes !== undefined) nodes = info.nodes
      if (info.candidate) latest.set(info.candidate.rank, info.candidate)
    }
    try {
      this.send(`setoption name MultiPV value ${Math.max(1, Math.floor(opts.multipv))}`)
      const moves = opts.moves.length > 0 ? ` moves ${opts.moves.join(' ')}` : ''
      this.send(`position ${opts.position}${moves}`)
      const sm =
        opts.searchmoves && opts.searchmoves.length > 0
          ? ` searchmoves ${opts.searchmoves.join(' ')}`
          : ''
      const done = this.waitFor((l) => l.startsWith('bestmove'), opts.timeMs + STOP_GRACE_MS, 'go')
      stopTimer = setTimeout(() => {
        stoppedByTime = true
        this.send('stop')
      }, opts.timeMs)
      this.send(`go nodes ${Math.max(1, Math.floor(opts.nodes))}${sm}`)
      let line: string
      try {
        line = await done
      } catch (err) {
        // stop しても返事がない: このプロセスはもう使えない
        this.kill()
        throw err
      }
      const bestmove = line.split(/\s+/)[1] ?? 'resign'
      const candidates = [...latest.values()].sort((a, b) => a.rank - b.rank)
      return { bestmove, candidates, nodes, elapsedMs: Date.now() - started, stoppedByTime }
    } finally {
      clearTimeout(stopTimer)
      this.lineListener = null
      this.searching = false
    }
  }

  /** やめる（quit を送り、返事がなければ止める） */
  async quit(timeoutMs = 2_000): Promise<void> {
    if (!this.alive) return
    this.send('quit')
    const timer = setTimeout(() => this.kill(), timeoutMs)
    await this.exited
    clearTimeout(timer)
  }

  /** すぐに止める（このエンジンが動かしているプロセスだけ） */
  kill() {
    if (!this.alive) return
    this.proc.kill('SIGKILL')
  }
}

interface ParsedInfo {
  nodes?: number
  candidate?: UsiCandidate
}

/** "info depth 10 seldepth 12 score cp 35 multipv 1 nodes 1234 pv 7g7f 3c3d" を読む */
export function parseInfo(line: string): ParsedInfo {
  const t = line.trim().split(/\s+/)
  const get = (k: string) => {
    const i = t.indexOf(k)
    return i >= 0 ? t[i + 1] : undefined
  }
  const result: ParsedInfo = {}
  const nodes = get('nodes')
  if (nodes !== undefined) result.nodes = Number(nodes)
  const pvAt = t.indexOf('pv')
  const scoreAt = t.indexOf('score')
  // 途中の値（lowerbound・upperbound）は使わない
  if (pvAt < 0 || scoreAt < 0 || t.includes('lowerbound') || t.includes('upperbound')) return result
  const kind = t[scoreAt + 1]
  const raw = t[scoreAt + 2] ?? '0'
  let score: number
  let mate: number | undefined
  if (kind === 'mate') {
    // "mate 5" "mate -4" "mate +" "mate -"
    const negative = raw.startsWith('-')
    const n = Number.parseInt(raw.replace(/^[+-]/, ''), 10)
    const ply = Number.isNaN(n) ? 0 : n
    mate = negative ? -ply : ply
    score = negative ? -(MATE_SCORE - ply) : MATE_SCORE - ply
  } else {
    score = Number(raw)
  }
  const pv = t.slice(pvAt + 1)
  result.candidate = {
    rank: Number(get('multipv') ?? 1),
    score,
    mate,
    move: pv[0] ?? '',
    pv,
    depth: Number(get('depth') ?? 0),
  }
  return result
}
