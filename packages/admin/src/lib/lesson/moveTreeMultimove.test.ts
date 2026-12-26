/**
 * 連続手（pass）と手ごとの指示文（docs/designs/lesson-multimove.md）
 */

import { describe, expect, it } from 'vitest'

import { parseSfen } from '../shogi/sfen'
import {
  applyMoveFromSfen,
  createDefaultPath,
  deserializeMoveTree,
  replayMoveTreeWithPath,
  serializeMoveTree,
  setInstructionAtPath,
  sfenMoveToJapanese,
} from './moveTreeUtils'

const SFEN = 'lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1'

describe('serializeMoveTree / deserializeMoveTree（新しい形式）', () => {
  it('pass と指示文を読み書きでき、指示文のない手は文字列のまま', () => {
    const data = [
      ['5i4h', 'pass', { move: '4h3h', instruction: 'もう1手、玉を寄せるにゃ' }],
      ['5i4h', 'pass', '6i5h'],
    ]
    const tree = deserializeMoveTree(data, SFEN)
    expect(tree.branches[0].children[0].move).toBe('pass')
    expect(tree.branches[0].children[0].isPlayerMove).toBe(false)
    expect(tree.branches[0].children[0].children[0].instruction).toBe('もう1手、玉を寄せるにゃ')
    expect(serializeMoveTree(tree)).toEqual(data)
  })

  it('既存の string[][] はそのまま往復する', () => {
    const data = [['7g7f', '3c3d', '8h2b+']]
    expect(serializeMoveTree(deserializeMoveTree(data, SFEN))).toEqual(data)
  })

  it('相手の手の指示文は書き出さない', () => {
    const tree = deserializeMoveTree([['7g7f', '3c3d']], SFEN)
    tree.branches[0].children[0].instruction = 'x'
    expect(serializeMoveTree(tree)).toEqual([['7g7f', '3c3d']])
  })
})

describe('pass の盤面', () => {
  it('盤はそのまま、手番だけ戻す', () => {
    const after = applyMoveFromSfen(parseSfen(SFEN), '5i4h')
    if (!after) throw new Error('指せない')
    expect(after.turn).toBe('gote')
    const passed = applyMoveFromSfen(after, 'pass')
    expect(passed?.turn).toBe('sente')
    expect(passed?.board).toEqual(after.board)
  })

  it('pass をはさんだ手順を再生できる', () => {
    const tree = deserializeMoveTree([['5i4h', 'pass', '4h3h']], SFEN)
    const nodes = replayMoveTreeWithPath(tree, createDefaultPath(tree))
    expect(nodes).toHaveLength(3)
    // 3手目のあと、玉は３八にいる（row 7, col 6）
    expect(nodes[2].boardState.board[7][6]).toMatchObject({ type: 'ou', owner: 'sente' })
  })

  it('日本語表記', () => {
    expect(sfenMoveToJapanese('pass')).toBe('パス（相手は指さない）')
  })
})

describe('setInstructionAtPath', () => {
  const tree = deserializeMoveTree([['B*3e', '5b4a', '3e5c+']], SFEN)
  const path = createDefaultPath(tree)

  it('自分の手に指示文を書く（元のツリーは変えない）', () => {
    const next = setInstructionAtPath(tree, path, 2, '残った飛車を取るにゃ！')
    expect(next.branches[0].children[0].children[0].instruction).toBe('残った飛車を取るにゃ！')
    expect(tree.branches[0].children[0].children[0].instruction).toBeUndefined()
    expect(serializeMoveTree(next)).toEqual([
      ['B*3e', '5b4a', { move: '3e5c+', instruction: '残った飛車を取るにゃ！' }],
    ])
  })

  it('空にすると指示文を消す', () => {
    const withText = setInstructionAtPath(tree, path, 0, 'a')
    const cleared = setInstructionAtPath(withText, path, 0, '  ')
    expect(cleared.branches[0].instruction).toBeUndefined()
  })

  it('相手の手・範囲外は変えない', () => {
    expect(setInstructionAtPath(tree, path, 1, 'x')).toBe(tree)
    expect(setInstructionAtPath(tree, path, 5, 'x')).toBe(tree)
  })
})

describe('確認用の例題（docs/designs/examples/lesson-multimove-sample.json）', async () => {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const { validateMoveTree } = await import('@komaneko/shared')
  const { getDropPositions, getPossibleMoves } = await import('../shogi/moveGenerator')
  const { sfenPosToPosition, sfenCharToPieceType } = await import('./moveTreeUtils')

  const file = fileURLToPath(
    new URL('../../../../../docs/designs/examples/lesson-multimove-sample.json', import.meta.url),
  )
  const data = JSON.parse(readFileSync(file, 'utf8'))
  const problems = data.items[0].sections[0].lessons[0].problems

  /** 手が合法か（盤上の移動先・打てる場所に入っているか） */
  function isLegal(state: ReturnType<typeof parseSfen>, move: string): boolean {
    if (move === 'pass') return true
    if (move.includes('*')) {
      const to = sfenPosToPosition(move[2], move[3])
      return getDropPositions(state.board, sfenCharToPieceType(move[0]), state.turn).some(
        (p) => p.row === to.row && p.col === to.col,
      )
    }
    const from = sfenPosToPosition(move[0], move[1])
    const to = sfenPosToPosition(move[2], move[3])
    const piece = state.board[from.row][from.col]
    if (!piece || piece.owner !== state.turn) return false
    return getPossibleMoves(state.board, from, piece).some(
      (p) => p.row === to.row && p.col === to.col,
    )
  }

  for (const problem of problems) {
    it(`問題${problem.order}: 形式が正しく、すべての手が合法`, () => {
      expect(validateMoveTree(problem.moveTree)).toEqual([])
      const tree = deserializeMoveTree(problem.moveTree, problem.sfen)
      for (const path of serializeMoveTree(tree)) {
        let state = parseSfen(problem.sfen)
        for (const step of path) {
          const move = typeof step === 'string' ? step : step.move
          expect(isLegal(state, move), `${move}`).toBe(true)
          const next = applyMoveFromSfen(state, move)
          if (!next) throw new Error(move)
          state = next
        }
      }
    })
  }

  it('美濃囲いの問題は、最後に玉２八・銀３八になる', () => {
    let state = parseSfen(problems[0].sfen)
    for (const move of ['3h2h', 'pass', '3i3h']) {
      const next = applyMoveFromSfen(state, move)
      if (!next) throw new Error(move)
      state = next
    }
    expect(state.board[7][7]).toMatchObject({ type: 'ou' })
    expect(state.board[7][6]).toMatchObject({ type: 'gin' })
  })
})
