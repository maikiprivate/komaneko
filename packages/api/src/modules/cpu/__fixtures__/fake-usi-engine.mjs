#!/usr/bin/env node
// テスト用の偽物の USI エンジン。FAKE_USI_MODE で動きを変える
//   normal: go に候補手を3つ返す / hang: go に答えない（stop も無視） / crash: go で落ちる
//   slow: stop を受けるまで答えない
import { createInterface } from 'node:readline'

const mode = process.env.FAKE_USI_MODE ?? 'normal'
const rl = createInterface({ input: process.stdin })
const out = (s) => process.stdout.write(`${s}\n`)
let waitingStop = false
rl.on('line', (line) => {
  if (line === 'usi') {
    out('id name FakeEngine')
    out('usiok')
  } else if (line === 'isready') out('readyok')
  else if (line.startsWith('go')) {
    if (mode === 'crash') process.exit(3)
    if (mode === 'hang') return
    if (mode === 'slow') {
      waitingStop = true
      return
    }
    out('info depth 3 seldepth 3 score cp 40 multipv 1 nodes 100 pv 7g7f 3c3d')
    out('info depth 3 seldepth 3 score cp 10 multipv 2 nodes 200 pv 2g2f 8c8d')
    out('info depth 3 seldepth 3 score cp -900 multipv 3 nodes 300 pv 9g9f 3c3d')
    out('bestmove 7g7f ponder 3c3d')
  } else if (line === 'stop' && waitingStop) {
    waitingStop = false
    out('info depth 1 score cp 5 multipv 1 nodes 50 pv 5g5f')
    out('bestmove 5g5f')
  } else if (line === 'quit') process.exit(0)
})
