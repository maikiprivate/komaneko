/**
 * 手元の API（/api/cpu/move）に、実際の対局の局面を順に送って、1手の時間を測る（手元用）
 *
 *   CPU_API=http://127.0.0.1:3077 CPU_TOKEN=<ログインのトークン> npx tsx scripts/cpu/latency.ts <対局の記録.json>
 *
 * 対局の記録は scripts/cpu/match.ts の --out に出る JSON（logs[].moves を使う）。
 */
import { readFileSync } from 'node:fs'

const api = process.env.CPU_API ?? 'http://127.0.0.1:3077'
const token = process.env.CPU_TOKEN ?? ''
const file = process.argv[2]
if (!file) throw new Error('対局の記録（JSON）を渡してください')
const { logs } = JSON.parse(readFileSync(file, 'utf8')) as { logs: { moves: string[] }[] }

for (const level of ['oyo', 'jokyu', 'shodan']) {
  const total: number[] = []
  const server: number[] = []
  for (const log of logs.slice(0, 2)) {
    for (let ply = 0; ply < log.moves.length; ply += 4) {
      const start = performance.now()
      const res = await fetch(`${api}/api/cpu/move`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ level, moves: log.moves.slice(0, ply) }),
      })
      const body = (await res.json()) as { data?: { elapsedMs: number } }
      total.push(performance.now() - start)
      if (body.data) server.push(body.data.elapsedMs)
      // レート制限（1分60回）にかからないように
      await new Promise((r) => setTimeout(r, 1000))
    }
  }
  const q = (xs: number[], p: number) =>
    [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) * p)] ?? 0
  console.log(
    `${level}: ${total.length}手 往復 中央${q(total, 0.5).toFixed(0)}ms 95%${q(total, 0.95).toFixed(0)}ms 最大${q(total, 1).toFixed(0)}ms / エンジン 中央${q(server, 0.5)}ms 95%${q(server, 0.95)}ms 最大${q(server, 1)}ms`,
  )
}
