/**
 * やねうら王のプロセスを決まった数だけ持ち、順番に貸し出す
 *
 * - プロセスは使い回す（起動は最初に使うとき。warmUp で先に起こしておける）
 * - 全部ふさがっていたら順番待ち。待つ人が多すぎる・待ちすぎたら CPU_BUSY
 * - 使い終わったとき・貸す前にプロセスが落ちていたら、作り直す（続けて失敗したら少し待つ）
 */

import { AppError } from '../../shared/errors/AppError.js'
import { UsiEngine, UsiEngineError, type UsiEngineOptions } from './usi-engine.js'

/** プールが使うエンジン（テストでは偽物に差し替える） */
export interface PoolEngine {
  readonly isAlive: boolean
  search: UsiEngine['search']
  quit(): Promise<void>
  kill(): void
}

export interface EnginePoolOptions {
  /** 同時に動かすプロセスの数 */
  size: number
  /** 順番待ちの上限（これより多いと、すぐ CPU_BUSY） */
  maxQueue: number
  /** 順番を待つ時間の上限（ミリ秒） */
  queueTimeoutMs: number
  /** エンジンを作る（テストで差し替える） */
  create: () => Promise<PoolEngine>
  /** 続けて起動に失敗したとき、次に試すまで待つ時間（ミリ秒） */
  restartBackoffMs?: number
  log?: { warn: (obj: unknown, msg?: string) => void; info: (obj: unknown, msg?: string) => void }
}

interface Slot {
  engine: PoolEngine | null
  starting: Promise<PoolEngine> | null
  busy: boolean
  failures: number
  nextStartAt: number
  /** 一度でも起動できたか（2回目からは「作り直し」に数える） */
  started: boolean
}

interface QueueItem {
  resolve: (slot: Slot) => void
  reject: (err: Error) => void
  timer: NodeJS.Timeout
}

export interface PoolStats {
  size: number
  busy: number
  queued: number
  restarts: number
}

export class EnginePool {
  private readonly slots: Slot[]
  private queue: QueueItem[] = []
  private restarts = 0
  private closed = false

  constructor(private readonly opts: EnginePoolOptions) {
    this.slots = Array.from({ length: Math.max(1, opts.size) }, () => ({
      engine: null,
      starting: null,
      busy: false,
      failures: 0,
      nextStartAt: 0,
      started: false,
    }))
  }

  /** 先にプロセスを起こしておく（失敗しても投げない） */
  async warmUp(): Promise<void> {
    await Promise.all(
      this.slots.map((slot) =>
        this.ensureEngine(slot).catch((err) =>
          this.opts.log?.warn({ err }, 'CPU エンジンの起動に失敗'),
        ),
      ),
    )
  }

  stats(): PoolStats {
    return {
      size: this.slots.length,
      busy: this.slots.filter((s) => s.busy).length,
      queued: this.queue.length,
      restarts: this.restarts,
    }
  }

  /**
   * エンジンを1つ借りて fn を動かす
   * @throws AppError('CPU_BUSY') 混みあっているとき
   * @throws AppError('CPU_ENGINE_UNAVAILABLE') エンジンが動かないとき
   */
  async run<T>(fn: (engine: PoolEngine) => Promise<T>): Promise<T> {
    if (this.closed) throw new AppError('CPU_ENGINE_UNAVAILABLE')
    const slot = await this.acquire()
    try {
      let engine: PoolEngine
      try {
        engine = await this.ensureEngine(slot)
      } catch (err) {
        this.opts.log?.warn({ err }, 'CPU エンジンを起動できない')
        throw new AppError('CPU_ENGINE_UNAVAILABLE')
      }
      try {
        return await fn(engine)
      } catch (err) {
        if (err instanceof UsiEngineError) {
          this.opts.log?.warn({ err }, 'CPU エンジンが答えない・落ちた')
          throw new AppError('CPU_ENGINE_UNAVAILABLE')
        }
        throw err
      }
    } finally {
      // 落ちていたら捨てる（次に借りるときに作り直す）
      if (slot.engine && !slot.engine.isAlive) {
        slot.engine.kill()
        slot.engine = null
      }
      this.release(slot)
    }
  }

  private acquire(): Promise<Slot> {
    const free = this.slots.find((s) => !s.busy)
    if (free) {
      free.busy = true
      return Promise.resolve(free)
    }
    if (this.queue.length >= this.opts.maxQueue) {
      return Promise.reject(new AppError('CPU_BUSY'))
    }
    return new Promise<Slot>((resolve, reject) => {
      const item: QueueItem = {
        resolve,
        reject,
        timer: setTimeout(() => {
          this.queue = this.queue.filter((q) => q !== item)
          reject(new AppError('CPU_BUSY'))
        }, this.opts.queueTimeoutMs),
      }
      this.queue.push(item)
    })
  }

  private release(slot: Slot) {
    const next = this.queue.shift()
    if (next) {
      clearTimeout(next.timer)
      // 空いたスロットをそのまま次の人に渡す（busy のまま）
      next.resolve(slot)
      return
    }
    slot.busy = false
  }

  private async ensureEngine(slot: Slot): Promise<PoolEngine> {
    if (slot.engine?.isAlive) return slot.engine
    if (slot.engine) {
      slot.engine.kill()
      slot.engine = null
    }
    if (slot.starting) return slot.starting
    const wait = slot.nextStartAt - Date.now()
    if (wait > 0) throw new UsiEngineError(`エンジンの起動を待っています（あと${wait}ms）`)
    slot.starting = this.opts
      .create()
      .then((engine) => {
        slot.engine = engine
        slot.failures = 0
        slot.nextStartAt = 0
        if (slot.started) {
          this.restarts++
          this.opts.log?.info({ restarts: this.restarts }, 'CPU エンジンを作り直した')
        }
        slot.started = true
        return engine
      })
      .catch((err) => {
        slot.failures++
        slot.nextStartAt =
          Date.now() + (this.opts.restartBackoffMs ?? 2_000) * Math.min(slot.failures, 5)
        throw err
      })
      .finally(() => {
        slot.starting = null
      })
    return slot.starting
  }

  /** 全部のプロセスを止める（サーバーを止めるとき） */
  async close(): Promise<void> {
    this.closed = true
    for (const q of this.queue.splice(0)) {
      clearTimeout(q.timer)
      q.reject(new AppError('CPU_ENGINE_UNAVAILABLE'))
    }
    await Promise.all(
      this.slots.map(async (slot) => {
        const engine = slot.engine ?? (await slot.starting?.catch(() => null))
        slot.engine = null
        await engine?.quit()
      }),
    )
  }
}

/** 本物のやねうら王でプールを作る */
export function createYaneuraouPool(
  engine: UsiEngineOptions,
  pool: Omit<EnginePoolOptions, 'create'>,
): EnginePool {
  return new EnginePool({ ...pool, create: () => UsiEngine.start(engine) })
}
