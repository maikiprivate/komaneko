/**
 * アプリのレッスン画面が、何手も続く問題（docs/designs/lesson-multimove.md）を進める関数（テスト用）
 *
 * convertProblem / sequence は @komaneko/shared（ESM のみ）を読み込むため、
 * tsx（Node）の生成スクリプトからは読めない。Vitest のテストだけで使う。
 */

import * as convertNs from '../../../app/lib/lesson/convertProblem'
import * as sequenceNs from '../../../app/lib/lesson/sequence'
import { unwrap } from './appLogic'

const convert = unwrap(convertNs, 'convertApiProblemToSequenceProblem')
const sequence = unwrap(sequenceNs, 'matchPlayerMove')

/** API の問題データ → レッスン画面の問題（moveTree の pass・手ごとの指示文を読む） */
export const appConvertProblem = convert.convertApiProblemToSequenceProblem
export const appMatchPlayerMove = sequence.matchPlayerMove
export const appPickOpponentStep = sequence.pickOpponentStep
export const appIsSequenceComplete = sequence.isSequenceComplete
export const appGetStepInstruction = sequence.getStepInstruction
