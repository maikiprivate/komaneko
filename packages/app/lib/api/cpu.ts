/**
 * サーバーの CPU（やねうら王）API 関数
 */

import type { ServerCpuLevelId } from '../cpu/serverLevels'
import { ApiError, apiRequest } from './client'

export interface ServerCpuMove {
  /** CPU の指し手（USI）。'resign' は投了 */
  move: string
  level: ServerCpuLevelId
  score: number
  bestMove: string
  bestScore: number
  nodes: number
  elapsedMs: number
}

/** 返事を待つ時間（サーバーは1手2秒まで。順番待ちと通信の分を足す） */
const MOVE_TIMEOUT_MS = 12_000

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new ApiError('NETWORK_ERROR', 'サーバーから返事がありません')),
      ms,
    )
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      },
    )
  })
}

/** 平手の初期局面からの指し手（USI）を送って、CPU の手を聞く */
export async function getServerCpuMove(request: {
  level: ServerCpuLevelId
  moves: string[]
}): Promise<ServerCpuMove> {
  return withTimeout(
    apiRequest<ServerCpuMove>('/api/cpu/move', { method: 'POST', body: request }),
    MOVE_TIMEOUT_MS,
  )
}

export interface ServerCpuStatus {
  levels: { id: ServerCpuLevelId; label: string }[]
}

/**
 * サーバーで CPU が使えるか（設定がなければ API がない＝404）
 * @returns 使える段。使えなければ空
 */
export async function getServerCpuLevels(): Promise<ServerCpuLevelId[]> {
  const status = await withTimeout(apiRequest<ServerCpuStatus>('/api/cpu/levels'), 8_000)
  return status.levels.map((l) => l.id)
}

/** 通信できないときの表示 */
export function serverCpuErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // fetch がつながらないときは NETWORK_ERROR か UNKNOWN_ERROR（端末によって TypeError の文言がちがう）
    if (error.code === 'NETWORK_ERROR' || error.code === 'UNKNOWN_ERROR')
      return 'サーバーにつながらないにゃ。電波のいいところで試してほしいにゃ'
    if (error.code === 'CPU_BUSY') return 'サーバーの駒猫が混みあっているにゃ。少し待ってほしいにゃ'
    if (error.code === 'ROUTE_NOT_FOUND' || error.code === 'CPU_ENGINE_UNAVAILABLE')
      return 'サーバーの駒猫はいまお休み中にゃ'
    if (
      error.code === 'UNAUTHORIZED' ||
      error.code === 'SESSION_EXPIRED' ||
      error.code === 'TOKEN_EXPIRED'
    )
      return 'ログインしなおしてほしいにゃ'
  }
  return 'サーバーの駒猫が考えられなかったにゃ'
}
