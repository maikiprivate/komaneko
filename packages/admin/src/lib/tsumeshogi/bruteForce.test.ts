import { describe, expect, it } from 'vitest'

import { mateTree, matingMovesBrute, shortestMateBrute } from './bruteForce'

/** 頭金の1手詰め */
const ATAMAKIN = '4k4/9/4P4/9/9/9/9/9/9 b G2r2b3g4s4n4l17p'

describe('bruteForce', () => {
  it('1手詰めを見つける', () => {
    expect(shortestMateBrute(ATAMAKIN, 3)).toBe(1)
    expect(matingMovesBrute(ATAMAKIN, 1)).toEqual(['G*5b'])
    expect(mateTree(ATAMAKIN, 1)).toEqual([{ usi: 'G*5b', children: [] }])
  })

  it('打ち歩詰めは詰みにしない', () => {
    // ▲５二歩打は詰む形（４二・６二は５三の金が利く）だが、打ち歩詰めなので詰まない
    expect(shortestMateBrute('3gkg3/9/4G4/9/9/9/9/9/9 b P', 1)).toBeNull()
  })

  it('詰まない局面は null', () => {
    expect(shortestMateBrute('4k4/9/9/9/9/9/9/9/9 b G', 3)).toBeNull()
  })
})
