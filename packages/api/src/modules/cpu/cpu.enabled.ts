/**
 * サーバーの CPU（やねうら王）の設定を環境変数から読む
 *
 * YANEURAOU_BIN（実行ファイル）と YANEURAOU_EVAL_DIR（評価ファイル nn.bin のあるフォルダ）が
 * 両方あるときだけ API を出す。どちらかがなければ /api/cpu はない（404）。
 */

import { existsSync } from 'node:fs'
import { join } from 'node:path'

export interface CpuEngineConfig {
  bin: string
  evalDir: string
  fvScale: number
  hashMb: number
  /** 同時に動かすプロセスの数（1つ1スレッド） */
  poolSize: number
  /** 順番待ちの上限 */
  maxQueue: number
  /** 順番を待つ時間の上限（ミリ秒） */
  queueTimeoutMs: number
}

function intFrom(value: string | undefined, fallback: number, min = 1): number {
  const n = Number.parseInt(value ?? '', 10)
  return Number.isFinite(n) && n >= min ? n : fallback
}

/** 設定がなければ null（API を出さない） */
export function readCpuEngineConfig(env: NodeJS.ProcessEnv = process.env): CpuEngineConfig | null {
  const bin = env.YANEURAOU_BIN
  const evalDir = env.YANEURAOU_EVAL_DIR
  if (!bin || !evalDir) return null
  return {
    bin,
    evalDir,
    fvScale: intFrom(env.YANEURAOU_FV_SCALE, 24),
    hashMb: intFrom(env.YANEURAOU_HASH_MB, 16),
    poolSize: intFrom(env.YANEURAOU_POOL_SIZE, 1),
    maxQueue: intFrom(env.YANEURAOU_QUEUE_MAX, 8, 0),
    queueTimeoutMs: intFrom(env.YANEURAOU_QUEUE_TIMEOUT_MS, 8_000),
  }
}

/** 実行ファイル・評価ファイルが見つかるか（起動時のログ用） */
export function checkCpuEngineFiles(config: CpuEngineConfig): string[] {
  const problems: string[] = []
  if (!existsSync(config.bin)) problems.push(`YANEURAOU_BIN が見つかりません: ${config.bin}`)
  if (!existsSync(join(config.evalDir, 'nn.bin')))
    problems.push(`評価ファイルが見つかりません: ${join(config.evalDir, 'nn.bin')}`)
  return problems
}
