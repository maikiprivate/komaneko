/**
 * やねうら王を API と同じ部品で動かして、段ごとの1手の時間を見る（手元用）
 *   YANEURAOU_BIN=... YANEURAOU_EVAL_DIR=... npx tsx scripts/cpu/smoke.ts
 */
import { execSync } from 'node:child_process'
import { SERVER_CPU_LEVELS, SERVER_CPU_LEVEL_IDS } from '../../src/modules/cpu/cpu.levels.js'
import { CpuService } from '../../src/modules/cpu/cpu.service.js'
import { createYaneuraouPool } from '../../src/modules/cpu/engine-pool.js'
import { UsiEngine } from '../../src/modules/cpu/usi-engine.js'

const bin = process.env.YANEURAOU_BIN ?? ''
const evalDir = process.env.YANEURAOU_EVAL_DIR ?? ''

const t0 = Date.now()
const probe = await UsiEngine.start({ bin, evalDir, hashMb: 16 })
console.log(`起動: ${Date.now() - t0}ms`)
const rss = execSync(`ps -o rss= -p ${probe.pid}`).toString().trim()
console.log(`1プロセスのメモリ（RSS）: ${Math.round(Number(rss) / 1024)}MB`)
await probe.quit()

const pool = createYaneuraouPool(
  { bin, evalDir, hashMb: 16 },
  { size: 1, maxQueue: 8, queueTimeoutMs: 8000 },
)
const service = new CpuService(pool)
const moves = ['7g7f', '3c3d', '2g2f', '4c4d', '2f2e', '2b3c', '3i4h', '8b4b', '5i6h', '5a6b']
for (const id of SERVER_CPU_LEVEL_IDS) {
  const times: number[] = []
  for (let i = 0; i < 10; i++) {
    const start = Date.now()
    const r = await service.getMove({ level: id, moves: moves.slice(0, i) })
    times.push(Date.now() - start)
    if (i === 9) console.log(id, r)
  }
  times.sort((a, b) => a - b)
  console.log(`${SERVER_CPU_LEVELS[id].label}: 中央 ${times[5]}ms 最大 ${times[9]}ms`)
}
await pool.close()
