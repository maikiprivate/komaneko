/**
 * 対局のステップの編集（盤の下）
 *
 * 題・始める前の駒猫の一言・あなたの側・目的と手数の上限・駒猫の強さと手のしぼり・ヒント・お手本・ふりかえり。
 * 局面は上の盤で作る（手番はあなたの側にそろえて保存する）。
 * 詳細: docs/designs/lesson-match.md
 */

import {
  MATCH_CPU_LEVELS,
  MATCH_GOAL_LABELS,
  MATCH_GOAL_TYPES,
  MATCH_LIMITS,
  MATCH_PIECES,
  MATCH_PIECE_LABELS,
  type MatchPiece,
} from '@komaneko/shared'

import { getCpuLevel } from '../../../../app/lib/cpu/levels'
import type { MatchDraft } from '../../lib/lesson/matchDraft'

const INPUT_CLASS =
  'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors'
const CARD_CLASS = 'bg-white rounded-xl p-4 shadow-sm border border-slate-200 space-y-3'
const LABEL_CLASS = 'block text-sm font-medium text-slate-700 mb-1'
const NOTE_CLASS = 'text-xs text-slate-400 mt-1'

function Segment<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[]
  value: T
  onChange: (value: T) => void
  label: (value: T) => string
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
            o === value
              ? 'bg-primary text-white border-primary'
              : 'bg-white text-slate-600 border-slate-200 hover:border-primary'
          }`}
        >
          {label(o)}
        </button>
      ))}
    </div>
  )
}

function PieceChecks({
  value,
  onChange,
  pieces = MATCH_PIECES,
}: {
  value: MatchPiece[]
  onChange: (value: MatchPiece[]) => void
  pieces?: readonly MatchPiece[]
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {pieces.map((p) => {
        const on = value.includes(p)
        return (
          <button
            key={p}
            type="button"
            onClick={() => onChange(on ? value.filter((v) => v !== p) : [...value, p])}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
              on
                ? 'bg-green-600 text-white border-green-600'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {MATCH_PIECE_LABELS[p]}
          </button>
        )
      })}
    </div>
  )
}

interface MatchFieldsPanelProps {
  draft: MatchDraft
  onChange: (draft: MatchDraft) => void
}

export function MatchFieldsPanel({ draft, onChange }: MatchFieldsPanelProps) {
  const set = (patch: Partial<MatchDraft>) => onChange({ ...draft, ...patch })
  const L = MATCH_LIMITS
  return (
    <>
      <div className={CARD_CLASS}>
        <div>
          <label htmlFor="match-title" className={LABEL_CLASS}>
            題
          </label>
          <input
            id="match-title"
            value={draft.title}
            maxLength={L.title}
            onChange={(e) => set({ title: e.target.value })}
            className={INPUT_CLASS}
            placeholder="頭金で詰ませよう"
          />
        </div>
        <div>
          <label htmlFor="match-intro" className={LABEL_CLASS}>
            始める前の駒猫の一言
          </label>
          <textarea
            id="match-intro"
            value={draft.intro}
            maxLength={L.intro}
            rows={2}
            onChange={(e) => set({ intro: e.target.value })}
            className={INPUT_CLASS}
            placeholder="覚えた頭金で、駒猫の玉を詰ましてみるにゃ！"
          />
        </div>
        <div>
          <span className={LABEL_CLASS}>あなたの側（局面の手番もこちらにそろえる）</span>
          <Segment
            options={['sente', 'gote'] as const}
            value={draft.playerSide}
            onChange={(playerSide) => set({ playerSide })}
            label={(s) => (s === 'sente' ? '先手 ▲（盤の下）' : '後手 △（盤を反対から）')}
          />
        </div>
      </div>

      <div className={CARD_CLASS}>
        <div>
          <span className={LABEL_CLASS}>目的</span>
          <Segment
            options={MATCH_GOAL_TYPES}
            value={draft.goalType}
            onChange={(goalType) => set({ goalType })}
            label={(g) => MATCH_GOAL_LABELS[g]}
          />
        </div>
        {draft.goalType === 'capture' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="match-capture-count" className={LABEL_CLASS}>
                取る数
              </label>
              <input
                id="match-capture-count"
                value={draft.captureCount}
                onChange={(e) => set({ captureCount: e.target.value })}
                className={INPUT_CLASS}
                placeholder="3（空 = 数えない）"
              />
            </div>
            <div>
              <label htmlFor="match-capture-material" className={LABEL_CLASS}>
                駒得（歩 = 1）
              </label>
              <input
                id="match-capture-material"
                value={draft.captureMaterial}
                onChange={(e) => set({ captureMaterial: e.target.value })}
                className={INPUT_CLASS}
                placeholder="3（空 = 数えない）"
              />
            </div>
            <div className="col-span-2">
              <span className={LABEL_CLASS}>取る駒（選ばなければ、どの駒でも）</span>
              <PieceChecks
                value={draft.capturePieces}
                onChange={(capturePieces) => set({ capturePieces })}
                pieces={MATCH_PIECES.filter((p) => p !== 'ou')}
              />
              <p className={NOTE_CLASS}>
                取る数は取ったらすぐ数える。駒得は駒猫が応じたあとで数える（取り返されたら数えない）
              </p>
            </div>
          </div>
        )}
        {draft.goalType === 'survive' && (
          <div>
            <label htmlFor="match-max-loss" className={LABEL_CLASS}>
              許す駒損（歩 = 1。空 = 詰まされなければよい）
            </label>
            <input
              id="match-max-loss"
              value={draft.surviveMaxLoss}
              onChange={(e) => set({ surviveMaxLoss: e.target.value })}
              className={INPUT_CLASS}
              placeholder="2"
            />
          </div>
        )}
        {draft.goalType === 'reach' && (
          <div className="space-y-2">
            <span className={LABEL_CLASS}>運ぶ駒</span>
            <Segment
              options={MATCH_PIECES.filter((p) => p !== 'ou')}
              value={draft.reachPiece}
              onChange={(reachPiece) => set({ reachPiece })}
              label={(p) => MATCH_PIECE_LABELS[p]}
            />
            <label htmlFor="match-reach-squares" className={LABEL_CLASS}>
              目的のマス（SFEN のマスを空白で区切る。例: 2c 3c）
            </label>
            <input
              id="match-reach-squares"
              value={draft.reachSquares}
              onChange={(e) => set({ reachSquares: e.target.value })}
              className={`${INPUT_CLASS} font-mono`}
            />
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={draft.reachPromote}
                onChange={(e) => set({ reachPromote: e.target.checked })}
              />
              成っていること
            </label>
            <p className={NOTE_CLASS}>駒猫が応じたあとも、そのマスに残っていれば達成</p>
          </div>
        )}
        {draft.goalType === 'shape' && (
          <div>
            <label htmlFor="match-shape" className={LABEL_CLASS}>
              形（「駒 マス」を「,」で区切る。駒は ou gin kin fu kyo kei kaku hi）
            </label>
            <input
              id="match-shape"
              value={draft.shape}
              onChange={(e) => set({ shape: e.target.value })}
              className={`${INPUT_CLASS} font-mono`}
              placeholder="ou 2h, gin 3h, kin 4i"
            />
          </div>
        )}
        <div>
          <label htmlFor="match-max-moves" className={LABEL_CLASS}>
            手数の上限（あなたの手。{L.minMoves}〜{L.maxMoves}）
          </label>
          <input
            id="match-max-moves"
            value={draft.maxMoves}
            onChange={(e) => set({ maxMoves: e.target.value })}
            className={INPUT_CLASS}
          />
        </div>
      </div>

      <div className={CARD_CLASS}>
        <div>
          <span className={LABEL_CLASS}>駒猫の強さ</span>
          <Segment
            options={MATCH_CPU_LEVELS}
            value={draft.cpuLevel}
            onChange={(cpuLevel) => set({ cpuLevel })}
            label={(l) => getCpuLevel(l).label}
          />
        </div>
        <div>
          <span className={LABEL_CLASS}>駒猫が動かしてよい駒（選ばなければ、しぼらない）</span>
          <PieceChecks value={draft.cpuPieces} onChange={(cpuPieces) => set({ cpuPieces })} />
          <p className={NOTE_CLASS}>
            例: 玉だけ = 逃げるだけ。しぼった駒で指せる手がないときは、しぼらずに指す
          </p>
        </div>
        <div>
          <label htmlFor="match-opening" className={LABEL_CLASS}>
            はじめの駒猫の手（任意。1行に駒猫の1手分の候補を空白で区切る。USI）
          </label>
          <textarea
            id="match-opening"
            value={draft.cpuOpening}
            rows={2}
            onChange={(e) => set({ cpuOpening: e.target.value })}
            className={`${INPUT_CLASS} font-mono`}
            placeholder={'5a4a 5a6a\nP*5e'}
          />
        </div>
      </div>

      <div className={CARD_CLASS}>
        <div>
          <label htmlFor="match-hint" className={LABEL_CLASS}>
            ヒント（1回失敗したら出す）
          </label>
          <textarea
            id="match-hint"
            value={draft.hintText}
            maxLength={L.hintText}
            rows={2}
            onChange={(e) => set({ hintText: e.target.value })}
            className={INPUT_CLASS}
          />
          <input
            value={draft.hintSquares}
            onChange={(e) => set({ hintSquares: e.target.value })}
            className={`${INPUT_CLASS} font-mono mt-2`}
            placeholder="見る場所（光らせるマス。例: 5a 5b）"
            aria-label="ヒントで光らせるマス"
          />
        </div>
        <div>
          <label htmlFor="match-solution" className={LABEL_CLASS}>
            お手本（2回失敗したら見られる。USI の手を空白で区切る。あなた・駒猫・あなた…）
          </label>
          <input
            id="match-solution"
            value={draft.solution}
            onChange={(e) => set({ solution: e.target.value })}
            className={`${INPUT_CLASS} font-mono`}
            placeholder="G*5b"
          />
        </div>
        <div>
          <label htmlFor="match-review" className={LABEL_CLASS}>
            ふりかえり（達成したあとに出す。任意）
          </label>
          <textarea
            id="match-review"
            value={draft.review}
            maxLength={L.review}
            rows={2}
            onChange={(e) => set({ review: e.target.value })}
            className={INPUT_CLASS}
          />
        </div>
      </div>
    </>
  )
}
