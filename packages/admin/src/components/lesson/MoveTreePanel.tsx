/**
 * 手順ツリーパネルコンポーネント
 */

import { isPassMove } from '@komaneko/shared'
import { useState } from 'react'

import {
  type EditorMoveNode,
  getBranchInfoAtPath,
  sfenMoveToJapanese,
} from '../../lib/lesson/moveTreeUtils'
import type { BranchPath, MoveTree } from '../../lib/lesson/types'
import type { Player } from '../../lib/shogi/types'

interface MoveTreePanelProps {
  nodes: EditorMoveNode[]
  currentTurn: Player
  selectedNodeIndex: number
  onNodeClick: (index: number) => void
  onClear: () => void
  /** 分岐情報取得用のツリー */
  fullMoveTree: MoveTree | null
  /** 現在のパス */
  currentPath: BranchPath[]
  /** 分岐切り替え時のコールバック */
  onBranchSwitch?: (nodeIndex: number, newBranchIndex: number) => void
  /** 相手はパス（自分が続けて指す）。相手の手番のときだけ渡す */
  onOpponentPass?: () => void
  /** 手ごとの指示文の変更（自分の手を選んでいるとき） */
  onStepInstructionChange?: (nodeIndex: number, value: string) => void
  /** 正解ごとの解説の変更（最後の手段。自分の手を選んでいるとき） */
  onStepExplanationChange?: (nodeIndex: number, value: string) => void
}

