/**
 * 第7章「戦法」の手順の問題（基本）を、audit:yaneuraou と同じ読み（readProblem）と判定（judge）で確かめる子プロセス
 *
 * 使い方: node --import tsx senpoJudgeWorker.ts <sfen> <正解の手> <指示文>
 * 出力（最後の行）: {"level":"ok"|"check"|"fix","texts":[...]}
 * senpoRead.ts の senpoEngineIssue が呼ぶ（問題作りの soundCheck は同期なので、子プロセスで読む）
 */

import { judge } from '../content-audit/yaneuraou/judge'
import { readProblem } from '../content-audit/yaneuraou/read'
import { UsiEngine } from '../content-audit/yaneuraou/usi'

const [sfen, plan, instruction] = process.argv.slice(2)
if (!sfen || !plan || !instruction) throw new Error('sfen・正解の手・指示文がいる')
const eng = new UsiEngine()
await eng.init()
const r = await readProblem(
  eng,
  { id: sfen, sfen, instruction, moveTree: [[plan]], where: '' },
  { nodes: 3_000_000, spot: 'best' },
)
await eng.quit()
const j = judge([r], instruction)
const texts = j.findings.filter((f) => f.level !== 'ok').map((f) => f.text)
console.log(JSON.stringify({ level: j.level, texts }))
