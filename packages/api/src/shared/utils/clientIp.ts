/**
 * 利用者の IP アドレス（利用回数の制限に使う）
 *
 * 本番は Fly.io のプロキシの後ろにあり、ソケットの相手はいつも Fly のプロキシになる。
 * Fly のプロキシは、受けた接続の IP を Fly-Client-IP ヘッダーに入れて渡す
 * （https://fly.io/docs/networking/request-headers/）。
 *
 * - Fly の後ろにいるとき（trustFlyClientIp）だけ Fly-Client-IP を使う。
 *   それ以外（ローカル・テスト）でこのヘッダーを信じると、偽のヘッダーで制限をすり抜けられる
 * - X-Forwarded-For は使わない。利用者が送った値がそのまま先頭に残るため、偽れる
 * - Fastify の trustProxy も使わない（request.ip が X-Forwarded-For を読むようになるため）
 */

import { isIP } from 'node:net'
import type { FastifyRequest } from 'fastify'

export const FLY_CLIENT_IP_HEADER = 'fly-client-ip'

/**
 * Fly の後ろで動いているか。Fly のマシンには FLY_APP_NAME が必ず入る
 * （https://fly.io/docs/machines/runtime-environment/）
 */
export function isBehindFlyProxy(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.FLY_APP_NAME)
}

/**
 * 利用者の IP を返す
 * @param trustFlyClientIp Fly-Client-IP を信じるか（Fly の後ろにいるときだけ true）
 */
export function getClientIp(
  request: Pick<FastifyRequest, 'headers' | 'ip'>,
  trustFlyClientIp: boolean,
): string {
  if (trustFlyClientIp) {
    const header = request.headers[FLY_CLIENT_IP_HEADER]
    // 同じヘッダーが2つ以上あるとき（配列）は使わない
    const value = typeof header === 'string' ? header.trim() : ''
    if (value && isIP(value) !== 0) {
      return value
    }
  }
  return request.ip
}