export function MoveTreePanel({
  nodes,
  currentTurn,
  selectedNodeIndex,
  onNodeClick,
  onClear,
  fullMoveTree,
  currentPath,
  onBranchSwitch,
  onOpponentPass,
  onStepInstructionChange,
  onStepExplanationChange,
}: MoveTreePanelProps) {
  // 選んでいる自分の手（手ごとの指示文を書ける）
  const selectedNode = selectedNodeIndex >= 0 ? nodes[selectedNodeIndex] : undefined
  const selectedPlayerNode = selectedNode?.isPlayerMove ? selectedNode : undefined

  // 分岐ポップオーバーの状態
  const [popoverNodeIndex, setPopoverNodeIndex] = useState<number | null>(null)

  // ノードごとの分岐情報を取得
  const getBranchCount = (nodeIndex: number): number => {
    if (!fullMoveTree) return 0
    const branchInfo = getBranchInfoAtPath(fullMoveTree, currentPath, nodeIndex)
    return branchInfo ? branchInfo.siblings.length : 0
  }

  // 分岐バッジをクリック
  const handleBadgeClick = (e: React.MouseEvent, nodeIndex: number) => {
    e.stopPropagation()
    setPopoverNodeIndex(popoverNodeIndex === nodeIndex ? null : nodeIndex)
  }

  // 分岐を選択
  const handleBranchSelect = (nodeIndex: number, branchIndex: number) => {
    onBranchSwitch?.(nodeIndex, branchIndex)
    setPopoverNodeIndex(null)
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
        <h2 className="font-medium text-slate-700">手順ツリー</h2>
        <span className="text-xs text-slate-400">
          {currentTurn === 'sente' ? '先手番' : '後手番'}
        </span>
      </div>
      <div className="flex-1 p-4 overflow-auto">
        {nodes.length === 0 ? (
          <div className="text-center py-8 text-slate-400 text-sm">
            手順設定モードで
            <br />
            盤面をクリックして手を追加
          </div>
        ) : (
          <div className="space-y-1">
            {/* 初期局面 */}
            <button
              onClick={() => onNodeClick(-1)}
              className={`w-full flex items-center gap-2 px-2 py-1 rounded text-sm text-left transition-colors ${
                selectedNodeIndex === -1
                  ? 'bg-primary/20 ring-2 ring-primary'
                  : 'bg-slate-50 hover:bg-slate-100'
              }`}
            >
              <span className="text-slate-400 w-5">0.</span>
              <span className="text-slate-600">初期局面</span>
            </button>
            {nodes.map((node, index) => {
              const branchCount = getBranchCount(index)
              const branchInfo = fullMoveTree
                ? getBranchInfoAtPath(fullMoveTree, currentPath, index)
                : null

              return (
                <div key={node.id} className="relative">
                  <button
                    onClick={() => onNodeClick(index)}
                    className={`w-full flex items-center gap-2 px-2 py-1 rounded text-sm text-left transition-colors ${
                      selectedNodeIndex === index
                        ? 'ring-2 ring-primary ' +
                          (node.isPlayerMove ? 'bg-blue-100' : 'bg-orange-100')
                        : node.isPlayerMove
                          ? 'bg-blue-50 hover:bg-blue-100'
                          : 'bg-orange-50 hover:bg-orange-100'
                    }`}
                  >
                    <span className="text-slate-400 w-5">{index + 1}.</span>
                    <span
                      className={`flex-1 ${node.isPlayerMove ? 'text-blue-700' : 'text-orange-700'} ${
                        isPassMove(node.move) ? 'italic text-orange-400' : ''
                      }`}
                    >
                      {node.isPlayerMove ? '▲' : '△'} {sfenMoveToJapanese(node.move)}
                    </span>
                    {/* 手ごとの指示文がある手 */}
                    {node.instruction?.trim() && (
                      <span
                        className="px-1.5 rounded bg-primary/10 text-[10px] text-primary"
                        title={node.instruction}
                      >
                        指示文
                      </span>
                    )}
                    {/* 正解ごとの解説がある手 */}
                    {node.isPlayerMove && node.explanation?.trim() && (
                      <span
                        className="px-1.5 rounded bg-amber-100 text-[10px] text-amber-700"
                        title={node.explanation}
                      >
                        解説
                      </span>
                    )}
                    {/* 分岐バッジ */}
                    {branchCount > 1 && (
                      <button
                        onClick={(e) => handleBadgeClick(e, index)}
                        className="w-5 h-5 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center hover:bg-primary-dark"
                        title={`${branchCount}つの分岐`}
                      >
                        {branchCount}
                      </button>
                    )}
                  </button>

                  {/* 分岐選択ポップオーバー */}
                  {popoverNodeIndex === index && branchInfo && branchInfo.siblings.length > 1 && (
                    <div className="absolute right-0 top-full mt-1 z-10 bg-white rounded-lg shadow-lg border border-slate-200 py-1 min-w-[140px]">
                      {branchInfo.siblings.map((sibling, i) => (
                        <button
                          key={sibling.id}
                          onClick={() => handleBranchSelect(index, i)}
                          className={`w-full px-3 py-1.5 text-sm text-left flex items-center gap-2 hover:bg-slate-50 ${
                            i === branchInfo.currentIndex ? 'bg-primary/10' : ''
                          }`}
                        >
                          <span
                            className={sibling.isPlayerMove ? 'text-blue-700' : 'text-orange-700'}
                          >
                            {sibling.isPlayerMove ? '▲' : '△'} {sfenMoveToJapanese(sibling.move)}
                          </span>
                          {i === branchInfo.currentIndex && (
                            <svg
                              className="w-4 h-4 text-primary ml-auto"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M5 13l4 4L19 7"
                              />
                            </svg>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
      {/* 相手はパス（自分が続けて指す） */}
      {onOpponentPass && (
        <div className="px-4 py-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onOpponentPass}
            className="w-full px-3 py-1.5 rounded-lg text-xs font-medium bg-orange-50 text-orange-700 hover:bg-orange-100 transition-colors"
            title="相手は指さずに、自分が続けて指す手順にする"
          >
            △ 相手はパス（自分が続けて指す）
          </button>
        </div>
      )}
      {/* 手ごとの指示文 */}
      {selectedPlayerNode && onStepInstructionChange && (
        <div className="px-4 py-3 border-t border-slate-100">
          <label
            htmlFor="step-instruction"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            {selectedNodeIndex + 1}手目の指示文
          </label>
          <textarea
            id="step-instruction"
            value={selectedPlayerNode.instruction ?? ''}
            onChange={(e) => onStepInstructionChange(selectedNodeIndex, e.target.value)}
            rows={2}
            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors resize-y"
            placeholder="空なら直前の指示文のまま"
          />
          <p className="mt-1 text-[11px] text-slate-400">
            この手番になったら吹き出しを切り替えます
          </p>
          {onStepExplanationChange && (
            <StepExplanationField
              // 手を選びなおしたら、書いてあるかどうかで開き直す
              key={selectedPlayerNode.id}
              stepNumber={selectedNodeIndex + 1}
              value={selectedPlayerNode.explanation ?? ''}
              onChange={(value) => onStepExplanationChange(selectedNodeIndex, value)}
            />
          )}
        </div>
      )}
      <div className="px-4 py-3 border-t border-slate-100 flex justify-between">
        <button
          className="flex items-center gap-2 text-xs text-primary hover:text-primary-dark transition-colors"
          title="現在位置に別の手を追加"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          分岐を追加
        </button>
        {nodes.length > 0 && (
          <button
            onClick={onClear}
            className="text-xs text-slate-400 hover:text-red-600 transition-colors"
          >
            クリア
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * 正解ごとの解説（最後の手段）
 *
 * ふだんは閉じておく。書いてあるときだけ開いた状態で出す。
 * 詳細: docs/designs/lesson-per-answer-explanation.md
 */
function StepExplanationField({
  stepNumber,
  value,
  onChange,
}: {
  stepNumber: number
  value: string
  onChange: (value: string) => void
}) {
  return (
    <details
      className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 px-2 py-1.5"
      open={value.trim() !== '' || undefined}
    >
      <summary className="cursor-pointer text-xs font-medium text-amber-800">
        この正解だけの解説（最後の手段）
      </summary>
      <p className="mt-1.5 text-[11px] leading-relaxed text-amber-900/80">
        ふだんは問題の「解説」欄に、どの正解にも合う文を書いてください。どうしても正解ごとに分けたいときだけ使います。
        書くと、{stepNumber}
        手目にこの手を指して正解した人に、共通の解説のかわりに出ます（空なら共通の解説）。
      </p>
      <textarea
        id="step-explanation"
        aria-label={`${stepNumber}手目の正解だけの解説`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        maxLength={2000}
        className="mt-1.5 w-full px-2 py-1.5 border border-amber-200 bg-white rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-amber-300/40 focus:border-amber-400 transition-colors resize-y"
        placeholder="空なら共通の解説を出す"
      />
    </details>
  )
}
